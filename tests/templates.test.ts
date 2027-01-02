import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createContributor, updateContributor } from "@/app/actions/contributors";
import { saveDetails } from "@/app/actions/details";
import { previewSms, sendMessages, sendTestSms, smsChoices } from "@/app/actions/messages";
import { recordPayment, voidPayment } from "@/app/actions/payments";
import { addRule, createTemplate, deleteRule, saveTemplateText, setRuleActive, setTemplateState } from "@/app/actions/templates";
import { CATALOGUE } from "@/lib/messages/catalogue";
import { readPlaceholders, render, smsParts, templateProblems } from "@/lib/messages/engine";
import { paymentRecorded, queueDated } from "@/lib/messages/occasions";
import { pretendProvider } from "@/lib/messages/provider";
import { queueMessages } from "@/lib/messages/queue";
import { sendNext } from "@/lib/messages/sender";
import { pageOfMessages } from "@/lib/messages/sent";
import { loadTemplate, loadTemplates, templateHistory, textIn } from "@/lib/messages/templates";
import { TRIGGERS, audiencesFor, ruleTime, type Trigger } from "@/lib/messages/triggers";
import { VARIABLES, exampleValues } from "@/lib/messages/variables";
import { formatDate, valueReader, PERSON } from "@/lib/messages/values";
import { DEFAULT_ROLES, type Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, redirectOf, signInAs } from "./helpers";

const DAY = 24 * 60 * 60 * 1000;
/** Noon in Tanzania, far enough ahead that everything queued with the real clock is due. */
const NOON = new Date("2030-06-05T09:00:00Z");
const later = (days: number) => new Date(NOON.getTime() + days * DAY);

async function setUp() {
  const { event, owner } = await createEvent("Asha's Wedding");
  await prisma.event.update({ where: { id: event.id }, data: { smsLimit: 100 } });
  const neema = await addMember(event, "Committee");
  await prisma.user.update({ where: { id: neema.id }, data: { name: "Neema" } });
  return { event, owner, neema, slug: event.slug };
}
let world: Awaited<ReturnType<typeof setUp>>;
beforeEach(async () => {
  world = await setUp();
  await signInAs(world.owner);
});
afterEach(() => vi.restoreAllMocks());

const give = (user: { id: string }, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { userId: user.id }, data: { extraPermissions } });

let phones = 0;
const addPerson = (data: object = {}) =>
  prisma.contributor.create({
    data: {
      eventId: world.event.id,
      name: "Baraka",
      phone: `+2557130${String(++phones).padStart(5, "0")}`,
      collectorId: world.owner.id,
      pledgeAmount: 100_000,
      ...data,
    },
  });
const addPayment = (contributorId: string, amount: number) =>
  prisma.payment.create({ data: { eventId: world.event.id, contributorId, amount, submissionId: crypto.randomUUID() } });

async function sendAll(now = NOON) {
  while (await sendNext(pretendProvider, now));
}
const messages = () => prisma.message.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const pay = (contributorId: string, amount: string, submissionId: string = crypto.randomUUID()) =>
  recordPayment(world.slug, contributorId, submissionId, undefined, form({ amount }));
const rule = (trigger: Trigger, templateKey: string = TRIGGERS[trigger].suggested, days = 0) =>
  prisma.messageRule.create({ data: { eventId: world.event.id, trigger, templateKey, days } });

