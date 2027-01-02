import { beforeEach, describe, expect, test } from "vitest";
import { importContributors, previewImport } from "@/app/actions/contributor-import";
import { createGuest, updateContributor } from "@/app/actions/contributors";
import { previewSms, sendMessages, smsChoices } from "@/app/actions/messages";
import { saveTemplateEmail, saveTemplateText } from "@/app/actions/templates";
import { normalizeEmail } from "@/lib/email";
import { onlyToAddresses, pretendMailer, readSmtpError, type Email, type Mailer } from "@/lib/messages/mailer";
import { paymentRecorded } from "@/lib/messages/occasions";
import { pretendProvider, type SendResult } from "@/lib/messages/provider";
import { askDelivery, sendNext, sendNextEmail } from "@/lib/messages/sender";
import { emailSender } from "@/lib/messages/settings";
import { smsNotes } from "@/lib/messages/status";
import { loadTemplate, textIn } from "@/lib/messages/templates";
import { DEFAULT_ROLES, type Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs } from "./helpers";

/** Noon in Tanzania, far enough ahead that everything queued with the real clock is due. */
const NOON = new Date("2030-06-05T09:00:00Z");
const INVITATION = "contribution_invitation";

const give = (user: { id: string }, ...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { userId: user.id }, data: { extraPermissions } });

async function setUp() {
  const { event, owner } = await createEvent("Asha's Wedding");
  await prisma.event.update({ where: { id: event.id }, data: { emailLimit: 5 } });
  const neema = await addMember(event, "Committee");
  const juma = await addMember(event, "Committee");
  await give(neema, "send_email");
  return { event, owner, neema, juma };
}
let world: Awaited<ReturnType<typeof setUp>>;
beforeEach(async () => void (world = await setUp()));

const addGuest = (data: object = {}) =>
  prisma.contributor.create({
    data: { eventId: world.event.id, name: "Baraka", email: "baraka@example.com", collectorId: world.neema.id, language: "EN", ...data },
  });
const messages = () => prisma.message.findMany({ orderBy: { createdAt: "asc" } });

function recorder(answer?: SendResult) {
  const sent: Email[] = [];
  const mailer: Mailer = {
    name: "test",
    send: async (email) => {
      sent.push(email);
      return answer ?? pretendMailer.send(email);
    },
  };
  return { sent, mailer };
}

describe("an address", () => {
  test.each([
    [" Baraka@Example.COM ", "baraka@example.com"],
    ["a.b+c@mail.co.tz", "a.b+c@mail.co.tz"],
    ["baraka", null],
    ["a@b", null],
    ["a@b.com, c@d.com", null],
    ["a@b.com\nBcc: c@d.com", null],
    ["Baraka <a@b.com>", null],
  ])("%j is %j", (typed, expected) => expect(normalizeEmail(typed)).toBe(expected));

  test("is kept with a person, and only changed by a form that has it", async () => {
    await signInAs(world.neema);
    const form = (values: object) => {
      const data = new FormData();
      for (const [key, value] of Object.entries(values)) data.set(key, value);
      return data;
    };
    const wrong = await createGuest(world.event.slug, undefined, form({ name: "Asha", phone: "0712000001", email: "asha" }));
    expect(wrong).toMatchObject({ status: "error", fieldErrors: { email: expect.any(String) }, values: { email: "asha" } });
    await createGuest(world.event.slug, undefined, form({ name: "Asha", phone: "0712000001", email: "Asha@Example.com" }));
    const asha = await prisma.contributor.findFirstOrThrow({ where: { name: "Asha" } });
    expect(asha.email).toBe("asha@example.com");

    await signInAs(world.owner);
    await prisma.contributor.update({ where: { id: asha.id }, data: { collectorId: world.owner.id } });
    const save = (values: object) => updateContributor(world.event.slug, asha.id, undefined, form({ name: "Asha", phone: "0712000001", ...values }));
    await save({ pledge: "5000" });
    expect(await prisma.contributor.findFirst({ where: { id: asha.id } })).toMatchObject({ email: "asha@example.com", pledgeAmount: 5000 });
    await save({ pledge: "5000", email: "" });
    expect(await prisma.contributor.findFirst({ where: { id: asha.id } })).toMatchObject({ email: null });
    // The history outlives the person, so it never holds the address.
    const kept = JSON.stringify(await prisma.activity.findMany({ where: { contributorId: asha.id } }));
    expect(kept).toContain("Email address");
    expect(kept).not.toContain("example.com");
  });
});

