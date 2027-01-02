import type { EventStatus } from "@/lib/generated/prisma/client";
import type { Permission } from "@/lib/permissions";

// How a wedding stands, and what that stops. Used in the browser too.

export const STATUSES: Record<EventStatus, { name: string; meaning: string }> = {
  COLLECTING: { name: "Collecting", meaning: "People can pledge through links, and reminders go out." },
  CLOSED: { name: "Closed", meaning: "Pledge links and reminders stop. Members can still record payments and pledges." },
  POSTPONED: { name: "Postponed", meaning: "People can still pledge. Reminders wait until you set it back to Collecting." },
  CANCELLED: { name: "Cancelled", meaning: "Pledge links stop, and no message goes out by itself." },
  ARCHIVED: { name: "Archived", meaning: "Everything can still be read, and nothing can be changed until you set another status." },
};

export const isStatus = (value: unknown): value is EventStatus => typeof value === "string" && Object.hasOwn(STATUSES, value);

/** Whether people can pledge through a link. */
export const takesPledges = (status: EventStatus) => status === "COLLECTING" || status === "POSTPONED";

/**
 * When a message may go out by itself: about something that just happened, or
 * because of a date or to ask a guest again.
 */
export const SENDS: Record<"happened" | "reminder" | "wedding", EventStatus[]> = {
  happened: ["COLLECTING", "CLOSED", "POSTPONED"],
  reminder: ["COLLECTING"],
  // The countdown goes on after the collection is closed.
  wedding: ["COLLECTING", "CLOSED"],
};

/** Which of those an automatic message is, by what started it. A follow-up to a guest has no trigger. */
export const sendsWhen = (trigger: string | null) =>
  SENDS[trigger === "wedding" ? "wedding" : trigger === null || trigger === "deadline" ? "reminder" : "happened"];

/** What changes nothing in the event, although its name doesn't say so. */
const ALSO_READS: string[] = ["manage_event", "download_reports"] satisfies Permission[];

/** What is left of someone's permissions once the event is archived: seeing, and opening it again. */
export const permissionsWhenArchived = (permissions: readonly string[]) =>
  permissions.filter((p) => /^(see|view)_/.test(p) || ALSO_READS.includes(p));
