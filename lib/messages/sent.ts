import type { Prisma } from "@/lib/generated/prisma/client";
import { formatTime } from "@/lib/dates";
import type { ListParams } from "@/lib/list-params";
import { nameMatching } from "@/lib/contributors";
import { PROBLEMS, type Problem } from "@/lib/messages/problems";
import { loadTemplates } from "@/lib/messages/templates";
import { TRIGGERS, isTrigger } from "@/lib/messages/triggers";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

/** The states a member can filter by, in their words. */
export const SENT_FILTERS = {
  waiting: { label: "Waiting", statuses: ["WAITING", "SENDING"] },
  sent: { label: "Sent", statuses: ["SENT", "UNSURE"] },
  delivered: { label: "Delivered", statuses: ["DELIVERED"] },
  failed: { label: "Failed", statuses: ["FAILED"] },
  cancelled: { label: "Not sent", statuses: ["CANCELLED"] },
} as const;
export type SentFilter = keyof typeof SENT_FILTERS;

const STATUS_WORDS = {
  WAITING: "Waiting",
  SENDING: "Being sent",
  SENT: "Sent",
  DELIVERED: "Delivered",
  FAILED: "Failed",
  UNSURE: "May have been sent",
  CANCELLED: "Not sent",
} as const;

/** Whose messages the member may see, as `pageOfMessages` takes it. First check `see_own_messages`. */
export const messagesOf = (me: Parameters<typeof can>[0] & { userId: string }) =>
  can(me, "see_all_messages") ? undefined : me.userId;

/** The database filter for those. */
const messagesIn = (eventId: string, ownerId: string | undefined): Prisma.MessageWhereInput => ({
  eventId,
  ...(ownerId && { OR: [{ contributor: { collectorId: ownerId } }, { isTest: true, sentById: ownerId }] }),
});

/** How many messages to people failed since then. */
export const countFailed = (eventId: string, ownerId: string | undefined, since: Date) =>
  prisma.message.count({
    where: { AND: [messagesIn(eventId, ownerId), { status: "FAILED", isTest: false, createdAt: { gt: since } }] },
  });

/**
 * One page of what was sent, latest first. `ownerId` limits it to messages to
 * that member's people and their own tests; undefined is everyone's.
 */
export async function pageOfMessages(
  eventId: string,
  ownerId: string | undefined,
  { search, page, pageSize }: ListParams,
  filter?: SentFilter,
) {
  const inScope = messagesIn(eventId, ownerId);
  const where: Prisma.MessageWhereInput = {
    AND: [
      inScope,
      filter ? { status: { in: [...SENT_FILTERS[filter].statuses] } } : {},
      search ? { contributor: nameMatching(search) } : {},
    ],
  };
  const [total, matches, templates] = await Promise.all([
    prisma.message.count({ where: inScope }),
    prisma.message.count({ where }),
    loadTemplates(eventId),
  ]);
  const pageCount = Math.max(1, Math.ceil(matches / pageSize));
  const shown = Math.min(page, pageCount);
  const rows = await prisma.message.findMany({
    where,
    include: { contributor: { select: { id: true, name: true } }, sentBy: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (shown - 1) * pageSize,
    take: pageSize,
  });
  const names = new Map(templates.map((t) => [t.key, t.name]));
  return {
    total,
    matches,
    page: shown,
    pageCount,
    messages: rows.map((m) => ({
      id: m.id,
      to: m.contributor,
      isTest: m.isTest,
      template: names.get(m.templateKey) ?? "A template that is gone",
      version: m.templateVersion,
      language: m.language === "SW" ? "Kiswahili" : "English",
      subject: m.subject,
      text: m.text,
      channel: m.channel,
      status: m.channel === "WHATSAPP" ? "Opened in WhatsApp" : STATUS_WORDS[m.status],
      failed: m.status === "FAILED",
      problem: m.problem && m.status !== "SENT" && m.status !== "DELIVERED" ? (PROBLEMS[m.problem as Problem] ?? null) : null,
      why: m.trigger
        ? `By itself: ${isTrigger(m.trigger) ? TRIGGERS[m.trigger].name.toLowerCase() : "a rule"}`
        : m.automatic
          ? "By itself: a guest hadn't answered"
          : `By ${m.sentBy?.name ?? "someone who left"}`,
      parts: m.parts,
      tries: m.attempts,
      reference: m.providerId,
      asked: formatTime(m.createdAt),
      planned: m.nextAt && m.status === "WAITING" ? formatTime(m.nextAt) : null,
      sent: m.sentAt && formatTime(m.sentAt),
    })),
  };
}

/** The last few messages to people, or null for those who may not see any. */
export async function latestMessages(eventId: string, me: Parameters<typeof messagesOf>[0]) {
  if (!can(me, "see_own_messages")) return null;
  return (await pageOfMessages(eventId, messagesOf(me), { search: "", page: 1, pageSize: 5 })).messages;
}
