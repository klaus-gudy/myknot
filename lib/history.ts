import type { Prisma } from "@/lib/generated/prisma/client";
import { memberName } from "@/lib/collectors";
import type { ListParams } from "@/lib/list-params";
import { formatAmount } from "@/lib/money";
import { prisma } from "@/lib/prisma";

// What people changed in an event: who, when, from what to what, and why.

/** One thing that changed. A number is an amount in shillings. */
export type Change = { what: string; before?: string | number | null; after?: string | number | null };

type Kind = { area: string; title: (subject: string) => string };
const area = <K extends string>(name: string, titles: Record<K, (subject: string) => string>) =>
  Object.fromEntries(Object.entries(titles).map(([kind, title]) => [kind, { area: name, title }])) as Record<K, Kind>;

/** Everything that is kept, with the sentence shown for it. */
export const KINDS = {
  ...area("People and pledges", {
    person_added: (s) => `Added ${s}`,
    person_edited: (s) => `Changed ${s}`,
    person_moved: (s) => `Moved ${s} to another member`,
    person_deleted: (s) => `Deleted ${s}`,
    pledge_changed: (s) => `Changed the pledge of ${s}`,
    pledge_by_link: (s) => `${s} pledged through a link`,
    messages_off: (s) => `Stopped messages to ${s}`,
    messages_on: (s) => `Allowed messages to ${s} again`,
    person_off: (s) => `Made ${s} inactive`,
    person_on: (s) => `Made ${s} active again`,
    group_added: (s) => `Added the group ${s}`,
    group_renamed: (s) => `Renamed the group ${s}`,
    group_pledge: (s) => `Set the pledge of the group ${s}`,
    group_deleted: (s) => `Deleted the group ${s}`,
    people_imported: () => "Imported people",
  }),
  ...area("Payments", {
    payment_recorded: (s) => `Recorded a payment from ${s}`,
    payment_voided: (s) => `Voided a payment from ${s}`,
    goal_reached: (s) => `${s} of the goal was collected`,
  }),
  ...area("Budget", {
    item_added: (s) => `Added ${s} to the budget`,
    item_changed: (s) => `Changed ${s} in the budget`,
    item_deleted: (s) => `Deleted ${s} from the budget`,
    spending_recorded: (s) => `Recorded spending on ${s}`,
    spending_voided: (s) => `Voided spending on ${s}`,
  }),
  ...area("Committee and roles", {
    member_invited: (s) => `Invited someone as ${s}`,
    invite_cancelled: (s) => `Cancelled an invite as ${s}`,
    member_joined: (s) => `${s} joined`,
    member_roles: (s) => `Changed the roles of ${s}`,
    member_extras: (s) => `Changed the extra permissions of ${s}`,
    member_removed: (s) => `Removed ${s}`,
    role_created: (s) => `Created the role ${s}`,
    role_renamed: (s) => `Renamed the role ${s}`,
    role_changed: (s) => `Changed what ${s} allows`,
    role_deleted: (s) => `Deleted the role ${s}`,
  }),
  ...area("Reports", {
    report_downloaded: (s) => `Downloaded the report “${s}”`,
  }),
  ...area("Wedding details", {
    wedding_changed: () => "Changed the wedding details",
  }),
  ...area("Messages", {
    text_changed: (s) => `Changed the text of “${s}”`,
    template_added: (s) => `Added the message “${s}”`,
    template_state: (s) => `Changed the message “${s}”`,
    rule_added: (s) => `Made “${s}” automatic`,
    rule_changed: (s) => `Changed when “${s}” is sent`,
    rule_deleted: (s) => `Stopped sending “${s}” by itself`,
    follow_ups: () => "Changed automatic reminders to guests",
  }),
} satisfies Record<string, Kind>;

export type ActivityKind = keyof typeof KINDS;

export const AREAS = [...new Set(Object.values(KINDS).map((kind) => kind.area))];

export type Entry = {
  eventId: string;
  /** Null for someone without an account. */
  actorId: string | null;
  kind: ActivityKind;
  subject?: string | null;
  contributorId?: string | null;
  changes?: Change[];
  reason?: string | null;
};

const toRow = ({ changes = [], ...entry }: Entry) => ({ ...entry, changes: changes as Prisma.InputJsonValue });

/** Keeps what was changed. Call it in the transaction that changes it, so there is never one without the other. */
export async function record(db: Prisma.TransactionClient, ...entries: Entry[]) {
  if (entries.length > 0) await db.activity.createMany({ data: entries.map(toRow) });
}

/** The changes that are really changes. */
export function differences(changes: Change[]): Change[] {
  return changes.filter(({ before, after }) => (before || null) !== (after || null));
}

/** What was added to a list and what was removed from it. The rest goes unsaid, as a role can allow dozens of things. */
export function listChange(before: string[], after: string[]): Change[] {
  return differences([
    { what: "Added", after: after.filter((name) => !before.includes(name)).join(", ") },
    { what: "Removed", after: before.filter((name) => !after.includes(name)).join(", ") },
  ]);
}

const SHOWN = {
  id: true,
  kind: true,
  subject: true,
  changes: true,
  reason: true,
  createdAt: true,
  actor: { select: { name: true, phone: true } },
} satisfies Prisma.ActivitySelect;

const inWords = (value: Change["before"]) => (typeof value === "number" && value > 0 ? formatAmount(value) : value || null);

/** An entry ready to show. */
export function describe({ kind, subject, changes, actor, ...rest }: Prisma.ActivityGetPayload<{ select: typeof SHOWN }>) {
  const known = (KINDS as Record<string, Kind>)[kind];
  return {
    ...rest,
    title: known ? known.title(subject ?? "someone") : "Changed something",
    who: actor ? memberName(actor) : null,
    changes: (changes as Change[]).map(({ what, before, after }) => ({ what, before: inWords(before), after: inWords(after) })),
  };
}

export type ShownActivity = ReturnType<typeof describe>;

/** Someone's pledge from the first to the last change, latest first. For whoever may see the person. */
export const PLEDGE_HISTORY = {
  where: { kind: { in: ["person_added", "pledge_changed", "pledge_by_link"] satisfies ActivityKind[] } },
  select: SHOWN,
  orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  take: 50,
} satisfies Prisma.Contributor$activitiesArgs;

/** Entries ready to show, latest first. */
export async function describeAll(which: Pick<Prisma.ActivityFindManyArgs, "where" | "skip" | "take">) {
  const rows = await prisma.activity.findMany({ ...which, select: SHOWN, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  return rows.map(describe);
}

/** One page of what was changed in the event, latest first. First check `see_history`. */
export async function pageOfHistory(eventId: string, { search, page, pageSize }: ListParams, only?: string) {
  const kinds = Object.entries(KINDS).flatMap(([kind, { area }]) => (area === only ? [kind] : []));
  const inArea: Prisma.ActivityWhereInput = { eventId, ...(only && { kind: { in: kinds } }) };
  const words = { contains: search.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
  const where: Prisma.ActivityWhereInput = search
    ? { AND: [inArea, { OR: [{ subject: words }, { reason: words }, { actor: { name: words } }] }] }
    : inArea;
  const [total, matches] = await Promise.all([prisma.activity.count({ where: inArea }), prisma.activity.count({ where })]);
  const pageCount = Math.max(1, Math.ceil(matches / pageSize));
  const shown = Math.min(page, pageCount);
  const entries = await describeAll({ where, skip: (shown - 1) * pageSize, take: pageSize });
  return { entries, total, matches, page: shown, pageCount };
}
