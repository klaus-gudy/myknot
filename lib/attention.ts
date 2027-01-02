import { coversAll, visiblePayments, visiblePeople } from "@/lib/contributor-access";
import { contributorsHref } from "@/lib/contributor-views";
import { pageOfContributors } from "@/lib/contributors";
import type { EventStatus } from "@/lib/generated/prisma/client";
import { countFailed, messagesOf } from "@/lib/messages/sent";
import { today } from "@/lib/messages/values";
import { can } from "@/lib/permissions";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const FIRST = { search: "", page: 1, pageSize: 1 };

/** What is waiting to be done, from what this member may see, with the page for it. First check `see_attention`. */
export async function whatNeedsAttention(
  event: { id: string; status: EventStatus; contributionDeadline: Date | null },
  me: Parameters<typeof visiblePeople>[0],
  now = new Date(),
) {
  const { contributors, guests } = visiblePeople(me);
  const collects = event.status === "COLLECTING";
  const late = event.contributionDeadline !== null && event.contributionDeadline < today(now);
  // Who still owes tells what people paid.
  const seesBalance = contributors !== null && coversAll(visiblePayments(me), contributors);
  const [overdue, notAsked, failed] = await Promise.all([
    contributors && seesBalance && late && (collects || event.status === "CLOSED")
      ? pageOfContributors(event.id, contributors, FIRST, null, "contributors", { state: "owing" }).then((p) => p.matches)
      : 0,
    guests && collects
      ? pageOfContributors(event.id, guests, FIRST, null, "guests", { state: "uninvited" }).then((p) => p.matches)
      : 0,
    can(me, "see_own_messages") ? countFailed(event.id, messagesOf(me), new Date(now.getTime() - WEEK)) : 0,
  ]);
  const said = (count: number, one: string, many: string, href: string) =>
    count > 0 ? [{ text: count === 1 ? `1 ${one}` : `${count} ${many}`, href }] : [];
  return [
    ...said(overdue, "pledge isn't paid, and the last day has passed", "pledges aren't paid, and the last day has passed",
      contributorsHref("contributors", undefined, { state: "owing" })),
    ...said(notAsked, "guest hasn't been asked to pledge yet", "guests haven't been asked to pledge yet",
      contributorsHref("guests", undefined, { state: "uninvited" })),
    ...said(failed, "message failed in the last 7 days", "messages failed in the last 7 days", "messages/sent?show=failed"),
  ];
}