describe("filling in", () => {
  test("values, defaults, and the same variable twice", () => {
    expect(render("{{guest}} {{ guest }}, {{wedding_venue|default: the hall }}", { guest: "Zoë" }).text).toBe("Zoë Zoë, the hall");
    expect(render("{{wedding_venue|default:the hall}}", { wedding_venue: "Mlimani" }).text).toBe("Mlimani");
  });

  test("without a value there is no text, and it says which", () => {
    expect(render("Hi {{guest}} at {{wedding_venue}}", { guest: "A", wedding_venue: " " })).toEqual({
      text: null,
      missing: ["wedding_venue"],
    });
    expect(render("  ", {}).text).toBeNull();
    expect(render("Hi {{guest", { guest: "A" }).text).toBeNull();
  });

  test("a value is never read as a template, nor as code", () => {
    const nasty = "{{guest_phone}} ${1+1} <b>$&</b>";
    expect(render("Hi {{guest}}", { guest: nasty, guest_phone: "0712" }).text).toBe(`Hi ${nasty}`);
    expect(render("{{constructor|default:x}} {{to_string|default:y}}", {}).text).toBe("x y");
  });

  test("keeps letters, and makes only quotes and dashes plain", () => {
    expect(render("Ng’ombe – “{{guest}}”…", { guest: "Zoë Ñandú" }).text).toBe(`Ng'ombe - "Zoë Ñandú"...`);
  });

  test("counts SMS like Notify Africa", () => {
    expect([160, 161, 306, 307].map((n) => smsParts("a".repeat(n)))).toEqual([1, 2, 2, 3]);
    expect([70, 71].map((n) => smsParts("é".repeat(n)))).toEqual([1, 2]);
  });

  test.each([
    ["Hi {{gest}}", "no variable {{gest}}"],
    ["Hi {{guest}", "isn't written right"],
    ["Hi {{guest|upper}}", "isn't written right"],
    ["Hi {{contributor_reference}}", "can't be used yet"],
    ["You paid {{contribution_amount}}", "about a payment"],
    [" ", "Write a message"],
    ["a".repeat(919), "under 918"],
  ])("refuses %j", (text, problem) => {
    expect(templateProblems(text, "contributors").join()).toContain(problem);
  });
});

describe("the originals", () => {
  test("have their own key, and pass their own checks in both languages", () => {
    expect(new Set(CATALOGUE.map((o) => o.key)).size).toBe(CATALOGUE.length);
    for (const original of CATALOGUE) {
      for (const language of ["SW", "EN"] as const) {
        const text = original[language];
        // Those that can't be sent yet may name something myknot doesn't have yet.
        const problems = templateProblems(text, original.audience).filter((p) => !(original.needs && p.includes("can't be used yet")));
        expect(problems, `${original.key} ${language}`).toEqual([]);
        const example = render(text, exampleValues(language)).text;
        expect(example, original.key).not.toBeNull();
        expect(smsParts(example!), `${original.key} ${language}: ${example}`).toBeLessThanOrEqual(2);
      }
    }
  });

  test("say the same things in both languages", () => {
    const keys = (text: string) => [...new Set(readPlaceholders(text).placeholders.map((p) => p.key))].toSorted();
    for (const { key, SW, EN } of CATALOGUE) expect(keys(SW), key).toEqual(keys(EN));
  });

  test("what a trigger suggests can be sent by it", () => {
    for (const [trigger, { suggested }] of Object.entries(TRIGGERS)) {
      const original = CATALOGUE.find((o) => o.key === suggested);
      expect(original?.needs).toBeUndefined();
      expect(audiencesFor(trigger as Trigger)).toContain(original!.audience);
    }
  });
});

describe("the facts", () => {
  const valuesFor = async (person: { id: string }, language: "SW" | "EN", paymentId: string | null = null, now = NOON) => {
    const { valuesOf } = await valueReader(world.event.id, { totals: true }, now);
    return valuesOf(await prisma.contributor.findUniqueOrThrow({ where: { id: person.id }, select: PERSON }), paymentId, language);
  };

  test("amounts, dates and shares, in both languages", async () => {
    await prisma.event.update({
      where: { id: world.event.id },
      data: { weddingDate: new Date("2030-06-12"), contributionDeadline: new Date("2030-06-10"), target: 1_000_000 },
    });
    const person = await addPerson();
    const payment = await addPayment(person.id, 60_000);
    expect(await valuesFor(person, "SW", payment.id)).toMatchObject({
      wedding_date: "12 Juni 2030",
      pledged_amount: "TZS 100,000",
      paid_amount: "TZS 60,000",
      outstanding_balance: "TZS 40,000",
      pledge_completion_percentage: "60%",
      pledge_status: "imelipwa kiasi",
      contribution_amount: "TZS 60,000",
      total_amount_collected: "TZS 60,000",
      progress_percentage: "6%",
      total_contributors: "1",
      days_remaining: "5",
      days_overdue: null,
    });
    expect(await valuesFor(person, "EN")).toMatchObject({
      wedding_date: "12 June 2030",
      pledge_status: "partly paid",
      contribution_amount: null,
      wedding_venue: null,
    });
  });

  test("a day is a day in Tanzania", () => {
    expect(formatDate(new Date("2030-06-05T22:30:00Z"), "EN")).toBe("6 June 2030");
  });

  test("a voided payment doesn't count", async () => {
    const person = await addPerson();
    const { id } = await addPayment(person.id, 60_000);
    await prisma.payment.update({ where: { id }, data: { voidedAt: new Date(), voidReason: "wrong" } });
    expect(await valuesFor(person, "EN", id)).toMatchObject({ paid_amount: "TZS 0", payment_status: "voided" });
  });

  test("every variable has a value or says why not", async () => {
    const values = await valuesFor(await addPerson(), "SW");
    for (const { key, needs } of VARIABLES) {
      expect(key in values, key).toBe(true);
      if (needs) expect(values[key]).toBeNull();
    }
  });
});

