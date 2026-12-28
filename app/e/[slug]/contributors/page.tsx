import { HandCoins } from "lucide-react";
import { MyLinkDialog } from "@/components/pledges/my-link-dialog";
import { LinkTabs } from "@/components/link-tabs";
import { buttonVariants } from "@/components/ui/button";
import { ImportDialog } from "@/components/contributors/import-dialog";
import { AddContributorDialog } from "@/components/contributors/add-contributor-dialog";
import { CollectorFilter } from "@/components/contributors/collector-filter";
import { ContributorActions } from "@/components/contributors/contributor-actions";
import { SortHeading, ariaSort } from "@/components/contributors/sort-heading";
import { PledgeProgress } from "@/components/contributors/status-badge";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { ListFooter } from "@/components/list-footer";
import { ListSearch } from "@/components/list-search";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { findCollector, listCollectors, memberName } from "@/lib/collectors";
import { editableContributors } from "@/lib/contributor-access";
import { readContributorSort, sortedHref } from "@/lib/contributor-sort";
import { NOT_ASSIGNED, contributorTabs, contributorViewHref, readContributorView } from "@/lib/contributor-views";
import { pageOfContributors } from "@/lib/contributors";
import { requireContributorView } from "@/lib/event-context";
import { readListParams } from "@/lib/list-params";
import { formatPlainAmount } from "@/lib/money";
import { pledgeStanding } from "@/lib/payment-list";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";
import { findOwnLinkCode } from "@/lib/pledges";

