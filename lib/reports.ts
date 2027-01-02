import { memberName } from "@/lib/collectors";
import {
  contributorsIn,
  coversAll,
  coversNobody,
  onList,
  visiblePayments,
  visiblePeople,
  visibleTotals,
  type ContributorScope,
} from "@/lib/contributor-access";
import { ASKED, listContributors } from "@/lib/contributors";
import { getDashboardFigures } from "@/lib/dashboard";
import { endOfDay, formatDay, startOfDay } from "@/lib/dates";
import type { Prisma } from "@/lib/generated/prisma/client";
import { contributionsByGroup, listGroups } from "@/lib/groups";
import type { ActivityKind } from "@/lib/history";
import { compareNames } from "@/lib/list-sort";
import { balanceOf, pledgeIn, pledgeStatus, shareOfGoal, sumPaid } from "@/lib/payments";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

// The reports. Each is a table with plain values, which the page, the Excel file
// and the CSV all show. What a member may not see elsewhere isn't in them either.

export type Cell = string | number | Date | null;
export type Column = { title: string; kind: "text" | "amount" | "count" | "day" | "time" };
export type Report = {
  title: string;
  description: string;
  /** Single figures above the table. */
  facts: { label: string; value: string | number }[];
  columns: Column[];
  rows: Cell[][];
  /** Under the table, in the same columns. */
  totals: Cell[] | null;
};

type Member = Parameters<typeof visiblePeople>[0];
type Event = { id: string; target: number | null; contributionDeadline: Date | null };
type Query = Record<string, string | string[] | undefined>;

const text = (title: string): Column => ({ title, kind: "text" });
const amount = (title: string): Column => ({ title, kind: "amount" });

/** Whether they see what all the contributors they see have paid. */
const seesBalances = (me: Member) => {
  const { contributors } = visiblePeople(me);
  return contributors !== null && coversAll(visiblePayments(me), contributors);
};

/** Whether they see more than the names of the people whose payments they see. */
const seesPayers = (me: Member) => {
  const payments = visiblePayments(me);
  return payments !== null && coversAll(visiblePeople(me).contributors, payments);
};

const PAID = { owing: "Still owes", unpaid: "Not paid", partial: "Partly paid", paid: "Paid" };
const STATUS_NAMES = { "No pledge": "No pledge", "Not paid": "Not paid", Partial: "Partly paid", Paid: "Paid" } as const;

type Filters = { from?: Date; until?: Date; group?: string; status?: string };
type Kind = {
  title: string;
  description: string;
  /** What the dates are of, if the report can be narrowed by them. */
  dates?: string;
  byGroup?: boolean;
  statuses?: Record<string, string>;
  allowed: (me: Member) => boolean;
  load: (event: Event, me: Member, filters: Filters) => Promise<Pick<Report, "columns" | "rows" | "totals"> & Partial<Report>>;
};

export const REPORTS = {
  summary: {
    title: "Summary",
    description: "What was pledged and collected in all.",
    allowed: (me) => visibleTotals(me) === "everyone",
    load: loadSummary,
  },
  contributors: {
    title: "Contributors",
    description: "Everyone, whether they were asked, and where they stand.",
    dates: "Added",
    byGroup: true,
    statuses: { none: "No pledge", ...PAID },
    allowed: (me) => !coversNobody(visiblePeople(me)),
    load: loadPeople,
  },
  pledges: {
    title: "Pledges",
    description: "What each person pledged first, pledges now, and has paid.",
    dates: "First pledged",
    byGroup: true,
    statuses: PAID,
    allowed: seesBalances,
    load: loadPledges,
  },
  payments: {
    title: "Payments",
    description: "Money received. Voided payments are listed but count for nothing.",
    dates: "Received",
    byGroup: true,
    statuses: { counted: "Counted", voided: "Voided" },
    allowed: (me) => visiblePayments(me) !== null,
    load: loadPayments,
  },
  owing: {
    title: "Who still owes",
    description: "Everyone whose pledge isn't fully paid, most first.",
    byGroup: true,
    allowed: seesBalances,
    load: loadOwing,
  },
} satisfies Record<string, Kind>;

