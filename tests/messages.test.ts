import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openedWhatsApp, previewSms, sendMessages, setFollowUps, setNoReminders, smsChoices } from "@/app/actions/messages";
import { createPledgeLink, ensurePledgeLink } from "@/app/actions/pledges";
import { daysAgo, isDaytime, nextDaytime } from "@/lib/dates";
import { notifyAfrica, onlyTo, pretendProvider, type SmsProvider } from "@/lib/messages/provider";
import { queueFollowUps, queueMessages, smsUsed } from "@/lib/messages/queue";
import { askDelivery, giveUpStuck, sendNext } from "@/lib/messages/sender";
import { publicAddress, smsProvider } from "@/lib/messages/settings";
import { smsAreStuck, smsNotes } from "@/lib/messages/status";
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
  queueMessages(world.event, world.neema.id, { now, contributorId, language: "SW" });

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
    expect(await previewSms(world.event.slug, {})).toMatchObject({
      people: 1,
      left: 10,
      skipped: { "without a Tanzanian phone number": 2, "not to be messaged": 1 },
    });
    expect(await sendMessages(world.event.slug, { language: "SW" })).toEqual({ queued: 1 });
    expect(await messages()).toMatchObject([{ contributorId: guest.id, sentById: world.neema.id, step: 1, status: "WAITING" }]);
  });

  test("pressing Send twice at once asks each guest once", async () => {
    await addGuest();
    await addGuest();
    await signInAs(world.neema);
    const results = await Promise.all([1, 2, 3].map(() => sendMessages(world.event.slug, { language: "SW" })));
    expect(results.filter((r) => "queued" in r)).toEqual([{ queued: 2 }]);
    expect(await messages()).toHaveLength(2);
  });

  test("the database refuses the same reminder twice, unless the first one failed", async () => {
    const guest = await addGuest();
    const same = { eventId: world.event.id, contributorId: guest.id, step: 1, templateKey: "contribution_invitation", language: "SW" as const, parts: 1 };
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
    expect(await queueMessages(event, owner.id, {})).toMatchObject({ error: expect.stringContaining("0 left") });
  });
});

