import { nextDaytime } from "@/lib/dates";
import { getEventForMember } from "@/lib/events";
import { SENDS } from "@/lib/event-status";
import type { MessageChannel, MessageLanguage, Prisma } from "@/lib/generated/prisma/client";
import { OWN_AUDIENCES } from "@/lib/messages/audiences";
import { GUEST_STEPS } from "@/lib/messages/catalogue";
import { exampleValues } from "@/lib/messages/variables";
import { render, smsParts } from "@/lib/messages/engine";
import type { Problem } from "@/lib/messages/problems";
import { isUsable, loadTemplate, loadTemplates, textIn, type Template } from "@/lib/messages/templates";
import { PERSON } from "@/lib/messages/values";
import { fits, writer } from "@/lib/messages/write";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

// Which people may be sent a message, and putting it in the queue. Sending it is
// sender.ts. A member only ever sends to their own people, in their own name.

type Db = Prisma.TransactionClient;
type EventRef = { id: string; slug: string };

/** How long someone is left alone before getting the same message, or the next reminder. */
export const DAYS_BETWEEN = 7;
const DAY = 24 * 60 * 60 * 1000;

/** Failed and cancelled ones never happened, as far as asking goes. */
const COUNTS = { status: { notIn: ["FAILED", "CANCELLED"] } } satisfies Prisma.MessageWhereInput;

/** Notify Africa only reaches Tanzanian numbers. */
export const canGetSms = (phone: string | null): phone is string => phone?.startsWith("+255") ?? false;

/** Where someone is reached on a channel, or null if they can't be. */
export function addressOn(channel: MessageChannel, { phone, email }: { phone: string | null; email: string | null }) {
  if (channel === "EMAIL") return email;
  return channel === "WHATSAPP" || canGetSms(phone) ? phone : null;
}

/** Events that whoever runs myknot allowed to send something. */
export const MAY_SEND = { OR: [{ smsLimit: { gt: 0 } }, { emailLimit: { gt: 0 } }] } satisfies Prisma.EventWhereInput;

/** Where someone stands. Only `due` and `recent` can be sent to, and `recent` only one by one. */
type Standing = "due" | "recent" | "waiting" | "asked enough" | "no phone" | "no reminders" | "incomplete" | "off";

/** Whether this member may send for the event now. Checked again when each message goes out. */
export async function maySend(slug: string, userId: string, channel: MessageChannel = "SMS") {
  const access = await getEventForMember(slug, userId);
  return access !== null && can(access.me, channel === "EMAIL" ? "send_email" : "send_sms");
}

/** How many SMS the event has used of its limit. What the provider took is paid for, even if it failed later. */
export async function smsUsed(db: Db, eventId: string) {
  const { _sum } = await db.message.aggregate({
    where: { eventId, OR: [COUNTS, { providerId: { not: null } }] },
    _sum: { parts: true },
  });
  return _sum.parts ?? 0;
}

/** How many emails the event has used of its limit, counted the same way. */
const emailsUsed = (db: Db, eventId: string) =>
  db.message.count({ where: { eventId, channel: "EMAIL", OR: [COUNTS, { providerId: { not: null } }] } });

type Limits = { smsLimit: number; emailLimit: number };

/** How many SMS or emails the event has left. */
async function leftOn(db: Db, eventId: string, channel: MessageChannel, { smsLimit, emailLimit }: Limits) {
  const left = channel === "EMAIL" ? emailLimit - (await emailsUsed(db, eventId)) : smsLimit - (await smsUsed(db, eventId));
  return Math.max(0, left);
}

type Request = {
  /** SMS if left out. */
  channel?: MessageChannel;
  /** Without a template, guests get the next of the three reminders. */
  templateKey?: string;
  /** One person, who can also be asked again within a week. */
  contributorId?: string;
  /** Only these. Without either it is for everyone the message fits. */
  contributorIds?: string[];
  /** Left out, everyone gets their own language. */
  language?: MessageLanguage;
  now: Date;
};

