import { daysAgo, isDaytime } from "@/lib/dates";
import { PROBLEMS, type Problem } from "@/lib/messages/problems";
import { prisma } from "@/lib/prisma";

export type SmsNote = { text: string; failed: boolean };

/**
 * A few words on the last message to each of these guests, by their id. Read fresh,
 * as the sender changes it outside the app. Only pass guests the member may see.
 */
export async function smsNotes(eventId: string, contributorIds: string[], now = new Date()) {
  const guests = await prisma.contributor.findMany({
    where: { eventId, id: { in: contributorIds } },
    select: {
      id: true,
      noRemindersAt: true,
      messages: { where: { status: { not: "CANCELLED" } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 },
    },
  });
  return new Map(
    guests.map(({ id, noRemindersAt, messages: [last] }) => {
      const note = ((): SmsNote | null => {
        if (noRemindersAt) return { text: "Doesn't want messages", failed: false };
        if (!last) return null;
        const when = daysAgo(last.sentAt ?? last.createdAt, now);
        if (last.channel === "WHATSAPP") return { text: `Opened in WhatsApp ${when}`, failed: false };
        const what = last.channel === "EMAIL" ? "Email" : "SMS";
        switch (last.status) {
          case "WAITING":
          case "SENDING":
            return { text: `${what} waiting to be sent`, failed: false };
          case "DELIVERED":
            return { text: `${what} delivered ${when}`, failed: false };
          case "UNSURE":
            return { text: `${what} may have been sent ${when}`, failed: false };
          case "FAILED":
            return { text: `${what} failed: ${PROBLEMS[last.problem as Problem] ?? "unknown reason"}`, failed: true };
          default:
            return { text: `${what} sent ${when}`, failed: false };
        }
      })();
      return [id, { note, noReminders: noRemindersAt !== null }];
    }),
  );
}

/** Whether the member's SMS have waited an hour in daytime: the sender is probably not running. */
export async function smsAreStuck(eventId: string, userId: string, now = new Date()) {
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  if (!isDaytime(now) || !isDaytime(hourAgo)) return false;
  return (
    (await prisma.message.count({ where: { eventId, sentById: userId, status: "WAITING", nextAt: { lt: hourAgo } } })) > 0
  );
}