describe("who may send", () => {
  test("no default role, and nobody without the permission", async () => {
    expect(DEFAULT_ROLES.filter((r) => r.permissions.includes("send_sms"))).toEqual([]);
    const guest = await addGuest(world.juma.id);
    await signInAs(world.juma);
    for (const call of [
      () => previewSms(world.event.slug, {}),
      () => sendMessages(world.event.slug, { contributorId: guest.id }),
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
        expect(await sendMessages(world.event.slug, { contributorId: id })).toHaveProperty("error");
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
    ["pledged", "outdated", { pledgeAmount: 1000 }],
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
      text: "SMS failed: The account that sends has a problem",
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
    await queueMessages(world.event, world.neema.id, { now: NOON, language: "EN" });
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

test("has the pledge link only when guests can open it", async () => {
  await addGuest();
  await signInAs(world.neema);
  await createPledgeLink(world.event.slug);
  const sample = async () => (await previewSms(world.event.slug, {})).sample;
  expect(await sample()).toContain("Nipigie: 07");
  vi.stubEnv("APP_URL", "https://myknot.example/");
  expect(await sample()).toMatch(/Ahidi hapa: https:\/\/myknot\.example\/p\/[\w-]{16}$/);
  expect(publicAddress({ APP_URL: "http://localhost:4100" })).toBeNull();
  expect(publicAddress({ APP_URL: "https://localhost" })).toBeNull();
});

describe("inviting", () => {
  const onWhatsApp = { channel: "WHATSAPP" } as const;
  const slug = () => world.event.slug;
  /** Committee members share their link, and may not send SMS. */
  beforeEach(() => signInAs(world.juma));

  test("only the ticked ones get an SMS, and only the member's own", async () => {
    const [a, b] = [await addGuest(), await addGuest()];
    await addGuest();
    const jumas = await addGuest(world.juma.id);
    const pledged = await addGuest(world.neema.id, { pledgeAmount: 5000 });
    await signInAs(world.neema);
    const contributorIds = [a.id, b.id, b.id, jumas.id, pledged.id];
    expect(await previewSms(slug(), { contributorIds })).toMatchObject({
      people: 2,
      skipped: { "no longer your guests to ask": 2 },
    });
    expect(await sendMessages(slug(), { contributorIds })).toEqual({ queued: 2 });
    expect((await messages()).map((m) => m.contributorId).sort()).toEqual([a.id, b.id].sort());
    expect(await sendMessages(slug(), { contributorIds })).toHaveProperty("error");
    expect(await sendMessages(slug(), { contributorIds: [] })).toHaveProperty("error");
    await expect(sendMessages(slug(), { contributorIds: [{ not: "" }] as never })).rejects.toThrow("Invalid");
  });

  test("a chat is written for one guest and kept without a phone, using no SMS", async () => {
    await prisma.event.update({ where: { id: world.event.id }, data: { smsLimit: 0 } });
    const guest = await addGuest(world.juma.id, { phone: "+254712345678" });
    const { chat, sample } = await previewSms(slug(), { ...onWhatsApp, contributorId: guest.id });
    expect(chat).toEqual({ name: "Baraka", href: `https://wa.me/254712345678?text=${encodeURIComponent(sample!)}` });
    expect(await messages()).toEqual([]);

    // Two clicks are one invitation.
    const results = await Promise.all([1, 2].map(() => openedWhatsApp(slug(), { contributorId: guest.id })));
    expect(results).toEqual([{ opened: true }, { opened: true }]);
    const kept = await messages();
    expect(kept).toMatchObject([{ channel: "WHATSAPP", status: "SENT", step: 1, parts: 0, text: sample, sentById: world.juma.id }]);
    expect(JSON.stringify(kept)).not.toContain("254712345678");
    expect(await smsUsed(prisma, world.event.id)).toBe(0);
    expect((await smsNotes(world.event.id, [guest.id])).get(guest.id)?.note?.text).toBe("Opened in WhatsApp today");
    // Nothing is left for the SMS sender.
    expect(await sendNext(pretendProvider, NOON)).toBeNull();
    expect(await askDelivery(pretendProvider, NOON)).toBe(0);
  });

  test("the week and the three times count for SMS and WhatsApp together", async () => {
    const guest = await addGuest();
    await signInAs(world.neema);
    await openedWhatsApp(slug(), { contributorId: guest.id });
    expect(await previewSms(slug(), {})).toMatchObject({ people: 0, skipped: { "asked in the last 7 days": 1 } });
    expect(await queue(new Date(Date.now() + 8 * DAY))).toEqual({ queued: 1 });
    expect((await messages()).map((m) => [m.channel, m.step])).toEqual([["WHATSAPP", 1], ["SMS", 2]]);
  });

  test("several are those who are due, and each is checked again", async () => {
    const [a, b] = [await addGuest(world.juma.id), await addGuest(world.juma.id)];
    const no = await addGuest(world.juma.id, { noRemindersAt: new Date() });
    const noPhone = await addGuest(world.juma.id, { phone: null });
    const contributorIds = [a.id, b.id, no.id, noPhone.id];
    expect(await previewSms(slug(), { ...onWhatsApp, contributorIds })).toMatchObject({
      ids: [a.id, b.id],
      chat: null,
      skipped: { "without a phone number": 1, "not to be messaged": 1 },
    });
    await prisma.contributor.update({ where: { id: b.id }, data: { pledgeAmount: 1000 } });
    for (const { id } of [b, no, noPhone]) {
      expect((await previewSms(slug(), { ...onWhatsApp, contributorId: id })).chat).toBeNull();
      expect(await openedWhatsApp(slug(), { contributorId: id })).toHaveProperty("error");
    }
    expect(await messages()).toEqual([]);
  });

  test("WhatsApp takes sharing a link and seeing one's guests, and is for guests only", async () => {
    const guest = await addGuest(world.juma.id);
    const neemas = await addGuest();
    const other = await createEvent();
    const elsewhere = await prisma.contributor.create({
      data: { eventId: other.event.id, name: "B", phone: "+255712999999", collectorId: world.juma.id },
    });
    for (const { id } of [neemas, elsewhere]) {
      expect((await previewSms(slug(), { ...onWhatsApp, contributorId: id })).people).toBe(0);
      expect(await openedWhatsApp(slug(), { contributorId: id })).toHaveProperty("error");
    }
    await expect(openedWhatsApp(slug(), { contributorId: guest.id, templateKey: "general_announcement" })).rejects.toThrow("Not allowed");
    await expect(previewSms(slug(), { contributorId: guest.id })).rejects.toThrow("Not allowed");
    await expect(smsChoices(slug(), "contributors")).rejects.toThrow("Not allowed");
    expect(await smsChoices(slug(), "guests")).not.toEqual([]);

    // Saying no works for one's own guests, not for contributors.
    const pledged = await addGuest(world.juma.id, { pledgeAmount: 1000 });
    for (const { id } of [guest, neemas, pledged]) await setNoReminders(slug(), id, true);
    const off = await prisma.contributor.findMany({ where: { noRemindersAt: { not: null } }, select: { id: true } });
    expect(off).toEqual([{ id: guest.id }]);

    const secretary = await addMember(world.event, "Secretary");
    await signInAs(secretary);
    for (const call of [
      () => previewSms(slug(), { ...onWhatsApp, contributorId: guest.id }),
      () => openedWhatsApp(slug(), { contributorId: guest.id }),
      () => setNoReminders(slug(), guest.id, false),
      () => ensurePledgeLink(slug()),
    ]) {
      await expect(call()).rejects.toThrow("Not allowed");
    }
    expect(await messages()).toEqual([]);
  });

  test("a link is made once guests can open it, and an existing one stays", async () => {
    const guest = await addGuest(world.juma.id);
    const links = () => prisma.pledgeLink.findMany({ where: { userId: world.juma.id } });
    await ensurePledgeLink(slug());
    expect(await links()).toEqual([]);
    vi.stubEnv("APP_URL", "https://myknot.example/");
    await Promise.all([ensurePledgeLink(slug()), ensurePledgeLink(slug())]);
    await ensurePledgeLink(slug());
    const [link, ...more] = await links();
    expect(more).toEqual([]);
    const { chat } = await previewSms(slug(), { ...onWhatsApp, contributorId: guest.id });
    expect(decodeURIComponent(chat!.href)).toContain(`https://myknot.example/p/${link.code}`);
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
