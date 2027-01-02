import { cacheLife, cacheTag } from "next/cache";
import { CONTRIBUTIONS_LIFE, contributionsTag } from "@/lib/contribution-cache";
import type { Prisma } from "@/lib/generated/prisma/client";
import { contributorsIn, onList, type ContributorScope, type PeopleList, type PeopleScope } from "@/lib/contributor-access";
import { sortContributors, type ContributorSort } from "@/lib/contributor-sort";
import { NO_GROUP, type Narrowing, type PeopleState } from "@/lib/contributor-views";
import { startOfWeek } from "@/lib/dates";
import type { ListParams } from "@/lib/list-params";
import { balanceOf, pledgeStatus, sumPaid, type PledgeStatus } from "@/lib/payments";
import { normalizePhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

/** What a list needs to know about each contributor, newest first. */
const ROWS = {
  select: {
    id: true,
    name: true,
    phone: true,
    email: true,
    pledgeAmount: true,
    collectorId: true,
    language: true,
    groupId: true,
    inactiveAt: true,
    collector: { select: { name: true, phone: true } },
    payments: { select: { amount: true, voidedAt: true, createdAt: true } },
  },
  orderBy: [{ createdAt: "desc" }, { id: "desc" }],
} satisfies Prisma.ContributorFindManyArgs;

function withBalance({ payments, ...person }: Prisma.ContributorGetPayload<{ select: typeof ROWS.select }>) {
  const paid = sumPaid(payments);
  return { ...person, paid, ...balanceOf(person.pledgeAmount, paid) };
}

/**
 * All the event's contributors in scope, newest first, with what each has paid
 * and still owes, and their totals. Guests are only counted. Get the scope from
 * `visibleTotals`.
 */
export async function listContributors(eventId: string, scope: ContributorScope) {
  "use cache";
  cacheTag(contributionsTag(eventId));
  cacheLife(CONTRIBUTIONS_LIFE);
  const inScope = contributorsIn(eventId, scope);
  const [rows, guests] = await Promise.all([
    prisma.contributor.findMany({ where: { AND: [inScope, onList("contributors")] }, ...ROWS }),
    prisma.contributor.count({ where: { AND: [inScope, onList("guests")] } }),
  ]);
  const contributors = rows.map(withBalance);
  const weekStart = startOfWeek(new Date());

  const total = (amountOf: (c: (typeof contributors)[number]) => number) =>
    contributors.reduce((sum, c) => sum + amountOf(c), 0);
  return {
    contributors,
    guests,
    totalPledged: total((c) => c.pledgeAmount),
    totalReceived: total((c) => c.paid),
    // Not pledged minus received: one person's extra must not hide what another owes.
    totalOwed: total((c) => c.owed),
    receivedThisWeek: sumPaid(rows.flatMap((c) => c.payments).filter((p) => p.createdAt >= weekStart)),
    pledgedBy: contributors.filter((c) => c.pledgeAmount > 0).length,
    owedBy: contributors.filter((c) => c.owed > 0).length,
  };
}

/**
 * One page of the event's people in scope, newest first or in the order asked
 * for: those on one list, or on both if none is named. `matches` counts those
 * found by the search and the narrowing, and `total` everyone there. A page past the end becomes
 * the last one. Get the scope from lib/contributor-access.ts.
 */
export async function pageOfContributors(
  eventId: string,
  scope: ContributorScope | PeopleScope,
  { search, page, pageSize }: ListParams,
  sort: ContributorSort | null = null,
  list?: PeopleList,
  narrowing: Narrowing = {},
) {
  // Messages are sent outside the app, which can't empty the cache.
  const fresh = narrowing.state === "invited" || narrowing.state === "uninvited" || narrowing.state === "quiet";
  return (fresh ? readPage : readCachedPage)(eventId, scope, { search, page, pageSize }, sort, list, narrowing);
}

async function readCachedPage(...asked: Parameters<typeof readPage>) {
  "use cache";
  cacheTag(contributionsTag(asked[0]));
  cacheLife(CONTRIBUTIONS_LIFE);
  return readPage(...asked);
}

/** Whether someone was asked to pledge. A message that failed or was cancelled never reached them. */
export const ASKED: Prisma.MessageListRelationFilter = {
  some: { step: { not: null }, isTest: false, status: { notIn: ["FAILED", "CANCELLED"] } },
};

/** The database filter for a state. What someone paid is added up later: see `PAID_STATES`. */
function inState(state: PeopleState | undefined): Prisma.ContributorWhereInput {
  switch (state) {
    case "invited":
      return { messages: ASKED };
    case "uninvited":
      return { NOT: { messages: ASKED }, noRemindersAt: null };
    case "quiet":
      return { noRemindersAt: { not: null } };
    default:
      return {};
  }
}

const PAID_STATES: Partial<Record<PeopleState, PledgeStatus[]>> = {
  owing: ["Not paid", "Partial"],
  unpaid: ["Not paid"],
  partial: ["Partial"],
  paid: ["Paid"],
};

async function readPage(
  eventId: string,
  scope: ContributorScope | PeopleScope,
  { search, page, pageSize }: ListParams,
  sort: ContributorSort | null,
  list: PeopleList | undefined,
  { group, state }: Narrowing,
) {
  const people = { AND: [contributorsIn(eventId, scope), list ? onList(list) : {}] };
  // Without a list someone is looked for, to record money that still came from them.
  const inScope = { AND: [people, list ? { inactiveAt: state === "inactive" ? { not: null } : null } : {}] };
  const inGroup = group === undefined ? {} : { groupId: group === NO_GROUP ? null : group };
  const where = { AND: [inScope, contributorMatching(search), inGroup, inState(state)] };
  const paidState = state && PAID_STATES[state];
  const all =
    sort || paidState
      ? (await prisma.contributor.findMany({ where, ...ROWS }))
          .map(withBalance)
          .filter((c) => !paidState || paidState.includes(pledgeStatus(c.pledgeAmount, c.paid)))
      : null;
  const [total, matches] = await Promise.all([
    prisma.contributor.count({ where: inScope }),
    all ? all.length : prisma.contributor.count({ where }),
  ]);
  const pageCount = Math.max(1, Math.ceil(matches / pageSize));
  const shown = Math.min(page, pageCount);
  const skip = (shown - 1) * pageSize;
  // A balance is calculated, never stored, so the database can't sort by it.
  const contributors = all
    ? (sort ? sortContributors(all, sort) : all).slice(skip, skip + pageSize)
    : (await prisma.contributor.findMany({ where, ...ROWS, skip, take: pageSize })).map(withBalance);
  return { contributors, total, matches, page: shown, pageCount };
}

/** Text holding what was typed, whatever its case. % and _ are wildcards to the database, not text. */
function holds(text: string) {
  return { contains: text.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
}

/** Finds names holding every word typed, in any order. */
export function nameMatching(search: string): Prisma.ContributorWhereInput {
  return { AND: search.split(" ").filter(Boolean).map((word) => ({ name: holds(word) })) };
}

/** The same, or phones holding the digits typed. */
export function contributorMatching(search: string): Prisma.ContributorWhereInput {
  const byName = nameMatching(search);
  // Part of a number can't be normalized like a whole one. Dropping its leading
  // zero is enough for "0712 345" to find +255712345678.
  const digits = /^[+\d\s().-]+$/.test(search)
    ? (normalizePhone(search) ?? search).replace(/\D/g, "").replace(/^0+/, "")
    : "";
  return digits ? { OR: [byName, { phone: { contains: digits } }] } : byName;
}
