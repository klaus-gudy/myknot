"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { PHONE_ERROR, formatPhone, normalizePhone } from "@/lib/phone";
import { CODE_ERROR, sendCode, spendCode } from "@/lib/auth/codes";
import { forgetAttempts, giveBack, takeAttempt, visitorAddress, waitText } from "@/lib/auth/limits";
import { hashPassword, pretendToVerify, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession } from "@/lib/auth/session";
import { isWellFormedToken } from "@/lib/auth/tokens";
import { findInvitationByToken } from "@/lib/invitations";

export type AuthFormState = {
  error?: string;
  fieldErrors?: { name?: string; phone?: string; password?: string; code?: string };
  values?: { name?: string; phone?: string };
  /** Set once a code was sent, so the form asks for it. `shown` is the code itself, only while developing. */
  code?: { to: string; shown?: string };
} | undefined;

const MIN_PASSWORD_LENGTH = 8;
/** Checking a password takes work, more for a long one. */
const MAX_PASSWORD_LENGTH = 200;

function passwordError(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.length > MAX_PASSWORD_LENGTH) return `Use at most ${MAX_PASSWORD_LENGTH} characters.`;
}

/** The code typed in the form's second step. Null in the first step, or when another one is asked for. */
const codeFrom = (formData: FormData) => (formData.has("code") && !formData.has("again") ? String(formData.get("code")) : null);

/** The invite token a signup or login form carries, if it is well formed. */
function inviteTokenFrom(formData: FormData): string | null {
  const token = String(formData.get("invite") ?? "");
  return isWellFormedToken(token) ? token : null;
}

/**
 * Makes an account. The number has to be theirs: either an invite was sent to
 * it, or they type the code it gets, in a second step of the same form.
 */
export async function signup(_state: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const name = String(formData.get("name") ?? "").trim();
  const rawPhone = String(formData.get("phone") ?? "");
  const password = String(formData.get("password") ?? "");
  const values = { name, phone: rawPhone };

  const fieldErrors: NonNullable<AuthFormState>["fieldErrors"] = {};
  if (name.length < 2) fieldErrors.name = "Enter your name.";
  const phone = normalizePhone(rawPhone);
  if (!phone) fieldErrors.phone = PHONE_ERROR;
  const wrongPassword = passwordError(password);
  if (wrongPassword) fieldErrors.password = wrongPassword;
  if (Object.keys(fieldErrors).length > 0 || !phone) return { fieldErrors, values };

  // An invite is for one number: catch a typo now rather than after signup.
  const inviteToken = inviteTokenFrom(formData);
  let isInvited = false;
  if (inviteToken) {
    const invitation = await findInvitationByToken(inviteToken);
    if (invitation?.state === "valid" && invitation.phone !== phone) {
      return {
        fieldErrors: { phone: `This invite is for the number ending in ${invitation.phone.slice(-3)}.` },
        values,
      };
    }
    isInvited = invitation?.state === "valid";
  }

  const taken = { fieldErrors: { phone: "This number already has an account. Log in instead." }, values };
  if (await prisma.user.findUnique({ where: { phone }, select: { id: true } })) return taken;

  if (!isInvited) {
    const code = { to: formatPhone(phone) };
    const typed = codeFrom(formData);
    if (typed === null) {
      const sent = await sendCode(phone, "SIGNUP");
      // Someone who asks for another one stays where they are.
      if ("error" in sent) return { error: sent.error, values, code: formData.has("code") ? code : undefined };
      return { values, code: { ...code, shown: sent.shown } };
    }
    if (!(await spendCode(phone, "SIGNUP", typed))) return { fieldErrors: { code: CODE_ERROR }, values, code };
  }

  let user: { id: string };
  try {
    user = await prisma.user.create({
      data: { name, phone, passwordHash: await hashPassword(password), phoneVerifiedAt: new Date() },
    });
  } catch (error) {
    // The same form sent twice at the same moment.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return taken;
    throw error;
  }
  await createSession(user.id);

  // Invitees go back to their invite to accept it. Everyone else has no
  // events yet, so onboarding starts by naming one.
  redirect(inviteToken ? `/invite/${inviteToken}` : "/onboarding");
}

export async function login(_state: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const rawPhone = String(formData.get("phone") ?? "");
  const password = String(formData.get("password") ?? "");
  const values = { phone: rawPhone };

  // Same message and time for an unknown number and a wrong password, so the
  // form does not reveal which numbers have accounts.
  const wrong = { error: "Wrong phone number or password.", values };
  const phone = normalizePhone(rawPhone);
  if (!phone || password.length > MAX_PASSWORD_LENGTH) return wrong;

  // Counted before the password is checked, so many at once don't get more tries.
  const { wait, ids } = await takeAttempt({ loginByPhone: phone, loginByAddress: await visitorAddress() });
  if (wait > 0) return { error: `Too many tries. Wait ${waitText(wait)}, or choose a new password.`, values };
  const user = await prisma.user.findUnique({ where: { phone } });
  if (!(await (user ? verifyPassword(password, user.passwordHash) : pretendToVerify(password))) || !user) return wrong;
  await giveBack(ids);
  await forgetAttempts("loginByPhone", phone);

  return enter(user.id, formData);
}

/** Starts a session in the event they joined last, and goes there or to the invite they came with. */
async function enter(userId: string, formData: FormData): Promise<never> {
  const latest = await prisma.membership.findFirst({
    where: { userId, status: "ACTIVE" },
    orderBy: { joinedAt: "desc" },
    select: { eventId: true },
  });
  await createSession(userId, latest?.eventId);

  const inviteToken = inviteTokenFrom(formData);
  redirect(inviteToken ? `/invite/${inviteToken}` : "/");
}

/**
 * Replaces a forgotten password, in two steps: the number, then the code it got
 * with a new password. Never tells whether the number has an account. Everyone
 * who was logged in with the old password is logged out.
 */
export async function choosePassword(_state: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const rawPhone = String(formData.get("phone") ?? "");
  const values = { phone: rawPhone };
  const phone = normalizePhone(rawPhone);
  if (!phone) return { fieldErrors: { phone: PHONE_ERROR }, values };

  const code = { to: formatPhone(phone) };
  const typed = codeFrom(formData);
  if (typed === null) {
    const hasAccount = async () => (await prisma.user.count({ where: { phone } })) > 0;
    const sent = await sendCode(phone, "NEW_PASSWORD", hasAccount);
    if ("error" in sent) return { error: sent.error, values, code: formData.has("code") ? code : undefined };
    return { values, code: { ...code, shown: sent.shown } };
  }

  // Checked first, so that a password that is too short doesn't use up the code.
  const password = String(formData.get("password") ?? "");
  const wrongPassword = passwordError(password);
  if (wrongPassword) return { fieldErrors: { password: wrongPassword }, values, code };
  const passwordHash = await hashPassword(password);
  const isRight = await spendCode(phone, "NEW_PASSWORD", typed);
  const user = isRight ? await prisma.user.findUnique({ where: { phone }, select: { id: true } }) : null;
  if (!user) return { fieldErrors: { code: CODE_ERROR }, values, code };

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    prisma.user.updateMany({ where: { id: user.id, phoneVerifiedAt: null }, data: { phoneVerifiedAt: new Date() } }),
    prisma.session.deleteMany({ where: { userId: user.id } }),
  ]);
  await forgetAttempts("loginByPhone", phone);
  return enter(user.id, formData);
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

/** Logs out and returns to login with the invite kept, to switch accounts. */
export async function logoutToInvite(token: string) {
  await destroySession();
  redirect(isWellFormedToken(token) ? `/login?invite=${token}` : "/login");
}