describe("an imported list", () => {
  beforeEach(async () => {
    await give(world.neema, "import_people", "edit_own_guests");
    await signInAs(world.neema);
  });

  test("brings addresses, and one that is wrong is said", async () => {
    const list = "Name\tPhone\tE-mail\nAsha\t0712000001\tASHA@example.com\nJuma\t0712000002\tnope";
    expect(await previewImport(world.event.slug, list)).toMatchObject({ rows: [{ result: "add" }, { result: "fix" }] });
    expect(await importContributors(world.event.slug, list)).toMatchObject({ added: 1, left: 1 });
    expect(await prisma.contributor.findFirst({ where: { name: "Asha" } })).toMatchObject({ email: "asha@example.com" });
  });

  test("a shared address is a sign of a duplicate, not a proof", async () => {
    const baraka = await addGuest({ phone: null });
    const list = "Name\tPhone\tEmail\nB. Mushi\t0712000003\tbaraka@example.com";
    const preview = await previewImport(world.event.slug, list);
    expect(preview).toMatchObject({
      rows: [{ result: "add", reason: "Someone with this email address is already on the list.", options: ["skip", "update", "add"] }],
    });
    expect(await importContributors(world.event.slug, list, { rows: { 2: "update" } })).toMatchObject({ updated: 1 });
    expect(await prisma.contributor.findUnique({ where: { id: baraka.id } })).toMatchObject({ name: "B. Mushi", phone: "+255712000003" });
  });

  test("fills in an address, and never replaces one", async () => {
    const one = await addGuest({ phone: "+255712000004", email: null });
    const two = await addGuest({ phone: "+255712000005", email: "old@example.com" });
    const list = "Name\tPhone\tEmail\nBaraka\t0712000004\tnew@example.com\nBaraka\t0712000005\tnew@example.com";
    await importContributors(world.event.slug, list, { rows: { 2: "update", 3: "update" } });
    expect(await prisma.contributor.findUnique({ where: { id: one.id } })).toMatchObject({ email: "new@example.com" });
    expect(await prisma.contributor.findUnique({ where: { id: two.id } })).toMatchObject({ email: "old@example.com" });
  });
});