export type ReportKey = keyof typeof REPORTS;
const kindOf = (key: ReportKey): Kind => REPORTS[key];

/** The reports this member may see. First check `see_reports`. */
export const reportsFor = (me: Member) => (Object.keys(REPORTS) as ReportKey[]).filter((key) => kindOf(key).allowed(me));

/**
 * The report asked for in the address, or the first one, with what it can be
 * narrowed by. Null if the member may see none.
 */
export async function loadReport(event: Event, me: Member, query: Query) {
  const keys = reportsFor(me);
  const key = keys.find((k) => k === query.report) ?? keys[0];
  if (!key) return null;
  const { title, description, dates, byGroup, statuses: all, load } = kindOf(key);
  // Where someone stands tells what they paid.
  const statuses = key === "contributors" && !seesBalances(me) ? undefined : all;

  const groups = byGroup && (key !== "payments" || seesPayers(me)) ? await listGroups(event.id) : [];
  const group = groups.find((g) => g.id === query.group)?.id;
  const status = statuses && typeof query.status === "string" && Object.hasOwn(statuses, query.status) ? query.status : undefined;
  const from = dates ? startOfDay(query.from) : undefined;
  const to = dates ? startOfDay(query.to) : undefined;

  const loaded = await load(event, me, { from, until: to && endOfDay(to), group, status });
  // Without any groups the column would only take room.
  const kept = loaded.columns.map(({ title }) => title !== "Group" || groups.length > 0);
  const keep = <T>(cells: T[]) => cells.filter((_, i) => kept[i]);
  const report: Report = {
    title,
    description,
    facts: [],
    ...loaded,
    columns: keep(loaded.columns),
    rows: loaded.rows.map(keep),
    totals: loaded.totals && keep(loaded.totals),
  };
  const chosen = { from: from && String(query.from), to: to && String(query.to), group, status };
  return { key, keys, report, dates, groups, statuses, chosen };
}

/** What the filters left, in words, for the top of a file. */
export function narrowedBy({ chosen, groups, statuses, dates }: NonNullable<Awaited<ReturnType<typeof loadReport>>>): string {
  return [
    chosen.from && `${dates} from ${chosen.from}`,
    chosen.to && `${chosen.from ? "to" : `${dates} until`} ${chosen.to}`,
    chosen.group && `Group: ${groups.find((g) => g.id === chosen.group)?.name}`,
    chosen.status && `Status: ${statuses?.[chosen.status]}`,
  ]
    .filter(Boolean)
    .join(", ");
}

const between = ({ from, until }: Filters) => (from || until ? { gte: from, lt: until } : undefined);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Everyone who fits the filters, by name. */
async function findPeople(where: Prisma.ContributorWhereInput, { group, status }: Filters, createdAt?: Prisma.DateTimeFilter) {
  const found = await prisma.contributor.findMany({
    where: { AND: [where, { createdAt, groupId: group }] },
    select: {
      id: true,
      name: true,
      phone: true,
      pledgeAmount: true,
      createdAt: true,
      inactiveAt: true,
      group: { select: { name: true } },
      collector: { select: { name: true, phone: true } },
      payments: { select: { amount: true, voidedAt: true } },
      _count: { select: { messages: { where: ASKED.some } } },
    },
  });
  return found
    .map(({ payments, phone, ...person }) => {
      const paid = sumPaid(payments);
      const standing = pledgeStatus(person.pledgeAmount, paid);
      return { ...person, phone: phone && formatPhone(phone), paid, standing, ...balanceOf(person.pledgeAmount, paid) };
    })
    .filter(({ owed, standing }) => {
      if (!status) return true;
      if (status === "owing") return owed > 0;
      return standing === { none: "No pledge", unpaid: "Not paid", partial: "Partial", paid: "Paid" }[status];
    })
    .sort((a, b) => compareNames(a.name, b.name));
}