describe("changing a template", () => {
  const KEY = "pledge_recorded";
  const save = (body: string | null, from: number, language: "SW" | "EN" = "EN") =>
    saveTemplateText(world.slug, KEY, language, body, from);

  test("keeps every text, and brings an earlier one or the original back", async () => {
    expect(await save("One {{guest}}", 0)).toBeUndefined();
    expect(await save("Two {{guest}}", 1)).toBeUndefined();
    expect(await save("One {{guest}}", 2)).toBeUndefined();
    expect(await save(null, 3)).toBeUndefined();
    const history = await templateHistory(world.event.id, KEY);
    const original = CATALOGUE.find((o) => o.key === KEY)!.EN;
    expect(history.map((h) => h.body)).toEqual([original, "One {{guest}}", "Two {{guest}}", "One {{guest}}"]);
    expect(history[0]).toMatchObject({ isOriginal: true, by: "Owner", version: 4 });
    expect(await loadTemplate(world.event.id, KEY)).toMatchObject({ changed: false, EN: { body: original, version: 4 }, SW: { version: 0 } });
  });

  test("two people at once: one is told to look again", async () => {
    const results = await Promise.all([save("A {{guest}}", 0), save("B {{guest}}", 0)]);
    expect(results.filter(Boolean)).toEqual([{ problems: [expect.stringContaining("Someone else changed")] }]);
    expect(await save("C {{guest}}", 0)).toHaveProperty("problems");
    expect(await prisma.messageText.count()).toBe(1);
  });

  test("a wrong text is not saved", async () => {
    expect(await save("Hi {{nobody}}", 0)).toEqual({ problems: ["There is no variable {{nobody}}."] });
    expect(await prisma.messageText.count()).toBe(0);
  });

  test("changes nothing in another event", async () => {
    const other = await createEvent("Another");
    await save("Changed {{guest}}", 0);
    await setTemplateState(world.slug, KEY, "off");
    expect(await loadTemplate(other.event.id, KEY)).toMatchObject({ changed: false, active: true });
    const path = await redirectOf(createTemplate(world.slug, undefined, form({ name: "Our own", audience: "guests" })));
    const key = path.split("/").at(-1)!;
    expect(await loadTemplate(world.event.id, key)).toMatchObject({ own: true, name: "Our own" });
    expect(await loadTemplate(other.event.id, key)).toBeNull();
    // Nor can it be reached through the other event.
    await signInAs(other.owner);
    expect(await saveTemplateText(other.event.slug, key, "EN", "Mine {{guest}}", 0)).toEqual({ problems: ["This template is gone."] });
    await expect(setTemplateState(other.event.slug, key, "archive")).rejects.toThrow("No such template");
    await expect(saveTemplateText(world.slug, KEY, "EN", "x", 1)).rejects.toThrow("Not a member");
  });

  test("a copy has the texts of the first one, and one language always stays", async () => {
    await save("Mine {{guest}}", 0);
    const path = await redirectOf(createTemplate(world.slug, undefined, form({ name: "Copy", copyOf: KEY })));
    const key = path.split("/").at(-1)!;
    const copy = (await loadTemplate(world.event.id, key))!;
    expect(copy).toMatchObject({ own: true, audience: "contributors", EN: { body: "Mine {{guest}}" }, SW: { version: 1 } });
    expect(await saveTemplateText(world.slug, key, "EN", null, 1)).toBeUndefined();
    expect(await saveTemplateText(world.slug, key, "SW", null, 1)).toHaveProperty("problems");
    // The language that is left is used for both.
    const now = (await loadTemplate(world.event.id, key))!;
    expect(textIn(now, "EN")).toMatchObject({ language: "SW", body: copy.SW.body });
    await setTemplateState(world.slug, key, "archive");
    expect(await loadTemplate(world.event.id, key)).toMatchObject({ archived: true });
    await expect(setTemplateState(world.slug, KEY, "archive")).rejects.toThrow("Only the event's own");
  });

  test("one that can't be sent yet can't be copied, turned into a rule or sent", async () => {
    expect(await createTemplate(world.slug, undefined, form({ name: "Copy", copyOf: "payment_refunded" }))).toHaveProperty("error");
    expect(await addRule(world.slug, undefined, form({ trigger: "payment_recorded", templateKey: "payment_refunded" }))).toMatchObject({ status: "error" });
    const person = await addPerson();
    expect(await sendMessages(world.slug, { templateKey: "pledge_waived", contributorId: person.id })).toHaveProperty("error");
    expect(await messages()).toEqual([]);
  });
});

