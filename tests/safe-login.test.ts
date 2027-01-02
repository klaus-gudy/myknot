import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { choosePassword, login, signup } from "@/app/actions/auth";
import { createInvitation } from "@/app/actions/invitations";
import { createPledgeLink, submitPledge } from "@/app/actions/pledges";
import { sendCode, spendCode } from "@/lib/auth/codes";
import { LIMITS, forgetOld, takeAttempt, visitorAddress } from "@/lib/auth/limits";
import { hashPassword } from "@/lib/auth/password";
import { getSession } from "@/lib/auth/session";
import { findOwnLinkCode } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";
import { createEvent, createUser, redirectOf, roleNamed, signInAs, signOut } from "./helpers";
import { requestHeaders } from "./setup/cookies";

const PASSWORD = "correct horse battery";
const PHONE = "+255712000001";
const MINUTE = 60_000;

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const submitSignup = (values: Record<string, string> = {}) =>
  signup(undefined, form({ name: "Asha", phone: "0712 000 001", password: PASSWORD, ...values }));
const submitChoice = (values: Record<string, string>) => choosePassword(undefined, form({ phone: "0712 000 001", ...values }));
const submitLogin = (phone: string, password: string) => login(undefined, form({ phone, password }));
const from = (address: string) => requestHeaders.set("x-forwarded-for", address);

const createAccount = async (phone = PHONE) => {
  const user = await createUser();
  return prisma.user.update({ where: { id: user.id }, data: { phone, passwordHash: await hashPassword(PASSWORD) } });
};
/** Lets a minute go by for the limits, without waiting for it. */
const minutePasses = () =>
  prisma.$executeRaw`UPDATE "Attempt" SET "createdAt" = "createdAt" - interval '61 seconds'`;
