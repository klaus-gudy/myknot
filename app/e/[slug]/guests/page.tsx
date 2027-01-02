import { UserRoundSearch } from "lucide-react";
import { AddGuestsMenu } from "@/components/contributors/add-guests-menu";
import { ContributorActions } from "@/components/contributors/contributor-actions";
import { ChosenGuestsBar, GuestCheckbox, PageOfGuestsCheckbox } from "@/components/contributors/guest-selection";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { ListFilter } from "@/components/list-filter";
import { ListFooter } from "@/components/list-footer";
import { ListSearch } from "@/components/list-search";
import { SmsNoteLine } from "@/components/messages/sms-note-line";
import { InviteButton } from "@/components/messages/message-dialog";
import { MyLinkDialog } from "@/components/pledges/my-link-dialog";
import { SortHeading, ariaSort } from "@/components/sort-heading";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { coversAll, visiblePeople } from "@/lib/contributor-access";
import { listContributors } from "@/lib/contributors";
import { requirePeopleView } from "@/lib/event-context";
import { waysToInvite } from "@/lib/messages/channels";
import { smsAreStuck, smsNotes } from "@/lib/messages/status";
import { readPeoplePage } from "@/lib/people-page";
import { can } from "@/lib/permissions";
import { findOwnLinkCode } from "@/lib/pledges";

type Props = PageProps<"/e/[slug]/guests">;

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

/** People who haven't pledged or paid. Those who have are on Contributors: see `onList`. */
export default async function GuestsPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { event, me, scope: visible } = await requirePeopleView(slug, "guests");
  const canAdd = can(me, "add_guests");
  const canImport = can(me, "import_people");
  const path = `/e/${event.slug}/guests`;

  const { people: guests, total, matches, page, pageCount, ...view } = await readPeoplePage({
    eventId: event.id,
    me,
    visible,
    list: "guests",
    path,
    columns: ["name"],
    query: await searchParams,
  });
  const { scope, filter, isMine, search, pageSize, sort, sorting, listPath, collectedBy, moveTo, hasActions } = view;
  // With nobody left to ask, either everyone pledged or nobody was added yet. Said only to those who may see who pledged.
  const allPledged =
    total === 0 &&
    !view.narrowed &&
    coversAll(visiblePeople(me).contributors, scope) &&
    (await listContributors(event.id, scope)).contributors.length > 0;

  // SMS is one of them only once whoever runs myknot allows the event some.
  const ways = waysToInvite(me, event);
  const canInvite = ways.length > 0;
  // Everyone invites only their own guests, in their own name.
  const mine = canInvite ? guests.filter((c) => c.collectorId === me.userId && !c.inactiveAt).map((c) => c.id) : [];
  const [sms, stuck] = await Promise.all([
    smsNotes(event.id, guests.map((c) => c.id)),
    (ways.includes("SMS") || ways.includes("EMAIL")) && smsAreStuck(event.id, me.userId),
  ]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-4 sm:gap-x-4">
        <PageHeading title="Guests" description="Not pledged yet." />
        <div className="flex flex-wrap gap-2">
          {can(me, "share_pledge_link") && (
            <MyLinkDialog slug={event.slug} eventName={event.name} code={await findOwnLinkCode(event.id, me.userId)} />
          )}
          {canInvite && total > 0 && <InviteButton slug={event.slug} ways={ways} seesOthers={visible === "everyone"} />}
          {(canAdd || canImport) && <AddGuestsMenu slug={event.slug} canAdd={canAdd} canImport={canImport} groups={view.groups} />}
        </div>
      </div>

      {stuck && (
        <p role="status" className="text-sm text-destructive">
          Messages are not going out right now. They stay in line and are sent once that is fixed.
        </p>
      )}

      {total === 0 && !view.narrowed && (!filter || isMine) ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <UserRoundSearch className="size-6 text-muted-foreground" />
            </div>
            <h2 className="font-medium">
              {allPledged ? "Nobody left to ask" : isMine ? "No people of your own yet" : "No guests yet"}
            </h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              {allPledged
                ? `${isMine ? "All your people have" : "Everyone has"} pledged or paid, and ${isMine ? "are" : "is"} on Contributors.`
                : canAdd || canImport
                  ? "Add the people you want to ask, or import a list. When they pledge or pay, they move to Contributors."
                  : "People to ask show here once members add them."}
            </p>
            {filter && (
              <EventLink href={path} className={buttonVariants({ variant: "outline" })}>
                See everyone
              </EventLink>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="wrap-anywhere">{isMine ? "Your people" : (filter?.title ?? "All guests")}</CardTitle>
              <CardDescription aria-live="polite">
                {(search || view.narrowed) && `${matches} of `}
                {total} {total === 1 ? "person" : "people"}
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
                  {mine.length > 0 && (
                    <TableHead className="w-0">
                      <PageOfGuestsCheckbox ids={mine} />
                    </TableHead>
                  )}
                  <TableHead aria-sort={ariaSort(sort, "name")}>
                    <SortHeading {...sorting} by="name" title="Name" />
                  </TableHead>
                  <TableHead>Phone</TableHead>
                  {collectedBy && <TableHead className="hidden sm:table-cell">Collected by</TableHead>}
                  {(hasActions || canInvite) && (
                    <TableHead className="w-0">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {guests.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center wrap-anywhere whitespace-normal text-muted-foreground">
                      {search ? `No one matches “${search}”${view.narrowed ? " here" : ""}.` : "Nobody here right now."}
                    </TableCell>
                  </TableRow>
                )}
                {guests.map((c) => (
                  <TableRow key={c.id}>
                    {mine.length > 0 && (
                      <TableCell>{mine.includes(c.id) && <GuestCheckbox id={c.id} name={c.name} />}</TableCell>
                    )}
                    <TableCell className="font-medium wrap-anywhere whitespace-normal">
                      <EventLink href={`/e/${event.slug}/contributors/${c.id}`} className="underline-offset-4 hover:underline">
                        {c.name}
                      </EventLink>
                      <SmsNoteLine note={sms.get(c.id)?.note} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">{c.phone ?? "—"}</TableCell>
                    {collectedBy && (
                      <TableCell className="hidden wrap-anywhere whitespace-normal text-muted-foreground sm:table-cell">
                        {c.collectorName}
                      </TableCell>
                    )}
                    {(hasActions || canInvite) && (
                      <TableCell>
                        <ContributorActions
                          slug={event.slug}
                          list="guests"
                          contributor={c}
                          may={c.may}
                          collectors={moveTo}
                          groups={view.groups}
                          messaging={
                            mine.includes(c.id)
                              ? { ways, noReminders: sms.get(c.id)?.noReminders ?? false }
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

      {canInvite && <ChosenGuestsBar slug={event.slug} ways={ways} />}
    </>
  );
}