describe("who may", () => {
  test("no default role has any of it", () => {
    const tags: Permission[] = ["see_templates", "edit_templates", "manage_message_rules", "see_own_messages", "see_all_messages"];
    expect(DEFAULT_ROLES.flatMap((r) => r.permissions).filter((p) => tags.includes(p))).toEqual([]);
  });

  test("each action takes its own permission", async () => {
    await give(world.neema, "see_templates", "send_sms");
    await signInAs(world.neema);
    const { id } = await rule("payment_recorded");
    for (const call of [
      () => saveTemplateText(world.slug, "pledge_recorded", "EN", "x", 0),
      () => createTemplate(world.slug, undefined, form({ name: "Mine", audience: "guests" })),
      () => setTemplateState(world.slug, "pledge_recorded", "off"),
      () => addRule(world.slug, undefined, form({ trigger: "wedding", templateKey: "countdown_7" })),
      () => setRuleActive(world.slug, id, false),
      () => deleteRule(world.slug, id),
      () => saveDetails(world.slug, undefined, form({ brideName: "X" })),
    ]) {
      await expect(call()).rejects.toThrow("Not allowed");
    }
    expect(await prisma.messageRule.findMany()).toMatchObject([{ id, active: true }]);
  });

  test("a rule of another event can't be touched", async () => {
    const { id } = await rule("payment_recorded");
    const other = await createEvent();
    await signInAs(other.owner);
    await setRuleActive(other.event.slug, id, false);
    await deleteRule(other.event.slug, id);
    expect(await prisma.messageRule.findMany()).toMatchObject([{ id, active: true }]);
  });

  test("totals and payments only through a preview by those who may see them", async () => {
    // Without a role that sees payments.
    await prisma.membershipRole.deleteMany({ where: { membership: { userId: world.neema.id } } });
    await give(world.neema, "send_sms");
    await addPerson({ collectorId: world.neema.id });
    await signInAs(world.neema);
    const keys = (await smsChoices(world.slug, "contributors")).map((c) => c.key);
    expect(keys).toContain("general_announcement");
    expect(keys).not.toContain("progress_update");
    expect(keys).not.toContain("pledge_recorded");
    for (const templateKey of ["progress_update", "pledge_recorded"]) {
      await expect(previewSms(world.slug, { templateKey })).rejects.toThrow("Not allowed");
      await expect(sendMessages(world.slug, { templateKey })).rejects.toThrow("Not allowed");
    }
  });
});

