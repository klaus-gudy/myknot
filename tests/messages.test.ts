import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { previewSms, sendSms, setFollowUps, setNoReminders } from "@/app/actions/messages";
import { createPledgeLink } from "@/app/actions/pledges";
import { daysAgo, isDaytime, nextDaytime } from "@/lib/dates";
import { notifyAfrica, onlyTo, pretendProvider, type SmsProvider } from "@/lib/messages/provider";
import { queueFollowUps, queueReminders, smsUsed } from "@/lib/messages/reminders";
import { askDelivery, giveUpStuck, sendNext } from "@/lib/messages/sender";
import { publicAddress, smsProvider } from "@/lib/messages/settings";
import { smsAreStuck, smsNotes } from "@/lib/messages/status";
import { reminderText, smsParts } from "@/lib/messages/texts";
import { DEFAULT_ROLES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs } from "./helpers";

const DAY = 24 * 60 * 60 * 1000;
/** Noon in Tanzania, far enough ahead that everything queued with the real clock is due. */
const NOON = new Date("2030-06-05T09:00:00Z");
const later = (ms: number) => new Date(NOON.getTime() + ms);

async function setUp() {
  const { event, owner } = await createEvent("Asha's Wedding");
  await prisma.event.update({ where: { id: event.id }, data: { smsLimit: 10 } });
  const neema = await addMember(event, "Committee");
  const juma = await addMember(event, "Committee");
  await prisma.user.update({ where: { id: neema.id }, data: { name: "Neema" } });
  await prisma.membership.updateMany({ where: { userId: neema.id }, data: { extraPermissions: ["send_sms"] } });
  return { event, owner, neema, juma };
}
let world: Awaited<ReturnType<typeof setUp>>;
beforeEach(async () => void (world = await setUp()));
afterEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllEnvs());

let phones = 0;
const addGuest = (collectorId: string | null = world.neema.id, data: object = {}) =>
  prisma.contributor.create({
    data: { eventId: world.event.id, name: "Baraka", phone: `+2557120${String(++phones).padStart(5, "0")}`, collectorId, ...data },
  });

/** Remembers what it was asked to send. */
function recorder(answer: Partial<SmsProvider> = {}) {
  const sent: { phone: string; text: string }[] = [];
  const provider: SmsProvider = {
    ...pretendProvider,
    ...answer,
    send: async (phone, text) => {
      sent.push({ phone, text });
      return answer.send ? answer.send(phone, text) : pretendProvider.send(phone, text);
    },
  };
  return { sent, provider };
}
async function sendAll(provider: SmsProvider, now = NOON) {
  while (await sendNext(provider, now));
}
const messages = () => prisma.message.findMany({ orderBy: [{ step: "asc" }, { createdAt: "asc" }] });
const queue = (now = NOON, contributorId?: string) =>
  queueReminders(world.event, world.neema.id, { now, contributorId, language: "SW" });

describe("queueing", () => {
  test("one SMS for each of the member's own guests who is due", async () => {
    const guest = await addGuest();
    await addGuest(world.juma.id);
    await addGuest(null);
    await addGuest(world.neema.id, { pledgeAmount: 5000 });
    await addGuest(world.neema.id, { phone: null });
    await addGuest(world.neema.id, { phone: "+254712345678" });
    await addGuest(world.neema.id, { noRemindersAt: new Date() });
    await signInAs(world.neema);
    expect(await previewSms(world.event.slug)).toMatchObject({
      guests: 1,
      left: 10,
      skipped: { "without a Tanzanian phone number": 2, "not to be reminded": 1 },
    });
    expect(await sendSms(world.event.slug, "SW")).toEqual({ queued: 1 });
    expect(await messages()).toMatchObject([{ contributorId: guest.id, sentById: world.neema.id, step: 1, status: "WAITING" }]);
  });

  test("pressing Send twice at once asks each guest once", async () => {
    await addGuest();
    await addGuest();
    await signInAs(world.neema);
    const results = await Promise.all([1, 2, 3].map(() => sendSms(world.event.slug, "SW")));
    expect(results.filter((r) => "queued" in r)).toEqual([{ queued: 2 }]);
    expect(await messages()).toHaveLength(2);
  });

  test("the database refuses the same reminder twice, unless the first one failed", async () => {
    const guest = await addGuest();
    const same = { eventId: world.event.id, contributorId: guest.id, step: 1, language: "SW" as const, parts: 1 };
    await prisma.message.create({ data: { ...same, status: "FAILED" } });
    await prisma.message.create({ data: { ...same, status: "UNSURE" } });
    await expect(prisma.message.create({ data: same })).rejects.toMatchObject({ code: "P2002" });
  });

  test("never goes past the event's limit, and then queues nothing", async () => {
    await prisma.event.update({ where: { id: world.event.id }, data: { smsLimit: 1 } });
    await addGuest();
    await addGuest();
    expect(await queue()).toEqual({ error: "This needs 2 SMS, and the event has 1 left." });
    expect(await messages()).toEqual([]);
  });

  test("a deleted guest's SMS still counts", async () => {
    const guest = await addGuest();
    await queue();
    await prisma.contributor.delete({ where: { id: guest.id } });
    expect(await smsUsed(prisma, world.event.id)).toBe(1);
  });

  test("a new event may send none", async () => {
    const { event, owner } = await createEvent();
    await prisma.contributor.create({ data: { eventId: event.id, name: "B", phone: "+255712000001", collectorId: owner.id } });
    expect(await queueReminders(event, owner.id, {})).toMatchObject({ error: expect.stringContaining("0 left") });
  });
});

