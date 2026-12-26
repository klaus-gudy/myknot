import { describe, expect, test } from "vitest";
import { login, logout } from "@/app/actions/auth";
import { hashPassword } from "@/lib/auth/password";
import { getSession } from "@/lib/auth/session";
import { getEventContext } from "@/lib/event-context";
import { prisma } from "@/lib/prisma";
import { createEvent, createUser, redirectOf, signInAs } from "./helpers";
import { cookieJar } from "./setup/cookies";

const PASSWORD = "correct horse battery";

async function createAccount() {
  const user = await createUser();
  return prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(PASSWORD) },
  });
}

function submitLogin(phone: string, password: string, invite?: string) {
  const form = new FormData();
  form.set("phone", phone);
  form.set("password", password);
  if (invite) form.set("invite", invite);
  return login(undefined, form);
}

describe("login", () => {
  test("works with the right password, however the number is typed", async () => {
    const user = await createAccount();
    const local = user.phone.replace("+255", "0");

    expect(await redirectOf(submitLogin(local, PASSWORD))).toBe("/");
    expect((await getSession())?.userId).toBe(user.id);
  });

  test("fails the same way for a wrong password and an unknown number", async () => {
    const user = await createAccount();
    const wrongPassword = await submitLogin(user.phone, "not the password");
    const unknownNumber = await submitLogin("+255712999999", PASSWORD);

    expect(wrongPassword?.error).toBeTruthy();
    expect(unknownNumber?.error).toBe(wrongPassword?.error);
    expect(await prisma.session.count()).toBe(0);
    expect(cookieJar.size).toBe(0);
  });

  test("ignores an invite value that is not a token", async () => {
    const user = await createAccount();
    expect(await redirectOf(submitLogin(user.phone, PASSWORD, "../../somewhere"))).toBe("/");
  });
});

describe("sessions", () => {
  test("an expired session does not count as signed in", async () => {
    const { event, owner } = await createEvent();
    await signInAs(owner);
    expect((await getEventContext(event.slug)).isOwner).toBe(true);

    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await getSession()).toBeNull();
    expect(await redirectOf(getEventContext(event.slug))).toBe("/login");
  });

  test("a made-up cookie does not count as signed in", async () => {
    await signInAs(await createUser());
    for (const name of cookieJar.keys()) cookieJar.set(name, "x".repeat(43));
    expect(await getSession()).toBeNull();
  });

  test("logging out ends the session, not just the cookie", async () => {
    await signInAs(await createUser());
    const copied = [...cookieJar];

    expect(await redirectOf(logout())).toBe("/login");
    for (const [name, value] of copied) cookieJar.set(name, value);
    expect(await getSession()).toBeNull();
  });
});