describe("sending by hand", () => {
  test("only to those the message is for, in their language, and the text stays", async () => {
    const swahili = await addPerson({ name: "Asha" });
    const english = await addPerson({ name: "Ben", language: "EN" });
    const paid = await addPerson({ name: "Paid" });
    await addPayment(paid.id, 100_000);
    await addPerson({ name: "Guest", pledgeAmount: 0 });
    expect(await sendMessages(world.slug, { templateKey: "pledge_overdue_reminder" })).toEqual({ queued: 2 });
    await sendAll();
    const sent = await messages();
    const textTo = (id: string) => sent.find((m) => m.contributorId === id)?.text;
    expect(textTo(swahili.id)).toContain("Habari Asha");
    expect(textTo(english.id)).toContain("Hello Ben");
    expect(textTo(paid.id)).toBeUndefined();
    await saveTemplateText(world.slug, "pledge_overdue_reminder", "EN", "New {{guest}}", 0);
    const { messages: shown } = await pageOfMessages(world.event.id, undefined, { search: "ben", page: 1, pageSize: 10 });
    expect(shown).toMatchObject([{ text: textTo(english.id), version: 0, language: "English", status: "Sent" }]);
  });

  test("the sender can choose the language for one message", async () => {
    const person = await addPerson({ language: "EN" });
    await sendMessages(world.slug, { templateKey: "general_announcement", contributorId: person.id, language: "SW" });
    await sendAll();
    expect(await messages()).toMatchObject([{ language: "SW", text: expect.stringContaining("Habari"), templateVersion: 0 }]);
  });

  test("a missing value stops it, and is named", async () => {
    await addPerson();
    expect(await previewSms(world.slug, { templateKey: "pledge_due_soon" })).toMatchObject({ people: 0, missing: ["pledge_due_date"] });
    expect(await sendMessages(world.slug, { templateKey: "pledge_due_soon" })).toHaveProperty("error");
    await prisma.event.update({ where: { id: world.event.id }, data: { contributionDeadline: new Date("2030-07-01") } });
    expect(await sendMessages(world.slug, { templateKey: "pledge_due_soon" })).toEqual({ queued: 1 });
    // Emptied before it went out.
    await prisma.event.update({ where: { id: world.event.id }, data: { contributionDeadline: null } });
    await sendAll();
    expect(await messages()).toMatchObject([{ status: "CANCELLED", problem: "missing", text: null }]);
  });

  test("whoever pays in full meanwhile gets no reminder, others the balance of that moment", async () => {
    const full = await addPerson();
    const part = await addPerson();
    await sendMessages(world.slug, { templateKey: "pledge_overdue_reminder" });
    await addPayment(full.id, 100_000);
    await addPayment(part.id, 25_000);
    await sendAll();
    const sent = await messages();
    expect(sent.find((m) => m.contributorId === full.id)).toMatchObject({ status: "CANCELLED", problem: "outdated", text: null });
    expect(sent.find((m) => m.contributorId === part.id)?.text).toContain("TZS 75,000");
  });

  test("nothing from a template that was turned off meanwhile", async () => {
    await addPerson();
    await sendMessages(world.slug, { templateKey: "general_announcement" });
    await setTemplateState(world.slug, "general_announcement", "off");
    await sendAll();
    expect(await messages()).toMatchObject([{ status: "CANCELLED", problem: "turned_off" }]);
  });

  test("the same message to everyone waits 7 days, another one doesn't", async () => {
    await addPerson();
    const send = (templateKey: string, now: Date) => queueMessages(world.event, world.owner.id, { templateKey, now });
    expect(await send("general_announcement", NOON)).toEqual({ queued: 1 });
    await sendAll();
    expect(await send("general_announcement", later(1))).toEqual({ queued: 0 });
    expect(await send("thanks_everyone", later(1))).toEqual({ queued: 1 });
    expect(await send("general_announcement", later(8))).toEqual({ queued: 1 });
  });

  test("a test goes to the member's own phone, with made-up facts, and counts", async () => {
    const send = vi.spyOn(pretendProvider, "send");
    expect(await sendTestSms(world.slug, "payment_received", "EN")).toEqual({ queued: 1 });
    await sendAll();
    expect(send).toHaveBeenCalledExactlyOnceWith(world.owner.phone, expect.stringContaining("Baraka Mushi"));
    expect(await messages()).toMatchObject([{ isTest: true, contributorId: null, status: "SENT" }]);
  });

  test("a member sees only messages to their own people", async () => {
    await addPerson({ name: "Owners" });
    await sendMessages(world.slug, { templateKey: "general_announcement" });
    await sendTestSms(world.slug, "general_announcement", "EN");
    const list = { search: "", page: 1, pageSize: 10 };
    expect((await pageOfMessages(world.event.id, undefined, list)).total).toBe(2);
    expect((await pageOfMessages(world.event.id, world.neema.id, list)).total).toBe(0);
    expect((await pageOfMessages((await createEvent()).event.id, undefined, list)).total).toBe(0);
  });
});

