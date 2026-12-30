import { contributorsIn, onList } from "@/lib/contributor-access";
import { nextDaytime } from "@/lib/dates";
import { getEventForMember } from "@/lib/events";
import type { MessageLanguage, Prisma } from "@/lib/generated/prisma/client";
import { publicAddress } from "@/lib/messages/settings";
import { LAST_STEP, reminderText, smsParts } from "@/lib/messages/texts";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";
import { findWorkingLink } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";

// Which guests may be sent an SMS, and putting it in the queue. Sending it is
// sender.ts. A member only ever sends to their own guests, in their own name.

type Db = Prisma.TransactionClient;

/** How long a guest is left alone before being asked again. */
export const DAYS_BETWEEN = 7;
const DAY = 24 * 60 * 60 * 1000;

/** Failed and cancelled ones never happened, as far as asking goes. */
const COUNTS = { status: { notIn: ["FAILED", "CANCELLED"] } } satisfies Prisma.MessageWhereInput;

/** Where a guest stands. Only `due` and `recent` can be sent to, and `recent` only one by one. */
export type Standing = "due" | "recent" | "waiting" | "asked enough" | "no phone" | "no reminders";

/** The member's own guests, with the step each is at. */
async function ownGuests(db: Db, eventId: string, userId: string, now: Date, ids?: string[]) {
  const guests = await db.contributor.findMany({
    where: {
      AND: [contributorsIn(eventId, { collectorId: userId }), onList("guests"), ids ? { id: { in: ids } } : {}],
    },
    select: {
      id: true,
      name: true,
      phone: true,
      noRemindersAt: true,
      messages: { where: { status: { not: "CANCELLED" } }, orderBy: [{ step: "desc" }, { createdAt: "desc" }] },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return guests.map(({ messages, ...guest }) => {
    const last = messages.find((m) => m.status !== "FAILED");
    const step = (last?.step ?? 0) + 1;
    const standing = ((): Standing => {
      if (guest.noRemindersAt) return "no reminders";
      // Notify Africa only reaches Tanzanian numbers.
      if (!guest.phone?.startsWith("+255")) return "no phone";
      if (!last) return "due";
      if (last.status === "WAITING" || last.status === "SENDING") return "waiting";
      if (last.step >= LAST_STEP) return "asked enough";
      return now.getTime() - (last.sentAt ?? last.createdAt).getTime() < DAYS_BETWEEN * DAY ? "recent" : "due";
    })();
    // The first ask is always someone's own choice, and so is trying again after one failed: it could fail, and cost, every hour.
    const mayFollowUp = step > 1 && !messages.some((m) => m.step === step);
    return { ...guest, standing, last: last ?? null, step, mayFollowUp };
  });
}

/** Whether this member may send for the event now, with what the texts say about them. Null if not. */
export async function findSender(slug: string, userId: string) {
  const access = await getEventForMember(slug, userId);
  if (!access || !can(access.me, "send_sms")) return null;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, phone: true } });
  const link = await prisma.pledgeLink.findFirst({
    where: { eventId: access.event.id, userId, offAt: null },
    select: { code: true },
  });
  const address = publicAddress();
  const phone = formatPhone(user.phone);
  return {
    member: user.name ?? phone,
    phone,
    event: access.event.name,
    // Only a link that opens is worth sending.
    link: address && link && (await findWorkingLink(link.code)) ? `${address}/p/${link.code}` : null,
  };
}
type Sender = NonNullable<Awaited<ReturnType<typeof findSender>>>;

const textFor = (from: Sender, guest: { name: string; step: number }, language: MessageLanguage) =>
  reminderText(guest.step, language, { ...from, name: guest.name });

/** How many SMS the event has used of its limit. What the provider took is paid for, even if it failed later. */
export async function smsUsed(db: Db, eventId: string) {
  const { _sum } = await db.message.aggregate({
    where: { eventId, OR: [COUNTS, { providerId: { not: null } }] },
    _sum: { parts: true },
  });
  return _sum.parts ?? 0;
}

