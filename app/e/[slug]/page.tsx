import { CircleAlert, CircleCheck, Circle } from "lucide-react";
import { BudgetFigures } from "@/components/budget/budget-figures";
import { CollectionsTable } from "@/components/contributors/collections-table";
import { Figure } from "@/components/contributors/figure";
import { ActivityList } from "@/components/event/activity-list";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { visiblePayments } from "@/lib/contributor-access";
import { NOT_ASSIGNED, contributorsHref } from "@/lib/contributor-views";
import { whatNeedsAttention } from "@/lib/attention";
import { getDashboardFigures } from "@/lib/dashboard";
import { daysUntil, formatDay } from "@/lib/dates";
import { STATUSES } from "@/lib/event-status";
import { getEventContext } from "@/lib/event-context";
import { formatPlainAmount } from "@/lib/money";
import { shareOfGoal, shareReceived } from "@/lib/payments";
import { latestMessages } from "@/lib/messages/sent";
import { latestNotices } from "@/lib/notices";
import { can } from "@/lib/permissions";

type Contributions = NonNullable<Awaited<ReturnType<typeof getDashboardFigures>>["contributions"]>;

const totals = ({ count, totalPledged, totalReceived, totalOwed }: Contributions) => ({
  people: count,
  pledged: totalPledged,
  received: totalReceived,
  owed: totalOwed,
});

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function DashboardPage({ params }: PageProps<"/e/[slug]">) {
  const { slug } = await params;
  const { event, roleNames, isOwner, me } = await getEventContext(slug);

  const seesLatest = can(me, "see_latest");
  const [{ memberCount, roleCount, contributions, budget }, attention, latest, messages] = await Promise.all([
    getDashboardFigures(event.id, me),
    can(me, "see_attention") ? whatNeedsAttention(event, me) : null,
    seesLatest ? latestNotices(event.id, me) : null,
    seesLatest ? latestMessages(event.id, me) : null,
  ]);

  const peoplePath = can(me, "see_all_contributors") ? `/e/${event.slug}/contributors` : undefined;
  const steps: { label: string; done: boolean; href?: string }[] = [
    { label: "Create your event", done: true },
  ];
  if (can(me, "manage_event")) {
    steps.push({ label: "Fill in the wedding details", done: event.weddingDate !== null, href: `/e/${event.slug}/details` });
  }
  if (can(me, "invite_members") && memberCount !== null) {
    steps.push({ label: "Invite your committee", done: memberCount > 1, href: `/e/${event.slug}/committee` });
  }
  if (contributions) {
    steps.push({
      label: "Add contributors",
      done: contributions.count + contributions.guests > 0,
      // Members who can only view get the step as progress, not as something to do.
      href: can(me, "add_guests") ? `/e/${event.slug}/guests` : undefined,
    });
  }

  return (
    <>
      <PageHeading
        title={event.name}
        description={
          <>
            You are {isOwner ? "the owner and " : ""}
            <span className="font-medium text-foreground">{roleNames}</span> of this event.
          </>
        }
      />

      <WeddingFacts
        event={event}
        now={new Date()}
        href={can(me, "manage_event") ? `/e/${event.slug}/details` : undefined}
      />

      {attention && attention.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Needs attention</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-3 text-sm">
              {attention.map(({ text, href }) => (
                <li key={text} className="flex items-center gap-3">
                  <CircleAlert className="size-5 shrink-0 text-destructive" />
                  <EventLink href={`/e/${event.slug}/${href}`} className="font-medium underline-offset-4 hover:underline">
                    {text}
                  </EventLink>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className={roleCount === null || memberCount === null ? "grid gap-4 empty:hidden" : "grid grid-cols-2 gap-4"}>
        {memberCount !== null && (
          <Card>
            <CardHeader>
              <CardDescription>Committee members</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{memberCount}</CardTitle>
            </CardHeader>
          </Card>
        )}
        {roleCount !== null && (
          <Card>
            <CardHeader>
              <CardDescription>Roles</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{roleCount}</CardTitle>
            </CardHeader>
          </Card>
        )}
      </div>

      {contributions && (
        <MoneyFigures
          figures={contributions}
          goal={event.target}
          goalHref={can(me, "manage_event") ? `/e/${event.slug}/details` : undefined}
          paymentsHref={visiblePayments(me) ? `/e/${event.slug}/payments` : undefined}
        />
      )}

      {budget && (
        <BudgetFigures budget={budget} href={can(me, "see_budget") ? `/e/${event.slug}/budget` : undefined} />
      )}

      {contributions?.byMember && (
        <CollectionsTable
          title="Collections by member"
          description="What each member's people pledged, and how much of it has been collected."
          heading="Member"
          rows={contributions.byMember.map(({ collects, ...row }) => ({
            ...row,
            href: peoplePath && contributorsHref(peoplePath, row.id),
            badge: collects || row.id === NOT_ASSIGNED ? undefined : "No longer collects",
          }))}
          totals={totals(contributions)}
        />
      )}

      {contributions?.byGroup && (
        <CollectionsTable
          title="Collections by group"
          description="What each group pledged, and how much of it has been collected."
          heading="Group"
          rows={contributions.byGroup.map((row) => ({
            ...row,
            href: peoplePath && contributorsHref(peoplePath, undefined, { group: row.id }),
          }))}
          totals={totals(contributions)}
        />
      )}

      {(latest || messages) && (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {latest && (
            <Card>
              <CardHeader>
                <CardTitle>Latest pledges and payments</CardTitle>
              </CardHeader>
              <CardContent>
                {latest.length > 0 ? (
                  <ActivityList entries={latest} />
                ) : (
                  <p className="text-sm text-muted-foreground">None yet.</p>
                )}
              </CardContent>
            </Card>
          )}
          {messages && (
            <Card>
              <CardHeader>
                <CardTitle>Latest messages</CardTitle>
              </CardHeader>
              <CardContent>
                {messages.length === 0 && <p className="text-sm text-muted-foreground">None yet.</p>}
                <ul className="divide-y text-sm">
                  {messages.map((m) => (
                    <li key={m.id} className="flex justify-between gap-6 py-3 first:pt-0 last:pb-0">
                      <span className="min-w-0 wrap-anywhere">
                        <span className="font-medium">{m.to?.name ?? (m.isTest ? "A test to yourself" : "Someone who was deleted")}</span>
                        <span className="block text-muted-foreground">{m.template}</span>
                      </span>
                      <span className="text-right text-muted-foreground">
                        <span className={m.failed ? "block text-destructive" : "block"}>{m.status}</span>
                        {m.asked}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Getting started</CardTitle>
          <CardDescription>A few steps to get your committee going.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3">
            {steps.map((step) => (
              <li key={step.label} className="flex items-center gap-3 text-sm">
                {step.done ? (
                  <CircleCheck className="size-5 text-primary" />
                ) : (
                  <Circle className="size-5 text-muted-foreground" />
                )}
                {step.href && !step.done ? (
                  <EventLink href={step.href} className="font-medium underline-offset-4 hover:underline">
                    {step.label}
                  </EventLink>
                ) : (
                  <span className={step.done ? "text-muted-foreground line-through" : ""}>{step.label}</span>
                )}
              </li>
            ))}
          </ul>
          <EventLink
            href={`/e/${event.slug}/committee`}
            className={buttonVariants({ variant: "outline", className: "mt-6" })}
          >
            View committee
          </EventLink>
        </CardContent>
      </Card>
    </>
  );
}

/** When it is, how long people can still contribute, and how it stands. */
function WeddingFacts({
  event: { weddingDate, contributionDeadline, status },
  now,
  href,
}: {
  event: { weddingDate: Date | null; contributionDeadline: Date | null; status: keyof typeof STATUSES };
  now: Date;
  /** Where to change them. */
  href?: string;
}) {
  const day = (date: Date | null) => (date ? { value: formatDay(date), note: daysUntil(date, now) } : { value: "-", note: "not set yet" });
  const link = href ? { href, label: "Change it" } : undefined;
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Figure label="Wedding day" {...day(weddingDate)} link={link} />
      <Figure label="Last day to contribute" {...day(contributionDeadline)} link={link} />
      <Figure
        label="Status"
        value={STATUSES[status].name}
        note={STATUSES[status].meaning}
        tone={status === "COLLECTING" ? "good" : undefined}
        link={link}
      />
    </div>
  );
}

/** The event's money in four cards. The first names the currency for all of them. */
function MoneyFigures({
  figures,
  goal,
  goalHref,
  paymentsHref,
}: {
  figures: Contributions;
  /** What the event wants to raise in all, from Wedding details. */
  goal: number | null;
  goalHref?: string;
  paymentsHref?: string;
}) {
  const { onlyOwn, totalPledged, totalReceived, totalOwed, receivedThisWeek, pledgedBy, owedBy } = figures;
  const share = shareReceived(totalPledged, totalOwed);
  // The goal is for the whole event, so one member's part of it would only look small.
  const ofGoal = onlyOwn ? null : { pledged: shareOfGoal(totalPledged, goal), collected: shareOfGoal(totalReceived, goal) };
  const goalNote = !goal ? "not set yet" : ofGoal ? `${ofGoal.collected}% collected` : "for the whole event";
  const pledgedNote = [people(pledgedBy), goal && ofGoal && `${ofGoal.pledged}% of the goal`].filter(Boolean);
  const collectedNote = [
    share !== null && `${share}% of pledges`,
    receivedThisWeek > 0 && `+${formatPlainAmount(receivedThisWeek)} this week`,
  ].filter(Boolean);

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Figure
        label="Goal"
        value={goal ? formatPlainAmount(goal) : "-"}
        note={`TZS · ${goalNote}`}
        link={goalHref ? { href: goalHref, label: goal ? "Change the goal" : "Set the goal" } : undefined}
      />
      <Figure
        label={onlyOwn ? "Pledged by your people" : "Pledged"}
        value={formatPlainAmount(totalPledged)}
        note={pledgedNote.join(" · ")}
      />
      <Figure
        label={onlyOwn ? "Collected from your people" : "Collected"}
        value={formatPlainAmount(totalReceived)}
        note={collectedNote.join(" · ") || undefined}
        tone="good"
        link={paymentsHref ? { href: paymentsHref, label: "See the payments" } : undefined}
      />
      <Figure
        label={onlyOwn ? "Outstanding from your people" : "Outstanding"}
        value={formatPlainAmount(totalOwed)}
        note={owedBy > 0 ? `owed by ${people(owedBy)}` : "nothing owed"}
        tone={totalOwed > 0 ? "bad" : undefined}
      />
    </div>
  );
}