describe("sending", () => {
  test("to one's own people with an address, in their language, using no SMS", async () => {
    const guest = await addGuest();
    await addGuest({ email: null, phone: "+255712000001" });
    await addGuest({ collectorId: world.juma.id });
    await signInAs(world.neema);
    expect(await previewSms(world.event.slug, { channel: "EMAIL" })).toMatchObject({
      people: 1,
      subject: "Asha's Wedding",
      uses: 1,
      left: 5,
      skipped: { "without an email address": 1 },
    });
    expect(await sendMessages(world.event.slug, { channel: "EMAIL" })).toEqual({ queued: 1 });

    // Each sender takes only its own.
    expect(await sendNext(pretendProvider, NOON)).toBeNull();
    const { sent, mailer } = recorder();
    expect(await sendNextEmail(mailer, NOON)).toEqual({ status: "SENT" });
    expect(await sendNextEmail(mailer, NOON)).toBeNull();
    expect(sent).toEqual([{ to: "baraka@example.com", from: "Asha's Wedding", subject: "Asha's Wedding", text: expect.stringContaining("Baraka") }]);
    expect(await messages()).toMatchObject([{ channel: "EMAIL", status: "SENT", parts: 0, nextAt: null, step: 1, subject: "Asha's Wedding" }]);
    // There is nobody to ask whether it arrived.
    expect(await askDelivery(pretendProvider, new Date("2030-07-01T09:00:00Z"))).toBe(0);
    expect((await smsNotes(world.event.id, [guest.id])).get(guest.id)?.note?.text).toContain("Email sent");
  });

  test("takes its own permission, in no default role, and one's own people", async () => {
    expect(DEFAULT_ROLES.filter((r) => r.permissions.includes("send_email"))).toEqual([]);
    const guest = await addGuest();
    await signInAs(world.neema);
    await expect(sendMessages(world.event.slug, {})).rejects.toThrow("Not allowed");
    await expect(smsChoices(world.event.slug, "contributors")).resolves.toBeDefined();
    await signInAs(world.owner);
    expect(await sendMessages(world.event.slug, { channel: "EMAIL", contributorId: guest.id })).toMatchObject({ error: expect.any(String) });
    await give(world.juma, "send_sms");
    await signInAs(world.juma);
    await expect(sendMessages(world.event.slug, { channel: "EMAIL" })).rejects.toThrow("Not allowed");
    await expect(previewSms(world.event.slug, { channel: "EMAIL" })).rejects.toThrow("Not allowed");
    expect(await messages()).toEqual([]);
  });

  test("never past the event's limit", async () => {
    await prisma.event.update({ where: { id: world.event.id }, data: { emailLimit: 1 } });
    await addGuest();
    await addGuest();
    await signInAs(world.neema);
    expect(await sendMessages(world.event.slug, { channel: "EMAIL" })).toEqual({ error: "This needs 2 emails, and the event has 1 left." });
    expect(await messages()).toEqual([]);
  });

  test("nothing once the permission, the address or the allowance is gone", async () => {
    await signInAs(world.neema);
    const guests = await Promise.all([1, 2, 3].map(() => addGuest()));
    await sendMessages(world.event.slug, { channel: "EMAIL" });
    const { sent, mailer } = recorder();
    const next = () => sendNextEmail(mailer, NOON);
    await prisma.contributor.updateMany({ where: { id: { in: guests.map((g) => g.id) } }, data: { email: null } });
    await next();
    await give(world.neema, "send_sms");
    await next();
    await prisma.event.update({ where: { id: world.event.id }, data: { emailLimit: 0 } });
    await next();
    expect(sent).toEqual([]);
    expect((await messages()).map((m) => m.problem).sort()).toEqual(["address", "not_allowed", "not_allowed"]);
  });

  test("one that may have gone out is never sent again", async () => {
    await addGuest();
    await signInAs(world.neema);
    await sendMessages(world.event.slug, { channel: "EMAIL" });
    const { sent, mailer } = recorder({ result: "unsure" });
    await sendNextEmail(mailer, NOON);
    await sendNextEmail(mailer, NOON);
    expect(sent).toHaveLength(1);
    expect(await messages()).toMatchObject([{ status: "UNSURE" }]);
  });
});

describe("the text", () => {
  beforeEach(async () => {
    await give(world.neema, "edit_templates", "send_email");
    await signInAs(world.neema);
  });
  const save = (email: { subject: string; body: string } | null, from: number) =>
    saveTemplateEmail(world.event.slug, INVITATION, "EN", email, from);

  test("is the SMS text until it gets its own, and can go back", async () => {
    await saveTemplateText(world.event.slug, INVITATION, "EN", "Hi {{guest}}", 0);
    const read = async () => textIn((await loadTemplate(world.event.id, INVITATION))!, "EN", "EMAIL");
    expect(await read()).toMatchObject({ subject: "{{wedding_name}}", body: "Hi {{guest}}", version: 0 });

    expect(await save({ subject: "For {{guest}}", body: "A longer letter to {{guest_email}}" }, 0)).toBeUndefined();
    expect(await read()).toMatchObject({ subject: "For {{guest}}", version: 1 });
    // The SMS stays as it is.
    expect(textIn((await loadTemplate(world.event.id, INVITATION))!, "EN")).toMatchObject({ body: "Hi {{guest}}" });
    await addGuest({ name: "Baraka\nMushi" });
    expect(await previewSms(world.event.slug, { channel: "EMAIL" })).toMatchObject({
      subject: "For Baraka Mushi",
      sample: "A longer letter to baraka@example.com",
    });

    expect(await save({ subject: "Late", body: "Late" }, 0)).toMatchObject({ problems: [expect.stringContaining("Someone else")] });
    expect(await save(null, 1)).toBeUndefined();
    expect(await read()).toMatchObject({ body: "Hi {{guest}}", version: 0 });
  });

  test("is checked", async () => {
    expect(await save({ subject: " ", body: "Hi" }, 0)).toEqual({ problems: ["Write a subject first."] });
    expect(await save({ subject: "{{nobody}}", body: "x".repeat(5001) }, 0)).toMatchObject({ problems: [expect.any(String), expect.any(String)] });
    await give(world.neema, "send_email");
    await expect(save({ subject: "Hi", body: "Hi" }, 0)).rejects.toThrow("Not allowed");
  });
});