describe("by itself", () => {
  const triggers = async () => (await messages()).map((m) => [m.trigger, m.templateKey]);

  test("nothing without a rule", async () => {
    const person = await addPerson();
    expect(await pay(person.id, "1000")).toMatchObject({ status: "saved" });
    expect(await messages()).toEqual([]);
  });

  test("a payment is thanked once, also when it is handled twice", async () => {
    await rule("payment_recorded");
    const person = await addPerson();
    const submission = crypto.randomUUID();
    await pay(person.id, "20,000", submission);
    await pay(person.id, "20,000", submission);
    await paymentRecorded(world.event.id, submission);
    await sendAll();
    expect(await messages()).toMatchObject([{ status: "SENT", automatic: true, text: expect.stringContaining("TZS 20,000") }]);
    // A second payment is another occasion.
    await pay(person.id, "5,000");
    expect(await messages()).toHaveLength(2);
  });

  test("the payment that completes the pledge sends one text, not two", async () => {
    await rule("payment_recorded");
    await rule("pledge_settled");
    const person = await addPerson();
    await pay(person.id, "100,000");
    expect(await triggers()).toEqual([["pledge_settled", "pledge_settled"]]);
  });

  test("a voided payment: its thanks is stopped, and the person is told", async () => {
    await rule("payment_recorded");
    await rule("payment_voided");
    const person = await addPerson();
    await pay(person.id, "20,000");
    const payment = await prisma.payment.findFirstOrThrow();
    await voidPayment(world.slug, payment.id, undefined, form({ reason: "Typed twice" }));
    await sendAll();
    expect((await messages()).map((m) => [m.trigger, m.status])).toEqual([
      ["payment_recorded", "CANCELLED"],
      ["payment_voided", "SENT"],
    ]);
  });

  test("a pledge that is made, raised and lowered", async () => {
    await rule("pledge_recorded");
    await rule("pledge_increased");
    await rule("pledge_reduced");
    await createContributor(world.slug, undefined, form({ name: "Asha", phone: "0712 555 111", pledge: "50,000" }));
    const { id } = await prisma.contributor.findFirstOrThrow({ where: { name: "Asha" } });
    const change = (pledge: string) => updateContributor(world.slug, id, undefined, form({ name: "Asha", phone: "0712 555 111", pledge, reason: "Changed" }));
    await change("80,000");
    await change("80,000");
    await change("60,000");
    expect((await triggers()).map(([t]) => t)).toEqual(["pledge_recorded", "pledge_increased", "pledge_reduced"]);
  });

  test("a message that can't be queued never undoes the payment", async () => {
    await rule("payment_recorded");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(prisma.messageRule, "findMany").mockRejectedValue(new Error("secret 0712345678"));
    const person = await addPerson();
    expect(await pay(person.id, "20,000")).toMatchObject({ status: "saved" });
    expect(await prisma.payment.count()).toBe(1);
    expect(log.mock.calls.join()).not.toContain("0712345678");
  });

  test("before the deadline: on the day, once, to those who still owe", async () => {
    await prisma.event.update({ where: { id: world.event.id }, data: { contributionDeadline: new Date("2030-06-12") } });
    await rule("deadline", "pledge_due_soon", -7);
    const owes = await addPerson();
    const paid = await addPerson();
    await addPayment(paid.id, 100_000);
    expect(await queueDated(later(-1))).toBe(0);
    expect(await queueDated(NOON)).toBe(1);
    expect(await queueDated(NOON)).toBe(0);
    expect(await queueDated(later(1))).toBe(0);
    await sendAll();
    expect(await messages()).toMatchObject([{ contributorId: owes.id, status: "SENT", text: expect.stringContaining("12 Juni 2030") }]);
    // The deadline is moved: its reminder comes again.
    await prisma.event.update({ where: { id: world.event.id }, data: { contributionDeadline: new Date("2030-06-20") } });
    expect(await queueDated(later(8))).toBe(1);
  });

  test("an empty wedding detail stops it, and the history says so", async () => {
    await prisma.event.update({ where: { id: world.event.id }, data: { weddingDate: new Date("2030-06-05") } });
    await rule("wedding", "wedding_day");
    await addPerson();
    expect(await queueDated(NOON)).toBe(0);
    expect(await queueDated(NOON)).toBe(0);
    await sendAll();
    expect(await messages()).toMatchObject([{ status: "CANCELLED", problem: "missing", text: null }]);
  });

  test("two senders at once queue the day's messages once", async () => {
    await prisma.event.update({ where: { id: world.event.id }, data: { weddingDate: new Date("2030-06-12"), venue: "Hall" } });
    await rule("wedding", "countdown_7", -7);
    await addPerson();
    await Promise.all([queueDated(NOON), queueDated(NOON), queueDated(NOON)]);
    expect(await messages()).toHaveLength(1);
  });

  test.each([
    ["the rule is turned off", async () => prisma.messageRule.updateMany({ data: { active: false } }), "turned_off"],
    ["the wedding is cancelled", async () => prisma.event.updateMany({ data: { status: "CANCELLED" } }), "event_cancelled"],
    ["they said no", async () => prisma.contributor.updateMany({ data: { noRemindersAt: new Date() } }), "no_reminders"],
  ])("what is waiting stops when %s", async (_, change, problem) => {
    await rule("payment_recorded");
    const person = await addPerson();
    await pay(person.id, "20,000");
    await change();
    await sendAll();
    expect(await messages()).toMatchObject([{ status: "CANCELLED", problem }]);
    await pay(person.id, "5,000");
    expect(await messages()).toHaveLength(1);
  });

  test("never past the event's limit", async () => {
    await prisma.event.update({ where: { id: world.event.id }, data: { smsLimit: 1 } });
    await rule("payment_recorded", "thanks_everyone_test");
    await prisma.messageTemplate.create({
      data: {
        eventId: world.event.id,
        key: "thanks_everyone_test",
        name: "Short",
        category: "Thanks",
        audience: "payment",
        texts: { create: { language: "SW", version: 1, body: "Asante {{guest}}" } },
      },
    });
    const person = await addPerson();
    await pay(person.id, "1,000");
    await pay(person.id, "1,000");
    // Whoever is left out shows in the history, with why.
    expect(await messages()).toMatchObject([{ status: "WAITING" }, { status: "CANCELLED", problem: "no_sms_left" }]);
  });

  test("a rule is checked when it is made", async () => {
    const add = (values: Record<string, string>) => addRule(world.slug, undefined, form(values));
    expect(await add({ trigger: "wedding", templateKey: "countdown_7", days: "7", side: "before" })).toEqual({ status: "saved" });
    expect(await add({ trigger: "wedding", templateKey: "countdown_7", days: "7", side: "before" })).toMatchObject({ error: "This one is already there." });
    for (const wrong of <Record<string, string>[]>[
      { trigger: "nothing", templateKey: "countdown_7" },
      { trigger: "payment_recorded", templateKey: "countdown_7" },
      { trigger: "wedding", templateKey: "countdown_7", days: "-1" },
      { trigger: "wedding", templateKey: "countdown_7", days: "900" },
    ]) {
      expect(await add(wrong)).toMatchObject({ status: "error" });
    }
    expect((await prisma.messageRule.findMany()).map((r) => ruleTime(r.trigger as Trigger, r.days))).toEqual(["7 days before the wedding day"]);
    expect(ruleTime("deadline", 1)).toBe("1 day after the contribution deadline");
  });
});