async function loadPeople(event: Event, me: Member, filters: Filters) {
  const scope = visiblePeople(me);
  const withMoney = seesBalances(me);
  const withCollector = scope.contributors === "everyone" && scope.guests !== null;
  const people = await findPeople(contributorsIn(event.id, scope), filters, between(filters));
  return {
    columns: [
      text("Name"),
      text("Phone"),
      text("Group"),
      ...(withCollector ? [text("Collected by")] : []),
      text("Asked"),
      amount("Pledged"),
      ...(withMoney ? [amount("Paid"), amount("Still owed"), text("Status")] : []),
    ],
    rows: people.map((p) => [
      p.name,
      p.phone,
      p.group?.name ?? null,
      ...(withCollector ? [p.collector && memberName(p.collector)] : []),
      p._count.messages > 0 ? "Yes" : "No",
      p.pledgeAmount,
      ...(withMoney ? [p.paid, p.owed, `${STATUS_NAMES[p.standing]}${p.inactiveAt ? ", inactive" : ""}`] : []),
    ]),
    totals: [
      "Total",
      null,
      null,
      ...(withCollector ? [null] : []),
      null,
      sum(people.map((p) => p.pledgeAmount)),
      ...(withMoney ? [sum(people.map((p) => p.paid)), sum(people.map((p) => p.owed)), null] : []),
    ],
  };
}

/** Those on the contributors page whom this member may see. */
const contributorsOf = (eventId: string, me: Member): Prisma.ContributorWhereInput => ({
  AND: [contributorsIn(eventId, visiblePeople(me).contributors as ContributorScope), onList("contributors")],
});