describe("who may send", () => {
  test("no default role, and nobody without the permission", async () => {
    expect(DEFAULT_ROLES.filter((r) => r.permissions.includes("send_sms"))).toEqual([]);
    const guest = await addGuest(world.juma.id);
    await signInAs(world.juma);
    for (const call of [
      () => previewSms(world.event.slug),
      () => sendSms(world.event.slug, "SW", guest.id),
      () => setNoReminders(world.event.slug, guest.id, true),
      () => setFollowUps(world.event.slug, true),
    ]) {
      await expect(call()).rejects.toThrow("Not allowed");
    }
    expect(await messages()).toEqual([]);
  });

  test("not another member's guest, nor one of another event, not even the owner", async () => {
    const jumas = await addGuest(world.juma.id);
    const other = await createEvent();
    const elsewhere = await prisma.contributor.create({
      data: { eventId: other.event.id, name: "B", phone: "+255712999999", collectorId: world.owner.id },
    });
    for (const user of [world.neema, world.owner]) {
      await signInAs(user);
      for (const { id } of [jumas, elsewhere]) {
        expect(await sendSms(world.event.slug, "SW", id)).toHaveProperty("error");
        await setNoReminders(world.event.slug, id, true);
      }
    }
    expect(await messages()).toEqual([]);
    expect(await prisma.contributor.count({ where: { noRemindersAt: { not: null } } })).toBe(0);
  });

  test("turning on follow-ups also takes managing the event", async () => {
    await signInAs(world.neema);
    await expect(setFollowUps(world.event.slug, true)).rejects.toThrow("Not allowed");
    await signInAs(world.owner);
    await setFollowUps(world.event.slug, true);
    expect(await prisma.event.findUnique({ where: { id: world.event.id } })).toMatchObject({ followUps: true });
  });
});