const another = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("signing up", () => {
  test("takes the code that was sent to the number", async () => {
    const first = await submitSignup();
    expect(first).toMatchObject({ code: { to: "0712 000 001", shown: expect.stringMatching(/^\d{6}$/) } });
    // Nothing that was typed as a password comes back.
    expect(JSON.stringify(first)).not.toContain(PASSWORD);
    expect(await prisma.user.count()).toBe(0);

    const code = first!.code!.shown!;
    expect(await submitSignup({ code: another(code) })).toMatchObject({ fieldErrors: { code: expect.any(String) }, code: { to: "0712 000 001" } });
    expect(await submitSignup({ code: "" })).toMatchObject({ fieldErrors: { code: expect.any(String) } });
    expect(await prisma.user.count()).toBe(0);

    expect(await redirectOf(submitSignup({ code: ` ${code.slice(0, 3)} ${code.slice(3)}` }))).toBe("/onboarding");
    expect(await prisma.user.findFirst()).toMatchObject({ phone: PHONE, phoneVerifiedAt: expect.any(Date) });
  });

  test("not with a code for another number or another purpose", async () => {
    const other = await sendCode("+255712000002", "SIGNUP");
    await submitSignup();
    expect(await submitSignup({ code: (other as { shown: string }).shown })).toMatchObject({ fieldErrors: { code: expect.any(String) } });
    await minutePasses();
    const forPassword = await submitChoice({});
    expect(await submitSignup({ code: forPassword!.code!.shown! })).toMatchObject({ fieldErrors: { code: expect.any(String) } });
    expect(await prisma.user.count()).toBe(0);
  });

  test("an invite to the number is enough, and one that was cancelled isn't", async () => {
    const { event, owner } = await createEvent();
    await signInAs(owner);
    const invite = async (phone: string) => {
      const role = await roleNamed(event, "Member");
      const made = await createInvitation(event.slug, undefined, form({ phone, roleId: role.id }));
      if (made?.status !== "created") throw new Error("No invite");
      return made.token;
    };
    const token = await invite("0712000001");
    const old = await invite("0712000002");
    await prisma.invitation.updateMany({ where: { phone: "+255712000002" }, data: { status: "REVOKED" } });
    signOut();
    expect(await redirectOf(submitSignup({ invite: token }))).toBe(`/invite/${token}`);
    expect(await submitSignup({ phone: "0712000002", invite: old })).toMatchObject({ code: { to: "0712 000 002" } });
    expect(await prisma.user.count({ where: { phone: "+255712000002" } })).toBe(0);
  });

  test("the same form twice at once makes one account", async () => {
    const code = (await submitSignup())!.code!.shown!;
    const results = await Promise.allSettled([1, 2, 3].map(() => submitSignup({ code })));
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("a forgotten password", () => {
  test("is replaced with a code, and every other login ends", async () => {
    const user = await createAccount();
    await signInAs(user);
    signOut();
    const code = (await submitChoice({}))!.code!.shown!;
    // A password that is too short doesn't use up the code.
    expect(await submitChoice({ code, password: "short" })).toMatchObject({ fieldErrors: { password: expect.any(String) } });
    expect(await redirectOf(submitChoice({ code, password: "a brand new one" }))).toBe("/");
    expect((await getSession())?.userId).toBe(user.id);
    expect(await prisma.session.count()).toBe(1);

    expect(await submitLogin(PHONE, PASSWORD)).toMatchObject({ error: expect.stringContaining("Wrong") });
    expect(await redirectOf(submitLogin(PHONE, "a brand new one"))).toBe("/");
    // Used once.
    expect(await submitChoice({ code, password: "yet another one" })).toMatchObject({ fieldErrors: { code: expect.any(String) } });
  });

  test("a number without an account gets the same answers, and no SMS", async () => {
    vi.stubEnv("SMS_PROVIDER", "notify_africa");
    vi.stubEnv("NOTIFY_SMS_API_KEY", "key");
    vi.stubEnv("NOTIFY_SMS_SENDER_ID", "sender");
    vi.stubEnv("SMS_TEST_NUMBERS", "0712000001,0712000002");
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)).phone_number);
      return Response.json({ data: { messageId: "1" } });
    });
    await createAccount();
    const known = await submitChoice({});
    const unknown = await submitChoice({ phone: "0712 000 002" });
    expect(known).toEqual({ values: { phone: "0712 000 001" }, code: { to: "0712 000 001", shown: undefined } });
    expect(unknown).toEqual({ values: { phone: "0712 000 002" }, code: { to: "0712 000 002", shown: undefined } });
    await vi.waitFor(() => expect(sent).toEqual([PHONE]));

    const wrong = { code: "000000", password: PASSWORD };
    expect((await submitChoice({ ...wrong, phone: "0712 000 002" }))?.fieldErrors).toEqual({ code: expect.any(String) });
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("a code", () => {
  const shown = async () => ((await sendCode(PHONE, "SIGNUP")) as { shown: string }).shown;

  test("works once, for ten minutes, and only the latest", async () => {
    const first = await shown();
    expect(await spendCode(PHONE, "SIGNUP", first, new Date(Date.now() + 11 * MINUTE))).toBe(false);
    await minutePasses();
    const second = await shown();
    if (first !== second) expect(await spendCode(PHONE, "SIGNUP", first)).toBe(false);
    const results = await Promise.all([1, 2, 3].map(() => spendCode(PHONE, "SIGNUP", second)));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  test("stops after five wrong tries, also at once", async () => {
    const code = await shown();
    await Promise.all([1, 2, 3, 4, 5, 6, 7].map(() => spendCode(PHONE, "SIGNUP", another(code))));
    expect(await prisma.loginCode.findFirst()).toMatchObject({ tries: 5 });
    expect(await spendCode(PHONE, "SIGNUP", code)).toBe(false);
  });

  test("is never stored as it is", async () => {
    const code = await shown();
    expect((await prisma.loginCode.findFirstOrThrow()).codeHash).toMatch(/^scrypt\$/);
    expect(JSON.stringify(await prisma.loginCode.findFirst({ select: { codeHash: true } }))).not.toContain(`"${code}"`);
  });

  test("is limited by number and by internet address", async () => {
    expect(await sendCode(PHONE, "SIGNUP")).toHaveProperty("shown");
    expect(await sendCode(PHONE, "NEW_PASSWORD")).toEqual({ error: expect.stringContaining("Wait 1 minute") });
    for (let i = 1; i < LIMITS.codeByPhoneDaily.most; i++) {
      await minutePasses();
      expect(await sendCode(PHONE, "SIGNUP")).toHaveProperty("shown");
    }
    await minutePasses();
    expect(await sendCode(PHONE, "SIGNUP")).toEqual({ error: expect.stringMatching(/Wait \d+ hours/) });

    from("10.0.0.9");
    const many = await Promise.all(
      Array.from({ length: LIMITS.codeByAddress.most + 3 }, (_, i) => sendCode(`+2557130000${String(i).padStart(2, "0")}`, "SIGNUP")),
    );
    expect(many.filter((r) => "error" in r)).toHaveLength(3);
  });

  test("goes to Tanzanian numbers only, and a real server without SMS sends and shows none", async () => {
    expect(await sendCode("+254712345678", "SIGNUP")).toEqual({ error: expect.stringContaining("Tanzanian") });
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SMS_PROVIDER", "");
    expect(await sendCode(PHONE, "SIGNUP")).toEqual({ error: expect.stringContaining("can't send codes") });
    expect(await prisma.loginCode.count()).toBe(0);
  });
});

describe("trying passwords", () => {
  beforeEach(async () => void (await createAccount()));

  test("stops after ten wrong ones for a number, also at once, and a new password helps", async () => {
    const results = await Promise.all(Array.from({ length: 13 }, () => submitLogin(PHONE, "wrong password")));
    expect(results.filter((r) => r?.error?.startsWith("Too many"))).toHaveLength(3);
    expect(await submitLogin(PHONE, PASSWORD)).toMatchObject({ error: expect.stringContaining("Wait 15 minutes") });
    // The same for a number without an account.
    const unknown = await Promise.all(Array.from({ length: 11 }, () => submitLogin("0712000009", "wrong password")));
    expect(unknown.filter((r) => r?.error?.startsWith("Too many"))).toHaveLength(1);

    const code = (await submitChoice({}))!.code!.shown!;
    expect(await redirectOf(submitChoice({ code, password: "a brand new one" }))).toBe("/");
    expect(await redirectOf(submitLogin(PHONE, "a brand new one"))).toBe("/");
  });

  test("a right one starts the count again and uses nothing", async () => {
    for (let i = 0; i < 9; i++) await submitLogin(PHONE, "wrong password");
    expect(await redirectOf(submitLogin(PHONE, PASSWORD))).toBe("/");
    expect(await submitLogin(PHONE, "wrong password")).toMatchObject({ error: expect.stringContaining("Wrong") });
    expect(await redirectOf(submitLogin(PHONE, PASSWORD))).toBe("/");
  });
});

describe("counting", () => {
  test("only the address the nearest server added counts", async () => {
    from("1.1.1.1, 10.0.0.7");
    expect(await visitorAddress()).toBe("10.0.0.7");
  });

  test("starts again once the time is over, and takes nothing when one of several is used up", async () => {
    const now = new Date();
    expect(await takeAttempt({ codeByPhone: "a" }, now)).toMatchObject({ wait: 0 });
    expect(await takeAttempt({ codeByPhone: "a", codeByAddress: "b" }, now)).toEqual({ wait: 1 });
    expect(await prisma.attempt.count()).toBe(1);
    expect(await takeAttempt({ codeByPhone: "a" }, new Date(now.getTime() + MINUTE + 1))).toMatchObject({ wait: 0 });
  });

  test("keeps no phone or address, and nothing for longer than a day", async () => {
    from("10.0.0.7");
    await sendCode(PHONE, "SIGNUP");
    const kept = JSON.stringify(await prisma.attempt.findMany());
    expect(kept).not.toContain("712000001");
    expect(kept).not.toContain("10.0.0.7");
    await forgetOld(new Date(Date.now() + 23 * 60 * MINUTE));
    expect(await prisma.loginCode.count()).toBe(1);
    await forgetOld(new Date(Date.now() + 25 * 60 * MINUTE));
    expect([await prisma.loginCode.count(), await prisma.attempt.count()]).toEqual([0, 0]);
  });
});

test("one visitor can't use up a pledge link for everyone", async () => {
  const { event, owner } = await createEvent();
  await signInAs(owner);
  await createPledgeLink(event.slug);
  const link = (await findOwnLinkCode(event.id, owner.id))!;
  signOut();
  const pledge = (i: number) =>
    submitPledge(link, undefined, form({ name: "Baraka", phone: `07130000${String(i).padStart(2, "0")}`, amount: "1,000", extra: "" }));
  from("10.0.0.7");
  await prisma.attempt.deleteMany();
  for (let i = 0; i < LIMITS.pledgeByAddress.most; i++) expect(await pledge(i)).toEqual({ status: "sent" });
  expect(await pledge(90)).toMatchObject({ status: "error", formError: expect.stringContaining("wait") });
  from("10.0.0.8");
  expect(await pledge(91)).toEqual({ status: "sent" });
});
