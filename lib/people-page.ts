import { findCollector, listCollectors, memberName } from "@/lib/collectors";
import type { ContributorScope, PeopleList } from "@/lib/contributor-access";
import type { CONTRIBUTOR_COLUMNS } from "@/lib/contributor-sort";
import { NOT_ASSIGNED, contributorsHref, readCollector } from "@/lib/contributor-views";
import { pageOfContributors } from "@/lib/contributors";
import { listHref, readListParams } from "@/lib/list-params";
import { readSort, sortedHref } from "@/lib/list-sort";
import { pledgeStanding } from "@/lib/payment-list";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";

/**
 * What the Contributors and Leads pages share: whose people are shown, the
 * search, order and page asked for in the address, and the people found. Get
 * `visible` from `requireContributorView`.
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
  me: Parameters<typeof can>[0] & { userId: string };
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
  const unsortedPath = contributorsHref(path, member);
  const sort = readSort(query, columns);

  const { search, page: asked, pageSize } = readListParams(query);
  const canRecord = can(me, "handle_contribution");
  const [{ contributors, ...found }, collectors] = await Promise.all([
    pageOfContributors(eventId, scope, { search, page: asked, pageSize }, sort, list),
    canRecord || showsCollector ? listCollectors(eventId) : [],
  ]);

  // Someone who may no longer collect can still have people, and be chosen from the dashboard.
  const choosable =
    filter && member && member !== NOT_ASSIGNED && !collectors.some((c) => c.userId === member)
      ? [...collectors, { userId: member, name: filter.name }]
      : collectors;
  const choice = (value: string, label: string, to?: string) => ({
    value,
    label,
    href: listHref(sortedHref(contributorsHref(path, to), sort), { search, page: 1, pageSize }),
  });

  return {
    ...found,
    people: contributors.map(({ collector, ...c }) => ({
      ...c,
      phone: c.phone && formatPhone(c.phone),
      standing: pledgeStanding(c.pledgeAmount, c.paid),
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
    canRecord,
    /** The members a person can be moved to, for those who may move people. */
    moveTo: canRecord ? collectors : undefined,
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