describe("sending", () => {
  test("sends each once, also with several senders", async () => {
    const guests = await Promise.all([1, 2, 3, 4, 5].map(() => addGuest()));
    await queue();
    const { sent, provider } = recorder();
    await Promise.all([1, 2, 3].map(() => sendAll(provider)));
    expect(sent.map((s) => s.phone).toSorted()).toEqual(guests.map((g) => g.phone).toSorted());
    expect(sent[0].text).toContain("Habari Baraka, ni Neema.");
    expect((await messages()).every((m) => m.status === "SENT" && m.providerId)).toBe(true);
  });

  test("not at night", async () => {
    await addGuest();
    const night = new Date("2030-06-05T19:00:00Z");
    await queue(night);
    const { sent, provider } = recorder();
    expect(await sendNext(provider, night)).toBeNull();
    // Even one that should have gone out in the day.
    await prisma.message.updateMany({ data: { nextAt: NOON } });
    expect(await sendNext(provider, night)).toBeNull();
    expect(sent).toEqual([]);
  });

  test.each([
    ["pledged", "not_a_guest", { pledgeAmount: 1000 }],
    ["said no", "no_reminders", { noRemindersAt: new Date() }],
    ["was moved", "not_allowed", { collectorId: null }],
  ])("nothing to a guest who %s meanwhile", async (_, problem, data) => {
    const guest = await addGuest();
    await queue();
    await prisma.contributor.update({ where: { id: guest.id }, data });
    const { sent, provider } = recorder();
    await sendAll(provider);
    expect(sent).toEqual([]);
    expect(await messages()).toMatchObject([{ status: "CANCELLED", problem }]);
  });

  test("nothing once the member may no longer send, or the event is stopped", async () => {
    await addGuest();
    const { sent, provider } = recorder();
    await queue();
    await prisma.membership.updateMany({ where: { userId: world.neema.id }, data: { extraPermissions: [] } });
    await sendAll(provider);
    await prisma.membership.updateMany({ where: { userId: world.neema.id }, data: { extraPermissions: ["send_sms"] } });
    await queue();
    await prisma.event.update({ where: { id: world.event.id }, data: { smsLimit: 0 } });
    await sendAll(provider);
    expect(sent).toEqual([]);
    expect((await messages()).map((m) => m.status)).toEqual(["CANCELLED", "CANCELLED"]);
  });

  test("one that may have gone out is never sent again", async () => {
    await addGuest();
    await queue();
    const { sent, provider } = recorder({ send: async () => ({ result: "unsure" }) });
    await sendAll(provider);
    await sendAll(provider, later(3 * DAY));
    expect(sent).toHaveLength(1);
    expect(await messages()).toMatchObject([{ status: "UNSURE" }]);
  });

  test("a sender that stopped in the middle loses nothing and repeats nothing", async () => {
    await addGuest();
    await addGuest();
    await queue();
    const never = recorder({ send: () => new Promise(() => {}) });
    void sendNext(never.provider, NOON);
    await vi.waitFor(() => expect(never.sent).toHaveLength(1));
    expect(await giveUpStuck(later(60_000))).toBe(0);
    expect(await giveUpStuck(later(3 * 60_000))).toBe(1);
    const next = recorder();
    await sendAll(next.provider);
    expect(next.sent).toHaveLength(1);
    expect(next.sent[0].phone).not.toBe(never.sent[0].phone);
    expect((await messages()).map((m) => m.status).toSorted()).toEqual(["SENT", "UNSURE"]);
  });

  test("a problem with the account is tried three times, then shown", async () => {
    const guest = await addGuest();
    await queue();
    const { sent, provider } = recorder({ send: async () => ({ result: "later", problem: "account", detail: "HTTP 401" }) });
    for (let i = 0; i < 5; i++) await sendAll(provider, later(i * 20 * 60_000));
    expect(sent).toHaveLength(3);
    expect((await smsNotes(world.event.id, [guest.id])).get(guest.id)?.note).toEqual({
      text: "SMS failed: The SMS account has a problem",
      failed: true,
    });
    // Once it is fixed the guest can be asked again, and the failed one costs nothing.
    expect(await smsUsed(prisma, world.event.id)).toBe(0);
    expect(await queue()).toEqual({ queued: 1 });
  });

  test("asks whether it arrived, less and less often, and then stops", async () => {
    await addGuest();
    await queue();
    await sendAll(pretendProvider);
    const delivery = vi.fn<SmsProvider["delivery"]>(async () => "on its way");
    const provider = { ...pretendProvider, delivery };
    await askDelivery(provider, NOON);
    expect(delivery).not.toHaveBeenCalled();
    for (let day = 1; day < 12; day++) await askDelivery(provider, later(day * 2 * DAY));
    expect(delivery).toHaveBeenCalledTimes(6);
    expect(await messages()).toMatchObject([{ status: "SENT", nextAt: null }]);
  });

  test.each([
    ["delivered", "DELIVERED"],
    ["failed", "FAILED"],
  ] as const)("shows that it %s", async (answer, status) => {
    await addGuest();
    await queue();
    await sendAll(pretendProvider);
    await askDelivery({ ...pretendProvider, delivery: async () => answer }, later(DAY));
    expect(await messages()).toMatchObject([{ status }]);
    // It was paid for either way.
    expect(await smsUsed(prisma, world.event.id)).toBe(1);
  });

  test("the member is told when nothing goes out", async () => {
    await addGuest();
    await queue();
    expect(await smsAreStuck(world.event.id, world.neema.id, later(30 * 60_000))).toBe(false);
    expect(await smsAreStuck(world.event.id, world.neema.id, later(2 * 60 * 60_000))).toBe(true);
    await sendAll(pretendProvider);
    expect(await smsAreStuck(world.event.id, world.neema.id, later(2 * 60 * 60_000))).toBe(false);
  });
});