async function loadPledges(event: Event, me: Member, filters: Filters) {
  const where = contributorsOf(event.id, me);
  const [found, activities] = await Promise.all([
    findPeople(where, filters),
    prisma.activity.findMany({
      where: {
        eventId: event.id,
        kind: { in: ["person_added", "pledge_changed", "pledge_by_link"] satisfies ActivityKind[] },
        contributor: where,
      },
      select: { contributorId: true, changes: true, createdAt: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ]);
  const first = new Map<string, { at: Date | null; pledged: number }>();
  for (const { contributorId, changes, createdAt } of activities) {
    const pledge = pledgeIn(changes);
    if (!pledge || first.has(contributorId!)) continue;
    // Pledged before the history was kept: then it only says what the pledge was.
    first.set(contributorId!, pledge.before > 0 ? { at: null, pledged: pledge.before } : { at: createdAt, pledged: pledge.after });
  }
  const people = found
    .filter((p) => p.pledgeAmount > 0 || first.has(p.id))
    .map((p) => {
      const start = first.get(p.id);
      return { ...p, at: start?.at ?? p.createdAt, start: start?.pledged ?? p.pledgeAmount };
    })
    .filter(({ at }) => (!filters.from || at >= filters.from) && (!filters.until || at < filters.until));
  return {
    facts: event.contributionDeadline ? [{ label: "Last day to contribute", value: formatDay(event.contributionDeadline) }] : [],
    columns: [
      text("Name"),
      text("Group"),
      { title: "First pledged", kind: "day" as const },
      amount("First pledge"),
      amount("Pledge now"),
      amount("Paid"),
      amount("Still owed"),
      text("Status"),
    ],
    rows: people.map((p) => [p.name, p.group?.name ?? null, p.at, p.start, p.pledgeAmount, p.paid, p.owed, STATUS_NAMES[p.standing]]),
    totals: [
      "Total",
      null,
      null,
      sum(people.map((p) => p.start)),
      sum(people.map((p) => p.pledgeAmount)),
      sum(people.map((p) => p.paid)),
      sum(people.map((p) => p.owed)),
      null,
    ],
  };
}

async function loadOwing(event: Event, me: Member, { group }: Filters) {
  const people = (await findPeople(contributorsOf(event.id, me), { group, status: "owing" })).sort((a, b) => b.owed - a.owed);
  return {
    facts: event.contributionDeadline ? [{ label: "Last day to contribute", value: formatDay(event.contributionDeadline) }] : [],
    columns: [text("Name"), text("Phone"), text("Group"), amount("Pledged"), amount("Paid"), amount("Still owed")],
    rows: people.map((p) => [p.name, p.phone, p.group?.name ?? null, p.pledgeAmount, p.paid, p.owed]),
    totals: ["Total", null, null, sum(people.map((p) => p.pledgeAmount)), sum(people.map((p) => p.paid)), sum(people.map((p) => p.owed))],
  };
}

async function loadPayments(event: Event, me: Member, filters: Filters) {
  const scope = visiblePayments(me)!;
  const withGroup = seesPayers(me);
  const payments = await prisma.payment.findMany({
    where: {
      eventId: event.id,
      contributor: { AND: [contributorsIn(event.id, scope), { groupId: filters.group }] },
      createdAt: between(filters),
      ...(filters.status && { voidedAt: filters.status === "voided" ? { not: null } : null }),
    },
    select: {
      amount: true,
      createdAt: true,
      voidedAt: true,
      voidReason: true,
      recordedBy: { select: { name: true, phone: true } },
      contributor: { select: { name: true, group: { select: { name: true } } } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return {
    columns: [
      { title: "Received", kind: "time" as const },
      text("From"),
      ...(withGroup ? [text("Group")] : []),
      amount("Amount"),
      text("Recorded by"),
      text("Status"),
    ],
    rows: payments.map((p) => [
      p.createdAt,
      p.contributor.name,
      ...(withGroup ? [p.contributor.group?.name ?? null] : []),
      p.amount,
      // Without a name it would be their phone number, which has its own permission.
      p.recordedBy ? (p.recordedBy.name ?? "A member") : null,
      p.voidedAt ? `Voided: ${p.voidReason}` : "Counted",
    ]),
    totals: ["Total without voided", null, ...(withGroup ? [null] : []), sumPaid(payments), null, null],
  };
}

async function loadSummary(event: Event, me: Member) {
  const [{ contributors, guests, totalPledged, totalReceived, totalOwed }, voided, byGroup, { budget }] = await Promise.all([
    listContributors(event.id, "everyone"),
    prisma.payment.aggregate({ where: { eventId: event.id, voidedAt: { not: null } }, _count: true, _sum: { amount: true } }),
    can(me, "see_group_totals") ? contributionsByGroup(event.id) : null,
    getDashboardFigures(event.id, me),
  ]);
  const row = (name: string, people: { pledgeAmount: number; paid: number; owed: number }[]): Cell[] => [
    name,
    people.length,
    sum(people.map((p) => p.pledgeAmount)),
    sum(people.map((p) => p.paid)),
    sum(people.map((p) => p.owed)),
  ];
  const standing = (status: ReturnType<typeof pledgeStatus>) =>
    contributors.filter((c) => pledgeStatus(c.pledgeAmount, c.paid) === status);
  const share = shareOfGoal(totalReceived, event.target);
  return {
    facts: [
      ...(event.target ? [{ label: "Goal", value: event.target }, { label: "Share of the goal collected", value: `${share}%` }] : []),
      { label: "Paid beyond pledges", value: sum(contributors.map((c) => c.extra)) },
      { label: "Guests who haven't pledged", value: String(guests) },
      { label: `Voided payments (${voided._count}), not counted`, value: voided._sum.amount ?? 0 },
      ...(budget ? [{ label: "Budget planned", value: budget.planned }, { label: "Budget spent", value: budget.spent }] : []),
      ...(budget?.money ? [{ label: "Collected and not spent", value: budget.money.inHand }] : []),
    ],
    columns: [text(""), { title: "People", kind: "count" as const }, amount("Pledged"), amount("Collected"), amount("Still owed")],
    rows: [
      row("Paid in full", standing("Paid")),
      row("Partly paid", standing("Partial")),
      row("Not paid", standing("Not paid")),
      ...(byGroup ?? []).map((g): Cell[] => [`Group: ${g.name}`, g.people, g.pledged, g.received, g.owed]),
    ],
    totals: ["Everyone", contributors.length, totalPledged, totalReceived, totalOwed],
  };
}
