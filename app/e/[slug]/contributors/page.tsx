import { HandCoins } from "lucide-react";
import { MyLinkDialog } from "@/components/pledges/my-link-dialog";
import { buttonVariants } from "@/components/ui/button";
import { AddContributorButton } from "@/components/contributors/add-contributor-button";
import { ContributorActions } from "@/components/contributors/contributor-actions";
import { PledgeProgress } from "@/components/contributors/status-badge";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { ListFilter } from "@/components/list-filter";
import { ListFooter } from "@/components/list-footer";
import { ListSearch } from "@/components/list-search";
import { SortHeading, ariaSort } from "@/components/sort-heading";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { editableContributors } from "@/lib/contributor-access";
import { CONTRIBUTOR_COLUMNS } from "@/lib/contributor-sort";
import { requireContributorView } from "@/lib/event-context";
import { formatPlainAmount } from "@/lib/money";
import { readPeoplePage } from "@/lib/people-page";
import { can } from "@/lib/permissions";
import { findOwnLinkCode } from "@/lib/pledges";

type Props = PageProps<"/e/[slug]/contributors">;

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function ContributorsPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { event, me, scope: visible } = await requireContributorView(slug);
  const onlyOwn = visible !== "everyone";
  const editable = editableContributors(me);
  const path = `/e/${event.slug}/contributors`;

  const collects = can(me, "collect_contributions");
  const heading = (
    <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-4 sm:gap-x-4">
      <PageHeading
        title="Contributors"
        description={onlyOwn ? "Your people's pledges." : "Everyone's pledges."}
      />
      <div className="flex flex-wrap gap-2">
        {collects && (
          <MyLinkDialog slug={event.slug} eventName={event.name} code={await findOwnLinkCode(event.id, me.userId)} />
        )}
        {editable && <AddContributorButton slug={event.slug} />}
      </div>
    </div>
  );

  const { people: contributors, total, matches, page, pageCount, ...view } = await readPeoplePage({
    eventId: event.id,
    me,
    visible,
    list: "contributors",
    path,
    columns: CONTRIBUTOR_COLUMNS,
    query: await searchParams,
  });
  const { filter, isMine, search, pageSize, sort, sorting, listPath, collectedBy, moveTo, canRecord } = view;
  const showsCollector = collectedBy !== null;

  return (
    <>
      {heading}

      {total === 0 && (!filter || isMine) ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <HandCoins className="size-6 text-muted-foreground" />
            </div>
            <h2 className="font-medium">{isMine ? "None of your people have pledged yet" : "No contributors yet"}</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              {isMine
                ? "They show here once they pledge or pay. Send them your link, or add the people you want to ask on Leads."
                : editable
                  ? "People show here once they pledge or pay. Add those you still want to ask on Leads."
                  : "People show here once they pledge or pay."}
            </p>
            {filter && (
              <EventLink
                href={path}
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
                {isMine ? "Your people" : (filter?.title ?? "All contributors")}
              </CardTitle>
              <CardDescription aria-live="polite">
                {search && `${matches} of `}
                {total} {total === 1 ? "person" : "people"} · Amounts in TZS
              </CardDescription>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              {collectedBy && <ListFilter label="Collected by" {...collectedBy} />}
              <ListSearch key={view.unsortedPath} path={listPath} search={search} pageSize={pageSize} label="Search name or phone" />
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
                          <ContributorActions slug={event.slug} contributor={c} collectors={moveTo} canRecord={canRecord} />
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