describe("asking again", () => {
  test("after 7 days, three times at most; sooner only one by one", async () => {
    const guest = await addGuest();
    const steps: number[] = [];
    for (const day of [0, 8, 16, 24]) {
      const done = await queue(later(day * DAY));
      if ("queued" in done) steps.push(done.queued);
      await sendAll(pretendProvider, later(day * DAY));
      if (day === 0) {
        expect(await queue(later(3 * DAY))).toEqual({ queued: 0 });
        expect((await prisma.message.count())).toBe(1);
      }
    }
    expect(steps).toEqual([1, 1, 1, 0]);
    expect((await messages()).map((m) => m.step)).toEqual([1, 2, 3]);
    const other = await addGuest();
    await queue(NOON, other.id);
    await sendAll(pretendProvider);
    expect(await queue(later(DAY), other.id)).toEqual({ queued: 1 });
    expect(await queue(later(30 * DAY), guest.id)).toEqual({ queued: 0 });
  });

  test("by itself only when the event turned it on, and never the first time", async () => {
    await addGuest();
    await queueReminders(world.event, world.neema.id, { now: NOON, language: "EN" });
    await sendAll(pretendProvider);
    await addGuest();
    expect(await queueFollowUps(later(8 * DAY))).toBe(0);
    await prisma.event.update({ where: { id: world.event.id }, data: { followUps: true } });
    expect(await queueFollowUps(later(3 * DAY))).toBe(0);
    expect(await queueFollowUps(later(8 * DAY))).toBe(1);
    expect(await queueFollowUps(later(8 * DAY))).toBe(0);
    expect((await messages())[1]).toMatchObject({ step: 2, automatic: true, language: "EN" });
  });
});

test("a follow-up that failed is not tried again by itself", async () => {
  await addGuest();
  await prisma.event.update({ where: { id: world.event.id }, data: { followUps: true } });
  await queue();
  await sendAll(pretendProvider);
  expect(await queueFollowUps(later(8 * DAY))).toBe(1);
  await sendAll(recorder({ send: async () => ({ result: "refused", problem: "number" }) }).provider, later(8 * DAY));
  expect(await queueFollowUps(later(9 * DAY))).toBe(0);
  // Someone can still choose to.
  expect(await queue(later(9 * DAY))).toEqual({ queued: 1 });
});

describe("the text", () => {
  const about = { name: "Baraka Mwakyusa", member: "Neema Lyimo", event: "Harusi ya Asha", phone: "0712 345 678" };
  const link = "https://myknot.example/p/abcdefghijklmnop";

  test.each([1, 2, 3])("%i fits one SMS, or two for the last", (step) => {
    for (const language of ["SW", "EN"] as const) {
      for (const text of [reminderText(step, language, { ...about, link: null }), reminderText(step, language, { ...about, link })]) {
        expect(text).toContain("Baraka Mwakyusa");
        expect(smsParts(text), `${text.length}: ${text}`).toBeLessThanOrEqual(2);
      }
      if (step < 3) expect(smsParts(reminderText(step, language, { ...about, link: null }))).toBe(1);
    }
  });

  test("letters that would cost more are made plain", () => {
    const text = reminderText(1, "EN", { ...about, name: "Zoë", event: "Asha’s “Big”  Day", link: null });
    expect(text).toContain("Zoe");
    expect(text).toContain(`Asha's "Big" Day`);
  });

  test("counts like Notify Africa", () => {
    expect([160, 161, 306, 307].map((n) => smsParts("a".repeat(n)))).toEqual([1, 2, 2, 3]);
    expect([70, 71].map((n) => smsParts("é".repeat(n)))).toEqual([1, 2]);
  });

  test("has the pledge link only when guests can open it", async () => {
    await addGuest();
    await signInAs(world.neema);
    await createPledgeLink(world.event.slug);
    expect(await previewSms(world.event.slug)).toMatchObject({ withoutLink: true });
    vi.stubEnv("APP_URL", "https://myknot.example/");
    const preview = await previewSms(world.event.slug);
    expect(preview?.SW.sample).toMatch(/Ahidi hapa: https:\/\/myknot\.example\/p\/[\w-]{16}$/);
    expect(publicAddress({ APP_URL: "http://localhost:4100" })).toBeNull();
    expect(publicAddress({ APP_URL: "https://localhost" })).toBeNull();
  });
});