type Props = PageProps<"/e/[slug]/contributors">;

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function ContributorsPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { event, me, scope: visible } = await requireContributorView(slug);
  const query = await searchParams;
  const onlyOwn = visible !== "everyone";
  const editable = editableContributors(me);
  const path = `/e/${event.slug}/contributors`;

  const collects = can(me, "collect_contributions");
  const heading = (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <PageHeading
        title="Contributors"
        description={
          onlyOwn
            ? "The people you collect from, and what they've pledged and paid."
            : "People supporting this event and what they've pledged and paid."
        }
      />
      <div className="flex flex-wrap gap-2">
        {collects && (
          <MyLinkDialog slug={event.slug} eventName={event.name} code={await findOwnLinkCode(event.id, me.userId)} />
        )}
        {editable && <ImportDialog slug={event.slug} />}
        {editable && <AddContributorDialog slug={event.slug} />}
      </div>
    </div>
  );

  // Those who see everyone choose between tabs. Collectors have only their own.
  const view = onlyOwn ? null : readContributorView(query, me);
  const choices = contributorTabs(path, me);
  const tabs = view && choices.length > 1 && <LinkTabs label="Contributors" current={view.tab} tabs={choices} />;

  const filter = view?.member !== undefined ? await findCollector(event.id, view.member) : null;
  const scope = !view ? visible : view.tab === "mine" ? { collectorId: me.userId } : (filter?.scope ?? "everyone");
  const showsCollector = view?.tab === "everyone";
  const unsortedPath = view
    ? contributorViewHref(path, { tab: view.tab, member: filter ? view.member : undefined })
    : path;
  const sort = readContributorSort(query);
  const listPath = sortedHref(unsortedPath, sort);

  const { search, page: asked, pageSize } = readListParams(query);
  const canRecord = can(me, "handle_contribution");
  const [found, collectors] = await Promise.all([
    pageOfContributors(event.id, scope, { search, page: asked, pageSize }, sort),
    canRecord || showsCollector ? listCollectors(event.id) : [],
  ]);
  const { total, matches, page, pageCount } = found;
  const contributors = found.contributors.map(({ collector, ...c }) => ({
    ...c,
    phone: c.phone && formatPhone(c.phone),
    standing: pledgeStanding(c.pledgeAmount, c.paid),
    collectorName: collector ? memberName(collector) : "Not assigned",
  }));
  // Someone who may no longer collect can still have people, and be chosen from the dashboard.
  const choosable =
    filter && view?.member && view.member !== NOT_ASSIGNED && !collectors.some((c) => c.userId === view.member)
      ? [...collectors, { userId: view.member, name: filter.name }]
      : collectors;
  const sorting = { path: unsortedPath, sort, search, pageSize };
  const isMine = scope !== "everyone" && scope.collectorId === me.userId;

  return (
    <>
      {heading}
      {tabs}

      {total === 0 && !filter ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <HandCoins className="size-6 text-muted-foreground" />
            </div>
            <h2 className="font-medium">{isMine ? "No people of your own yet" : "No contributors yet"}</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              {isMine
                ? "Send your people your link to pledge themselves, import a list you have, or add them one by one."
                : editable
                  ? "Add the people supporting this event and what each of them has promised."
                  : "Contributors will show here once members add them."}
            </p>
            {view && scope !== "everyone" && (
              <EventLink
                href={contributorViewHref(path, { tab: "everyone" })}
                className={buttonVariants({ variant: "outline" })}
              >
                See everyone
              </EventLink>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="wrap-anywhere">
                {filter ? filter.title : isMine ? "Your people" : "All contributors"}
              </CardTitle>
              <CardDescription aria-live="polite">
                {search && `${matches} of `}
                {total} {total === 1 ? "person" : "people"} · Amounts in TZS
              </CardDescription>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              {showsCollector && (
                <CollectorFilter
                  path={path}
                  member={filter ? view.member : undefined}
                  collectors={choosable}
                  sort={sort}
                  search={search}
                  pageSize={pageSize}
                />
              )}
              <ListSearch key={unsortedPath} path={listPath} search={search} pageSize={pageSize} label="Search name or phone" />
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead aria-sort={ariaSort(sort, "name")}>
                    <SortHeading {...sorting} by="name" title="Name" />
                  </TableHead>
                  <TableHead className="hidden sm:table-cell">Phone</TableHead>
                  {showsCollector && <TableHead className="hidden xl:table-cell">Collected by</TableHead>}
                  <TableHead className="text-right" aria-sort={ariaSort(sort, "pledged")}>
                    <SortHeading {...sorting} by="pledged" title="Pledged" />
                    {/* The balance sits under the pledge there, and so does its heading. */}
                    <span className="block lg:hidden">
                      <SortHeading {...sorting} by="balance" title="Balance" />
                    </span>
                  </TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Paid</TableHead>
                  <TableHead className="hidden text-right lg:table-cell" aria-sort={ariaSort(sort, "balance")}>
                    <SortHeading {...sorting} by="balance" title="Balance" />
                  </TableHead>
                  <TableHead className="hidden lg:table-cell">Status</TableHead>
                  {editable && (
                    <TableHead className="w-0">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {contributors.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="py-10 text-center wrap-anywhere whitespace-normal text-muted-foreground">
                      {search ? `No one matches “${search}”.` : "Nobody here right now."}
                    </TableCell>
                  </TableRow>
                )}
                {contributors.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium wrap-anywhere whitespace-normal">
                      <EventLink
                        href={`${path}/${c.id}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {c.name}
                      </EventLink>
                      {/* On phones the number sits under the name, so the pledge and menu fit. */}
                      {c.phone && (
                        <span className="block font-normal whitespace-nowrap text-muted-foreground tabular-nums sm:hidden">
                          {c.phone}
                        </span>
                      )}
                      {showsCollector && (
                        <span className="block font-normal text-muted-foreground xl:hidden">{c.collectorName}</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">
                      {c.phone ?? "—"}
                    </TableCell>
                    {showsCollector && (
                      <TableCell className="hidden wrap-anywhere whitespace-normal text-muted-foreground xl:table-cell">
                        {c.collectorName}
                      </TableCell>
                    )}
                    <TableCell className="text-right tabular-nums">
                      {c.pledgeAmount > 0 ? (
                        formatPlainAmount(c.pledgeAmount)
                      ) : (
                        <span className="text-muted-foreground">Not yet</span>
                      )}
                      {/* Without room for every column, the rest sits under the pledge. */}
                      {c.paid > 0 && (
                        <span className="block text-muted-foreground lg:hidden">{formatPlainAmount(c.paid)} paid</span>
                      )}
                      {c.owed > 0 && (
                        <span className="block text-muted-foreground lg:hidden">{formatPlainAmount(c.owed)} balance</span>
                      )}
                      {c.extra > 0 && (
                        <span className="block text-muted-foreground lg:hidden">{formatPlainAmount(c.extra)} extra</span>
                      )}
                      <span className="mt-1.5 flex justify-end lg:hidden">
                        <PledgeProgress pledged={c.pledgeAmount} paid={c.paid} owed={c.owed} />
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums lg:table-cell">
                      {c.paid > 0 ? formatPlainAmount(c.paid) : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums lg:table-cell">
                      {c.owed > 0 ? (
                        <span className="font-semibold">{formatPlainAmount(c.owed)}</span>
                      ) : (
                        <span className="text-muted-foreground">
                          {c.extra > 0 ? `${formatPlainAmount(c.extra)} extra` : "—"}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <PledgeProgress pledged={c.pledgeAmount} paid={c.paid} owed={c.owed} />
                    </TableCell>
                    {editable && (
                      <TableCell>
                        {(editable === "everyone" || c.collectorId === editable.collectorId) && (
                          <ContributorActions slug={event.slug} contributor={c} collectors={canRecord ? collectors : undefined} canRecord={canRecord} />
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <ListFooter
              path={listPath}
              search={search}
              page={page}
              pageSize={pageSize}
              pageCount={pageCount}
              matches={matches}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}
