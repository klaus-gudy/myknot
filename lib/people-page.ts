import { findCollector, listCollectors, memberName } from "@/lib/collectors";
import {
  covers,
  coversAll,
  deletablePeople,
  editablePeople,
  movablePeople,
  payablePeople,
  visiblePayments,
  type ContributorScope,
  type PeopleList,
} from "@/lib/contributor-access";
import type { CONTRIBUTOR_COLUMNS } from "@/lib/contributor-sort";
import { NOT_ASSIGNED, NO_GROUP, STATES, contributorsHref, readCollector, readState, type Narrowing } from "@/lib/contributor-views";
import { pageOfContributors } from "@/lib/contributors";
import { listGroups } from "@/lib/groups";
import { listHref, readListParams } from "@/lib/list-params";
import { readSort, sortedHref } from "@/lib/list-sort";
import { pledgeStanding } from "@/lib/payment-list";
import { formatPhone } from "@/lib/phone";

/**
 * What the Contributors and Guests pages share: whose people are shown, the
 * search, order and page asked for in the address, the people found, and what the
 * member may do with each. Get `visible` from `requirePeopleView`.
 */
export async function readPeoplePage({
  eventId,
  me,
  visible,
  list,
  path,
  columns,
  query,
}: {
  eventId: string;
  me: Parameters<typeof visiblePayments>[0];
  visible: ContributorScope;
  list: PeopleList;
  path: string;
  columns: readonly (typeof CONTRIBUTOR_COLUMNS)[number][];
  query: Record<string, string | string[] | undefined>;
}) {
  // Those who see everyone choose whose people to look at. Collectors have only their own.
  const showsCollector = visible === "everyone";
  const askedMember = showsCollector ? readCollector(query) : undefined;
  const filter = askedMember ? await findCollector(eventId, askedMember) : null;
  const member = filter ? askedMember : undefined;
  const scope = filter?.scope ?? visible;
  const seesPaid = visiblePayments(me);
  // Narrowed or put in order by what they paid, people would tell it.
  const knowsPaid = coversAll(seesPaid, scope);
  const groups = await listGroups(eventId);
  const askedState = readState(query, list);
  const narrowing: Narrowing = {
    group: query.group === NO_GROUP || groups.some((g) => g.id === query.group) ? String(query.group) : undefined,
    state: list === "contributors" && askedState !== "inactive" && !knowsPaid ? undefined : askedState,
  };
  const unsortedPath = contributorsHref(path, member, narrowing);
  const askedSort = readSort(query, columns);
  const sort = askedSort?.by === "balance" && !knowsPaid ? null : askedSort;

  const { search, page: asked, pageSize } = readListParams(query);
  const canMove = movablePeople(me)[list] !== null;
  const may = { edit: editablePeople(me)[list], delete: deletablePeople(me)[list], record: payablePeople(me)[list] };
  const [{ contributors, ...found }, collectors] = await Promise.all([
    pageOfContributors(eventId, scope, { search, page: asked, pageSize }, sort, list, narrowing),
    canMove || showsCollector ? listCollectors(eventId, list) : [],
  ]);

  // Someone who may no longer collect can still have people, and be chosen from the dashboard.
  const choosable =
    filter && member && member !== NOT_ASSIGNED && !collectors.some((c) => c.userId === member)
      ? [...collectors, { userId: member, name: filter.name }]
      : collectors;
  const hrefOf = (to: string | undefined, narrowed: Narrowing) =>
    listHref(sortedHref(contributorsHref(path, to, narrowed), sort), { search, page: 1, pageSize });
  const choice = (value: string, label: string, to?: string) => ({ value, label, href: hrefOf(to, narrowing) });
  const groupChoice = (label: string, group?: string) => ({
    value: group ?? "any",
    label,
    href: hrefOf(member, { ...narrowing, group }),
  });
  const stateChoice = (label: string, state?: Narrowing["state"]) => ({
    value: state ?? "any",
    label,
    href: hrefOf(member, { ...narrowing, state }),
  });
  const states = (Object.entries(STATES[list]) as [NonNullable<Narrowing["state"]>, string][]).filter(
    ([state]) => list === "guests" || state === "inactive" || knowsPaid,
  );

  return {
    ...found,
    people: contributors.map(({ collector, paid, owed, extra, ...c }) => ({
      ...c,
      phone: c.phone && formatPhone(c.phone),
      /** Null for those who may not see what this person paid. */
      money: covers(seesPaid, c) ? { paid, owed, extra, standing: pledgeStanding(c.pledgeAmount, paid) } : null,
      may: { edit: covers(may.edit, c), delete: covers(may.delete, c), record: covers(may.record, c) },
      collectorName: collector ? memberName(collector) : "Not assigned",
    })),
    scope,
    filter,
    isMine: scope !== "everyone" && scope.collectorId === me.userId,
    search,
    pageSize,
    sort,
    unsortedPath,
    listPath: sortedHref(unsortedPath, sort),
    sorting: { path: unsortedPath, sort, search, pageSize },
    seesMoney: seesPaid !== null,
    sortsBalance: knowsPaid,
    hasActions: canMove || Object.values(may).some(Boolean),
    /** The members a person can be moved to, for those who may move people. */
    moveTo: canMove ? collectors : undefined,
    groups: groups.map(({ id, name }) => ({ id, name })),
    narrowed: narrowing.group !== undefined || narrowing.state !== undefined,
    /** Null while the event has no groups. */
    byGroup:
      groups.length > 0
        ? {
            value: narrowing.group ?? "any",
            choices: [groupChoice("Any group"), ...groups.map((g) => groupChoice(g.name, g.id)), groupChoice("No group", NO_GROUP)],
          }
        : null,
    byState: {
      value: narrowing.state ?? "any",
      choices: [stateChoice("Any status"), ...states.map(([state, label]) => stateChoice(label, state))],
    },
    /** The "Collected by" filter. Null for those who see only their own people. */
    collectedBy: showsCollector
      ? {
          value: member ?? "anyone",
          choices: [
            choice("anyone", "Collected by anyone"),
            ...(choosable.some((c) => c.userId === me.userId) ? [choice(me.userId, "My people", me.userId)] : []),
            ...choosable.filter((c) => c.userId !== me.userId).map(({ userId, name }) => choice(userId, name, userId)),
            choice(NOT_ASSIGNED, "Not assigned", NOT_ASSIGNED),
          ],
        }
      : null,
  };
}