describe("Notify Africa", () => {
  const provider = notifyAfrica({ key: "ntfy_test", sender: "MYKNOT", baseUrl: "https://sms.test" });
  const answer = (status: number, body: unknown) => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };

  test("sends what its documentation asks for", async () => {
    const fetch = answer(202, { status: 202, data: { messageId: "uuid-1", status: "SENT" } });
    expect(await provider.send("+255712345678", "Habari")).toEqual({ result: "sent", id: "uuid-1" });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://sms.test/api/v1/api/messages/send");
    expect(init).toMatchObject({ method: "POST", headers: { Authorization: "Bearer ntfy_test" } });
    expect(JSON.parse(String(init!.body))).toEqual({ phone_number: "+255712345678", message: "Habari", sender_id: "MYKNOT" });
  });

  test.each([
    [400, { message: "Only Tanzanian phone numbers are supported" }, { result: "refused", problem: "number" }],
    [400, { message: "Insufficient credits" }, { result: "later" }],
    [401, {}, { result: "later", detail: "HTTP 401" }],
    [404, {}, { result: "later" }],
    [500, {}, { result: "unsure" }],
    [202, { data: {} }, { result: "unsure" }],
    [202, { data: { messageId: "x", status: "FAILED" } }, { result: "refused", problem: "delivery" }],
  ])("answer %i %j", async (status, body, expected) => {
    answer(status, body);
    expect(await provider.send("+255712345678", "Habari")).toMatchObject(expected);
  });

  test("no answer means it may have been sent, no connection means it wasn't", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new DOMException("", "TimeoutError")));
    expect(await provider.send("+255712345678", "a")).toEqual({ result: "unsure" });
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("", { cause: { code: "ENOTFOUND" } })));
    expect(await provider.send("+255712345678", "a")).toMatchObject({ result: "later" });
  });

  test.each([
    ["DELIVERED", "delivered"],
    ["FAILED", "failed"],
    ["SENT", "on its way"],
  ])("status %s", async (status, expected) => {
    answer(200, { data: { status } });
    expect(await provider.delivery("uuid-1")).toBe(expected);
  });
});

describe("settings", () => {
  const real = { SMS_PROVIDER: "notify_africa", NOTIFY_SMS_API_KEY: "ntfy_test", NOTIFY_SMS_SENDER_ID: "MYKNOT" };

  test("only pretends until told otherwise, and tests always do", () => {
    expect(smsProvider({})).toBe(pretendProvider);
    expect(smsProvider()).toBe(pretendProvider);
    expect(() => smsProvider({ SMS_PROVIDER: "notify_africa" })).toThrow("NOTIFY_SMS_API_KEY");
  });

  test("outside production only test numbers are reached", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const env of [real, { ...real, SMS_TEST_NUMBERS: "0712 000 111" }]) {
      expect(await smsProvider(env).send("+255712345678", "a")).toEqual({ result: "refused", problem: "test_only" });
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(await onlyTo(["+255712345678"], pretendProvider).send("+255712345678", "a")).toMatchObject({ result: "sent" });
    expect(smsProvider({ ...real, NODE_ENV: "production" }).name).toBe("Notify Africa");
  });
});

test("daytime is 9:00 to 19:00 in Tanzania", () => {
  const at = (utc: string) => new Date(`2030-06-05T${utc}:00Z`);
  expect(["05:59", "06:00", "15:59", "16:00"].map((t) => isDaytime(at(t)))).toEqual([false, true, true, false]);
  expect(nextDaytime(at("03:00"))).toEqual(at("06:00"));
  expect(nextDaytime(at("10:00"))).toEqual(at("10:00"));
  expect(nextDaytime(at("16:00"))).toEqual(new Date("2030-06-06T06:00:00Z"));
  // After midnight there, still the day before in UTC.
  expect(nextDaytime(at("22:00"))).toEqual(new Date("2030-06-06T06:00:00Z"));
  expect([at("08:00"), new Date("2030-06-04T20:00:00Z"), new Date("2030-06-02T08:00:00Z")].map((d) => daysAgo(d, at("12:00")))).toEqual([
    "today",
    "yesterday",
    "3 days ago",
  ]);
});
