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
import { SendButton } from "@/components/messages/message-dialog";
import { SmsNoteLine } from "@/components/messages/sms-note-line";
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
import { CONTRIBUTOR_COLUMNS } from "@/lib/contributor-sort";
import { requirePeopleView } from "@/lib/event-context";
import { waysToSend } from "@/lib/messages/channels";
import { smsNotes } from "@/lib/messages/status";
import { formatPlainAmount } from "@/lib/money";
import { readPeoplePage } from "@/lib/people-page";
import { can } from "@/lib/permissions";
import { findOwnLinkCode } from "@/lib/pledges";

type Props = PageProps<"/e/[slug]/contributors">;

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function ContributorsPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { event, me, scope: visible } = await requirePeopleView(slug, "contributors");
  const onlyOwn = visible !== "everyone";
  const canAdd = can(me, "add_contributors");
  const path = `/e/${event.slug}/contributors`;

  // Nothing about SMS shows until whoever runs myknot allows the event some.
  const hasMessages = event.smsLimit > 0 || event.emailLimit > 0;
  const ways = waysToSend(me, event);
  const canSend = ways.length > 0;

  const { people: contributors, total, matches, page, pageCount, ...view } = await readPeoplePage({
    eventId: event.id,
    me,
    visible,
    list: "contributors",
    path,
    columns: CONTRIBUTOR_COLUMNS,
    query: await searchParams,
  });
  const heading = (
    <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-4 sm:gap-x-4">
      <PageHeading
        title="Contributors"
        description={onlyOwn ? "Your people's pledges." : "Everyone's pledges."}
      />
      <div className="flex flex-wrap gap-2">
        {can(me, "share_pledge_link") && (
          <MyLinkDialog slug={event.slug} eventName={event.name} code={await findOwnLinkCode(event.id, me.userId)} />
        )}
        {canSend && <SendButton slug={event.slug} ways={ways} />}
        {canAdd && <AddContributorButton slug={event.slug} groups={view.groups} />}
      </div>
    </div>
  );

  const { filter, isMine, search, pageSize, sort, sorting, listPath, collectedBy, moveTo, seesMoney } = view;
  const hasActions = view.hasActions || canSend;
  const sms = hasMessages ? await smsNotes(event.id, contributors.map((c) => c.id)) : null;
  const showsCollector = collectedBy !== null;

  return (
    <>
      {heading}

      {total === 0 && !view.narrowed && (!filter || isMine) ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <HandCoins className="size-6 text-muted-foreground" />
            </div>
            <h2 className="font-medium">{isMine ? "None of your people have pledged yet" : "No contributors yet"}</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              {isMine
                ? "They show here once they pledge or pay. Send them your link, or add the people you want to ask under Guests."
                : canAdd
                  ? "People show here once they pledge or pay. Add those you still want to ask under Guests."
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
                {(search || view.narrowed) && `${matches} of `}
                {total} {total === 1 ? "person" : "people"} · Amounts in TZS
              </CardDescription>
            </div>
            <div className="flex w-full flex-wrap gap-2 lg:w-auto">
              {collectedBy && <ListFilter label="Collected by" {...collectedBy} />}
              {view.byGroup && <ListFilter label="Group" {...view.byGroup} />}
              <ListFilter label="Status" {...view.byState} />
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
                    {seesMoney && (
                      <span className="block lg:hidden">
                        {view.sortsBalance ? <SortHeading {...sorting} by="balance" title="Balance" /> : "Balance"}
                      </span>
                    )}
                  </TableHead>
                  {seesMoney && (
                    <>
                      <TableHead className="hidden text-right lg:table-cell">Paid</TableHead>
                      <TableHead className="hidden text-right lg:table-cell" aria-sort={ariaSort(sort, "balance")}>
                        {view.sortsBalance ? <SortHeading {...sorting} by="balance" title="Balance" /> : "Balance"}
                      </TableHead>
                      <TableHead className="hidden lg:table-cell">Status</TableHead>
                    </>
                  )}
                  {hasActions && (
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
                      {search ? `No one matches “${search}”${view.narrowed ? " here" : ""}.` : "Nobody here right now."}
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
                      <SmsNoteLine note={sms?.get(c.id)?.note} />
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
                      {c.money && <PaidUnderPledge pledged={c.pledgeAmount} money={c.money} />}
                    </TableCell>
                    {seesMoney && <PaidCells pledged={c.pledgeAmount} money={c.money} />}
                    {hasActions && (
                      <TableCell>
                        <ContributorActions
                          slug={event.slug}
                          list="contributors"
                          contributor={c}
                          may={c.may}
                          collectors={moveTo}
                          groups={view.groups}
                          messaging={
                            canSend && !c.inactiveAt && c.collectorId === me.userId
                              ? { ways, noReminders: sms?.get(c.id)?.noReminders ?? false }
                              : undefined
                          }
                        />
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

type Money = Awaited<ReturnType<typeof readPeoplePage>>["people"][number]["money"];

/** What someone paid and still owes, in columns. Dashes for a person whose payments aren't the member's to see. */
function PaidCells({ pledged, money }: { pledged: number; money: Money }) {
  const nothing = <span className="text-muted-foreground">—</span>;
  return (
    <>
      <TableCell className="hidden text-right tabular-nums lg:table-cell">
        {money && money.paid > 0 ? formatPlainAmount(money.paid) : nothing}
      </TableCell>
      <TableCell className="hidden text-right tabular-nums lg:table-cell">
        {money && money.owed > 0 ? (
          <span className="font-semibold">{formatPlainAmount(money.owed)}</span>
        ) : money && money.extra > 0 ? (
          <span className="text-muted-foreground">{formatPlainAmount(money.extra)} extra</span>
        ) : (
          nothing
        )}
      </TableCell>
      <TableCell className="hidden lg:table-cell">
        {money ? <PledgeProgress pledged={pledged} paid={money.paid} owed={money.owed} /> : nothing}
      </TableCell>
    </>
  );
}

/** The same under the pledge, on small screens. */
function PaidUnderPledge({ pledged, money: { paid, owed, extra } }: { pledged: number; money: NonNullable<Money> }) {
  return (
    <>
      {paid > 0 && <span className="block text-muted-foreground lg:hidden">{formatPlainAmount(paid)} paid</span>}
      {owed > 0 && <span className="block text-muted-foreground lg:hidden">{formatPlainAmount(owed)} balance</span>}
      {extra > 0 && <span className="block text-muted-foreground lg:hidden">{formatPlainAmount(extra)} extra</span>}
      <span className="mt-1.5 flex justify-end lg:hidden">
        <PledgeProgress pledged={pledged} paid={paid} owed={owed} />
      </span>
    </>
  );
}
