"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession } from "@/lib/auth/session";
import { isWellFormedToken } from "@/lib/auth/tokens";
import { findInvitationByToken } from "@/lib/invitations";

export type AuthFormState = {
  error?: string;
  fieldErrors?: { name?: string; phone?: string; password?: string };
  values?: { name?: string; phone?: string };
} | undefined;

const MIN_PASSWORD_LENGTH = 8;

/** The invite token a signup or login form carries, if it is well formed. */
function inviteTokenFrom(formData: FormData): string | null {
  const token = String(formData.get("invite") ?? "");
  return isWellFormedToken(token) ? token : null;
}

export async function signup(_state: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const name = String(formData.get("name") ?? "").trim();
  const rawPhone = String(formData.get("phone") ?? "");
  const password = String(formData.get("password") ?? "");
  const values = { name, phone: rawPhone };

  const fieldErrors: NonNullable<AuthFormState>["fieldErrors"] = {};
  if (name.length < 2) fieldErrors.name = "Enter your name.";
  const phone = normalizePhone(rawPhone);
  if (!phone) fieldErrors.phone = "Enter a valid phone number.";
  if (password.length < MIN_PASSWORD_LENGTH) {
    fieldErrors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (Object.keys(fieldErrors).length > 0 || !phone) return { fieldErrors, values };

  // An invite is for one number: catch a typo now rather than after signup.
  const inviteToken = inviteTokenFrom(formData);
  if (inviteToken) {
    const invitation = await findInvitationByToken(inviteToken);
    if (invitation?.state === "valid" && invitation.phone !== phone) {
      return {
        fieldErrors: { phone: `This invite is for the number ending in ${invitation.phone.slice(-3)}.` },
        values,
      };
    }
  }

  const existing = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
  if (existing) {
    return { fieldErrors: { phone: "This number already has an account. Log in instead." }, values };
  }

  const user = await prisma.user.create({
    data: { name, phone, passwordHash: await hashPassword(password) },
  });
  await createSession(user.id);

  // Invitees go back to their invite to accept it. Everyone else has no
  // events yet, so onboarding starts by naming one.
  redirect(inviteToken ? `/invite/${inviteToken}` : "/onboarding");
}

export async function login(_state: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const rawPhone = String(formData.get("phone") ?? "");
  const password = String(formData.get("password") ?? "");
  const values = { phone: rawPhone };

  const phone = normalizePhone(rawPhone);
  const user = phone ? await prisma.user.findUnique({ where: { phone } }) : null;
  // Same message for an unknown number and a wrong password, so the form
  // does not reveal which numbers have accounts.
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return { error: "Wrong phone number or password.", values };
  }

  const latest = await prisma.membership.findFirst({
    where: { userId: user.id, status: "ACTIVE" },
    orderBy: { joinedAt: "desc" },
    select: { eventId: true },
  });
  await createSession(user.id, latest?.eventId);

  const inviteToken = inviteTokenFrom(formData);
  redirect(inviteToken ? `/invite/${inviteToken}` : "/");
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
