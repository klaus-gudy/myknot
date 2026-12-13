"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession } from "@/lib/auth/session";

export type AuthFormState = {
  error?: string;
  fieldErrors?: { name?: string; phone?: string; password?: string };
  values?: { name?: string; phone?: string };
} | undefined;

const MIN_PASSWORD_LENGTH = 8;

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

  const existing = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
  if (existing) {
    return { fieldErrors: { phone: "This number already has an account. Log in instead." }, values };
  }

  const user = await prisma.user.create({
    data: { name, phone, passwordHash: await hashPassword(password) },
  });
  await createSession(user.id);

  // A new account has no events yet, so onboarding starts by naming one.
  redirect("/onboarding");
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

  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