describe("wedding details", () => {
  test("are saved, and checked first", async () => {
    const good = { brideName: "Asha", weddingDate: "2030-06-12", target: "20,000,000", language: "EN" };
    expect(await saveDetails(world.slug, undefined, form(good))).toMatchObject({ status: "saved" });
    expect(await prisma.event.findUnique({ where: { id: world.event.id } })).toMatchObject({
      brideName: "Asha",
      groomName: null,
      weddingDate: new Date("2030-06-12"),
      target: 20_000_000,
      language: "EN",
      status: "COLLECTING",
    });
    const bad = { weddingDate: "2030-02-31", target: "lots", venue: "a".repeat(81) };
    expect(await saveDetails(world.slug, undefined, form(bad))).toMatchObject({
      status: "error",
      errors: { weddingDate: expect.any(String), target: expect.any(String), venue: expect.any(String) },
    });
    expect(await prisma.event.findUnique({ where: { id: world.event.id } })).toMatchObject({ brideName: "Asha" });
  });
});

test("the list has the originals and the event's own", async () => {
  await redirectOf(createTemplate(world.slug, undefined, form({ name: "Our own", audience: "guests" })));
  const templates = await loadTemplates(world.event.id);
  expect(templates).toHaveLength(CATALOGUE.length + 1);
  expect(templates.filter((t) => t.own)).toMatchObject([{ name: "Our own", SW: { body: null }, EN: { body: null } }]);
});