test("by itself: SMS first, and an email only to those who can't get one", async () => {
  await prisma.event.update({ where: { id: world.event.id }, data: { smsLimit: 5 } });
  await prisma.messageRule.create({ data: { eventId: world.event.id, trigger: "payment_recorded", templateKey: "payment_received" } });
  const people = [
    await addGuest({ phone: "+255712000001", pledgeAmount: 50_000 }),
    await addGuest({ phone: "+254712345678", pledgeAmount: 50_000 }),
    await addGuest({ email: null, pledgeAmount: 50_000 }),
  ];
  for (const { id } of people) {
    await prisma.payment.create({ data: { eventId: world.event.id, contributorId: id, amount: 1000, submissionId: `s-${id}` } });
    await paymentRecorded(world.event.id, `s-${id}`);
  }
  expect((await messages()).map((m) => [m.contributorId, m.channel])).toEqual([
    [people[0].id, "SMS"],
    [people[1].id, "EMAIL"],
  ]);
});

describe("the mail service", () => {
  test.each([
    ["an address that doesn't exist", { code: "EENVELOPE", command: "RCPT TO", responseCode: 550 }, { result: "refused", problem: "address" }],
    ["a full mailbox for now", { code: "EENVELOPE", command: "RCPT TO", responseCode: 452 }, { result: "later" }],
    ["a wrong password", { code: "EAUTH", command: "AUTH PLAIN", responseCode: 535 }, { result: "later", problem: "account", detail: "EAUTH 535" }],
    ["a text it won't take", { code: "EMESSAGE", command: "DATA", responseCode: 554 }, { result: "refused", problem: "delivery" }],
    ["a connection that broke", { code: "ECONNECTION", command: "CONN" }, { result: "unsure" }],
    ["silence", { code: "ETIMEDOUT", command: "CONN" }, { result: "unsure" }],
    ["something unknown", {}, { result: "unsure" }],
  ])("%s", (_, error, expected) => expect(readSmtpError(error)).toMatchObject(expected));

  const SMTP = { SMTP_HOST: "mail.example.com", SMTP_USER: "u", SMTP_PASSWORD: "p", EMAIL_FROM: "a@example.com" };
  test("only pretends until told otherwise, and then only to test addresses outside production", async () => {
    expect(emailSender({}).name).toContain("pretend");
    expect(() => emailSender({ SMTP_HOST: "mail.example.com" })).toThrow("SMTP_USER");
    expect(() => emailSender({ ...SMTP, EMAIL_FROM: "nope" })).toThrow("EMAIL_FROM");
    expect(() => emailSender({ ...SMTP, SMTP_PORT: "x" })).toThrow("SMTP_PORT");
    const email = { to: "someone@example.com", from: "A", subject: "S", text: "T" };
    expect(await emailSender({ ...SMTP, NODE_ENV: "development" }).send(email)).toEqual({ result: "refused", problem: "test_only" });
    const { sent, mailer } = recorder();
    await onlyToAddresses(["me@example.com"], mailer).send({ ...email, to: "me@example.com" });
    expect(sent).toHaveLength(1);
  });
});