/** What each of the member's own people the message is for would get, and whether they can get it now. */
async function plan(db: Db, event: EventRef, userId: string, request: Request) {
  const { channel = "SMS", templateKey, contributorId, contributorIds, language, now } = request;
  const templates = await loadTemplates(event.id, templateKey, db);
  const steps = GUEST_STEPS.map((key) => templates.find((t) => t.key === key));
  const chosen = templateKey ? templates[0] : undefined;
  // Those about a payment need to know which one.
  if (templateKey && (!chosen || !OWN_AUDIENCES.some((a) => a === chosen.audience))) return [];

  const people = await db.contributor.findMany({
    where: { eventId: event.id, collectorId: userId, inactiveAt: null, id: contributorId ?? (contributorIds && { in: contributorIds }) },
    select: {
      ...PERSON,
      messages: {
        where: { status: { not: "CANCELLED" }, isTest: false },
        select: { step: true, status: true, templateKey: true, language: true, sentAt: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const used = (chosen ? [chosen] : steps).filter((t): t is Template => t !== undefined);
  const { write } = await writer(event.id, used, now, db);

  const planned = [];
  for (const { messages, ...person } of people) {
    const before = messages.filter((m) => (chosen ? m.templateKey === chosen.key : m.step !== null));
    const last = chosen
      ? before.find((m) => m.status !== "FAILED")
      : before.filter((m) => m.status !== "FAILED").sort((a, b) => b.step! - a.step!)[0];
    const step = chosen ? null : (last?.step ?? 0) + 1;
    // After the last step, someone still counts as a guest who was asked enough.
    const template = chosen ?? steps[Math.min(step!, steps.length) - 1];
    if (!template || !fits(template, person)) continue;
    const written = await write(template, person, language ?? person.language ?? (chosen ? null : last?.language), null, channel);
    const standing = ((): Standing => {
      if (person.noRemindersAt) return "no reminders";
      if (!addressOn(channel, person)) return "no phone";
      if (last?.status === "WAITING" || last?.status === "SENDING") return "waiting";
      if (step && step > steps.length) return "asked enough";
      if (!isUsable(template)) return "off";
      if (written.text === null) return "incomplete";
      if (last && now.getTime() - (last.sentAt ?? last.createdAt).getTime() < DAYS_BETWEEN * DAY) return "recent";
      return "due";
    })();
    planned.push({
      person,
      template,
      step,
      written,
      standing,
      // The first ask is always someone's own choice, and so is trying again after one failed: it could fail, and cost, every hour.
      mayFollowUp: step !== null && step > 1 && !before.some((m) => m.step === step),
    });
  }
  return planned;
}

/** Opens WhatsApp on the member's own phone or computer. They still press send themselves. */
const whatsAppChat = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;

/** What pressing Send would do, for the member to see first. With an id it is about that person only. */
export async function previewMessages(event: EventRef, userId: string, request: Omit<Request, "now">, now = new Date()) {
  const { channel = "SMS" } = request;
  const [people, { followUps, ...limits }] = await Promise.all([
    plan(prisma, event, userId, { ...request, now }),
    prisma.event.findUniqueOrThrow({ where: { id: event.id }, select: { smsLimit: true, emailLimit: true, followUps: true } }),
  ]);
  const chosen = people.filter((p) => p.standing === "due" || (request.contributorId && p.standing === "recent"));
  const isWhatsApp = channel === "WHATSAPP";
  const [first] = chosen;
  const [one] = request.contributorId ? chosen : [];
  const count = (standing: Standing) => people.filter((p) => p.standing === standing).length;
  return {
    people: chosen.length,
    ids: chosen.map((p) => p.person.id),
    /** The chat with the text written in it, when it is about one person on WhatsApp. */
    chat:
      isWhatsApp && one?.person.phone && one.written.text !== null
        ? { name: one.person.name, href: whatsAppChat(one.person.phone, one.written.text) }
        : null,
    /** Whether they got it less than a week ago. Only when it is about one person. */
    askedLately: chosen.some((p) => p.standing === "recent"),
    sample: first?.written.text ?? null,
    subject: first && first.written.text !== null ? first.written.subject : null,
    /** How many SMS or emails it takes, and how many the event has left. */
    uses: channel === "EMAIL" ? chosen.length : chosen.reduce((sum, { written }) => sum + (written.text === null ? 0 : written.parts), 0),
    left: await leftOn(prisma, event.id, channel, limits),
    followUps,
    /** The variables without a value, which stop the message for someone. */
    missing: [...new Set(people.flatMap((p) => (p.standing === "incomplete" ? (p.written.missing ?? []) : [])))],
    skipped: {
      "asked in the last 7 days": count("recent"),
      "waiting to be sent": count("waiting"),
      "asked 3 times": count("asked enough"),
      [channel === "EMAIL" ? "without an email address" : isWhatsApp ? "without a phone number" : "without a Tanzanian phone number"]: count("no phone"),
      "not to be messaged": count("no reminders"),
      "missing something the text needs": count("incomplete"),
      "left out, as this message is turned off": count("off"),
      // They pledged, moved or were deleted after they were chosen.
      "no longer your guests to ask": request.contributorIds ? request.contributorIds.length - people.length : 0,
    },
  };
}

/** Queues messages of one channel if the event has enough left, and otherwise none. Call it with the event locked. */
async function add(
  tx: Db,
  eventId: string,
  limits: Limits,
  channel: "SMS" | "EMAIL",
  messages: Prisma.MessageCreateManyInput[],
): Promise<{ queued: number } | { error: string }> {
  const left = await leftOn(tx, eventId, channel, limits);
  const needed = channel === "EMAIL" ? messages.length : messages.reduce((sum, m) => sum + m.parts, 0);
  const unit = channel === "SMS" ? "SMS" : needed === 1 ? "email" : "emails";
  if (needed > left) return { error: `This needs ${needed} ${unit}, and the event has ${left} left.` };
  return { queued: (await tx.message.createMany({ data: messages })).count };
}

/** One at a time for each event, so two clicks can't both use the last one or write to someone twice. */
async function lockEvent(tx: Db, eventId: string) {
  const [limits] = await tx.$queryRaw<Limits[]>`
    SELECT "smsLimit", "emailLimit" FROM "Event" WHERE "id" = ${eventId} FOR UPDATE`;
  return limits;
}

/**
 * Queues one message for each of the member's own people it is for, or none if
 * the event has too few left. Those who can't get it now are left out.
 */
export async function queueMessages(
  event: EventRef,
  userId: string,
  {
    automatic = false,
    now = new Date(),
    channel = "SMS",
    ...request
  }: Omit<Request, "now" | "channel"> & { channel?: "SMS" | "EMAIL"; automatic?: boolean; now?: Date },
): Promise<{ queued: number } | { error: string }> {
  if (!(await maySend(event.slug, userId, channel))) {
    return { error: `You can't send ${channel === "EMAIL" ? "email" : "SMS"} for this event.` };
  }
  return prisma.$transaction(
    async (tx) => {
      const limits = await lockEvent(tx, event.id);
      const people = await plan(tx, event, userId, { ...request, channel, now });
      const messages = people.flatMap(({ person, template, step, written, standing, mayFollowUp }) => {
        const goes = (standing === "due" && (!automatic || mayFollowUp)) || (request.contributorId && standing === "recent");
        if (!goes || written.text === null) return [];
        return {
          eventId: event.id,
          contributorId: person.id,
          sentById: userId,
          channel,
          templateKey: template.key,
          step,
          language: written.language,
          automatic,
          parts: written.parts,
          nextAt: nextDaytime(now),
        };
      });
      return add(tx, event.id, limits, channel, messages);
    },
    { timeout: 20_000 },
  );
}

/**
 * Keeps that a member opened the chat with one of their guests, so that nobody
 * is asked too often, by SMS or WhatsApp. First check `mayUseWhatsApp`.
 */
export async function keepWhatsApp(
  event: EventRef,
  userId: string,
  { now = new Date(), ...request }: { contributorId: string; templateKey?: string; language?: MessageLanguage; now?: Date },
): Promise<{ opened: true } | { error: string }> {
  return prisma.$transaction(async (tx) => {
    await lockEvent(tx, event.id);
    const [found] = await plan(tx, event, userId, { ...request, channel: "WHATSAPP", now });
    if (!found) return { error: "They are no longer your guest to ask." };
    const { person, template, step, written, standing } = found;
    // A second click on the same chat. Without this it would count as the next reminder.
    const justNow = { contributorId: person.id, channel: "WHATSAPP", sentAt: { gt: new Date(now.getTime() - 60_000) } } as const;
    if ((await tx.message.count({ where: { eventId: event.id, ...justNow } })) > 0) return { opened: true };
    if ((standing !== "due" && standing !== "recent") || written.text === null) return { error: "They can't be asked right now." };
    await tx.message.create({
      data: {
        eventId: event.id,
        contributorId: person.id,
        sentById: userId,
        channel: "WHATSAPP",
        templateKey: template.key,
        templateVersion: written.version,
        text: written.text,
        step,
        language: written.language,
        parts: 0,
        status: "SENT",
        sentAt: now,
      },
    });
    return { opened: true };
  });
}

/** Sends the member themself a template with made-up facts, to see it on a phone. */
export async function queueTest(
  event: EventRef,
  userId: string,
  templateKey: string,
  language: MessageLanguage,
  now = new Date(),
): Promise<{ queued: number } | { error: string }> {
  if (!(await maySend(event.slug, userId))) return { error: "You can't send SMS for this event." };
  const template = await loadTemplate(event.id, templateKey);
  const text = template && textIn(template, language);
  const example = text && render(text.body, exampleValues(text.language));
  if (!text || !example?.text) return { error: "This template has no text that can be sent." };
  const parts = smsParts(example.text);
  return prisma.$transaction(async (tx) => {
    const limits = await lockEvent(tx, event.id);
    const waiting = await tx.message.count({ where: { eventId: event.id, sentById: userId, isTest: true, status: "WAITING" } });
    if (waiting >= 3) return { error: "Three tests are already waiting to be sent." };
    const test = { eventId: event.id, sentById: userId, templateKey, language: text.language, isTest: true, parts, nextAt: nextDaytime(now) };
    return add(tx, event.id, limits, "SMS", [test]);
  });
}

/**
 * Queues what a rule sends to one person, once for each occasion. Nobody is
 * waiting for an answer, so when it can't go out that is kept in the history,
 * with why, and the occasion is over. It goes by SMS, and by email only to those
 * who can't get one.
 */
export async function queueOccasion(
  eventId: string,
  template: Template,
  person: Prisma.ContributorGetPayload<{ select: typeof PERSON }>,
  { trigger, occasion, paymentId = null, now }: { trigger: string; occasion: string; paymentId?: string | null; now: Date },
) {
  if (!isUsable(template) || person.inactiveAt || person.noRemindersAt || !fits(template, person, paymentId)) return 0;
  return prisma.$transaction(async (tx) => {
    const limits = await lockEvent(tx, eventId);
    const byEmail = limits.smsLimit === 0 || !canGetSms(person.phone);
    if (byEmail && (limits.emailLimit === 0 || !person.email)) return 0;
    const channel = byEmail ? ("EMAIL" as const) : ("SMS" as const);
    const { event, write } = await writer(eventId, [template], now, tx);
    const written = await write(template, person, null, paymentId, channel);
    const parts = byEmail ? 0 : written.text === null ? 1 : written.parts;
    const problem: Problem | null =
      written.text === null
        ? "missing"
        : (byEmail ? 1 : parts) > (await leftOn(tx, eventId, channel, limits))
          ? byEmail
            ? "no_email_left"
            : "no_sms_left"
          : null;
    const message = {
      eventId,
      contributorId: person.id,
      channel,
      templateKey: template.key,
      language: written.text === null ? (person.language ?? event.language) : written.language,
      automatic: true,
      trigger,
      occasion,
      paymentId,
      parts,
      ...(problem ? { status: "CANCELLED" as const, problem } : { nextAt: nextDaytime(now) }),
    };
    // An occasion that was already handled is skipped by the database.
    const { count } = await tx.message.createMany({ data: [message], skipDuplicates: true });
    return problem ? 0 : count;
  });
}

/** Queues the second and third reminder in events that turned that on, for members who still may send. */
export async function queueFollowUps(now = new Date()) {
  const asked = await prisma.message.findMany({
    where: {
      ...COUNTS,
      step: { not: null },
      event: { followUps: true, smsLimit: { gt: 0 }, status: { in: SENDS.reminder } },
      contributor: { isNot: null },
    },
    distinct: ["eventId", "sentById"],
    select: { sentById: true, event: { select: { id: true, slug: true } } },
  });
  let queued = 0;
  for (const { sentById, event } of asked) {
    if (!sentById) continue;
    const done = await queueMessages(event, sentById, { automatic: true, now });
    if ("queued" in done) queued += done.queued;
  }
  return queued;
}