/** What pressing Send would do, for the member to see first. With an id it is about that guest only. */
export async function previewReminders(
  event: { id: string; slug: string },
  userId: string,
  contributorId: string | undefined,
  now = new Date(),
) {
  const [from, guests, { smsLimit, followUps }, used] = await Promise.all([
    findSender(event.slug, userId),
    ownGuests(prisma, event.id, userId, now, contributorId ? [contributorId] : undefined),
    prisma.event.findUniqueOrThrow({ where: { id: event.id }, select: { smsLimit: true, followUps: true } }),
    smsUsed(prisma, event.id),
  ]);
  if (!from) return null;
  const chosen = guests.filter((g) => g.standing === "due" || (contributorId && g.standing === "recent"));
  const inLanguage = (language: MessageLanguage) => {
    const texts = chosen.map((guest) => textFor(from, guest, language));
    return { sample: texts[0] ?? null, parts: texts.reduce((sum, text) => sum + smsParts(text), 0) };
  };
  const count = (standing: Standing) => guests.filter((g) => g.standing === standing).length;
  return {
    guests: chosen.length,
    /** Whether they were asked less than a week ago. Only when it is about one guest. */
    askedLately: chosen.some((g) => g.standing === "recent"),
    SW: inLanguage("SW"),
    EN: inLanguage("EN"),
    left: Math.max(0, smsLimit - used),
    followUps,
    withoutLink: from.link === null,
    skipped: {
      "asked in the last 7 days": count("recent"),
      "waiting to be sent": count("waiting"),
      "asked 3 times": count("asked enough"),
      "without a Tanzanian phone number": count("no phone"),
      "not to be reminded": count("no reminders"),
    },
  };
}

/**
 * Puts one SMS for each guest in the queue, or none if the event has too few
 * left. Guests who are not the member's own, or can't be reminded now, are left out.
 */
export async function queueReminders(
  event: { id: string; slug: string },
  userId: string,
  { contributorId, language, automatic = false, now = new Date() }: {
    contributorId?: string;
    /** Left out, each guest gets the language they got before. */
    language?: MessageLanguage;
    automatic?: boolean;
    now?: Date;
  },
): Promise<{ queued: number } | { error: string }> {
  const from = await findSender(event.slug, userId);
  if (!from) return { error: "You can't send SMS for this event." };
  return prisma.$transaction(async (tx) => {
    // One at a time for each event, so two clicks can't both use the last SMS or ask a guest twice.
    const [{ smsLimit }] = await tx.$queryRaw<{ smsLimit: number }[]>`
      SELECT "smsLimit" FROM "Event" WHERE "id" = ${event.id} FOR UPDATE`;
    const guests = (await ownGuests(tx, event.id, userId, now, contributorId ? [contributorId] : undefined)).filter(
      (g) => (g.standing === "due" && (!automatic || g.mayFollowUp)) || (contributorId && g.standing === "recent"),
    );
    const messages = guests.map((guest) => {
      const words = language ?? guest.last?.language ?? "SW";
      return {
        eventId: event.id,
        contributorId: guest.id,
        sentById: userId,
        step: guest.step,
        language: words,
        automatic,
        parts: smsParts(textFor(from, guest, words)),
        nextAt: nextDaytime(now),
      };
    });
    const left = Math.max(0, smsLimit - (await smsUsed(tx, event.id)));
    const needed = messages.reduce((sum, m) => sum + m.parts, 0);
    if (needed > left) return { error: `This needs ${needed} SMS, and the event has ${left} left.` };
    await tx.message.createMany({ data: messages });
    return { queued: messages.length };
  });
}

/** Queues the second and third reminder in events that turned that on, for members who still may send. */
export async function queueFollowUps(now = new Date()) {
  const asked = await prisma.message.findMany({
    where: { ...COUNTS, event: { followUps: true, smsLimit: { gt: 0 } }, contributor: { isNot: null } },
    distinct: ["eventId", "sentById"],
    select: { sentById: true, event: { select: { id: true, slug: true } } },
  });
  let queued = 0;
  for (const { sentById, event } of asked) {
    if (!sentById) continue;
    const done = await queueReminders(event, sentById, { automatic: true, now });
    if ("queued" in done) queued += done.queued;
  }
  return queued;
}

/**
 * What to send for a queued message, read again now, or why it must not go out:
 * the guest may have pledged, moved or said no since.
 */
export async function readReminder(message: {
  eventId: string;
  contributorId: string | null;
  sentById: string | null;
  step: number;
  language: MessageLanguage;
}) {
  const { eventId, contributorId, sentById } = message;
  if (!contributorId || !sentById) return { stop: "not_allowed" as const };
  const { slug, smsLimit } = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const from = await findSender(slug, sentById);
  if (!from || smsLimit === 0) return { stop: "not_allowed" as const };
  const own = contributorsIn(eventId, { collectorId: sentById });
  const guest = await prisma.contributor.findFirst({ where: { AND: [{ id: contributorId }, own] } });
  if (!guest) return { stop: "not_allowed" as const };
  if (guest.noRemindersAt) return { stop: "no_reminders" as const };
  if (!guest.phone) return { stop: "number" as const };
  const stillGuest = await prisma.contributor.count({ where: { AND: [{ id: contributorId }, own, onList("guests")] } });
  if (stillGuest === 0) return { stop: "not_a_guest" as const };
  return { phone: guest.phone, text: textFor(from, { name: guest.name, step: message.step }, message.language) };
}
