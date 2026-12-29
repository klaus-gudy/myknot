import { CircleCheck, Circle } from "lucide-react";
import { CollectionsByMember } from "@/components/contributors/collections-by-member";
import { Figure } from "@/components/contributors/figure";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { visiblePayments } from "@/lib/contributor-access";
import { getDashboardFigures } from "@/lib/dashboard";
import { getEventContext } from "@/lib/event-context";
import { formatPlainAmount } from "@/lib/money";
import { shareReceived } from "@/lib/payments";
import { can } from "@/lib/permissions";

type Contributions = NonNullable<Awaited<ReturnType<typeof getDashboardFigures>>["contributions"]>;

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function DashboardPage({ params }: PageProps<"/e/[slug]">) {
  const { slug } = await params;
  const { event, roleNames, isOwner, me } = await getEventContext(slug);

  const { memberCount, roleCount, contributions } = await getDashboardFigures(event.id, me);

  const steps: { label: string; done: boolean; href?: string }[] = [
    { label: "Create your event", done: true },
  ];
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
          paymentsHref={visiblePayments(me) ? `/e/${event.slug}/payments` : undefined}
        />
      )}

      {contributions?.byMember && (
        <CollectionsByMember
          path={can(me, "see_all_contributors") ? `/e/${event.slug}/contributors` : undefined}
          rows={contributions.byMember}
          totals={{
            people: contributions.count,
            pledged: contributions.totalPledged,
            received: contributions.totalReceived,
            owed: contributions.totalOwed,
          }}
        />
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

/** The event's money in four cards. The first names the currency for all of them. */
function MoneyFigures({ figures, paymentsHref }: { figures: Contributions; paymentsHref?: string }) {
  const { onlyOwn, totalPledged, totalReceived, totalOwed, receivedThisWeek, pledgedBy, owedBy } = figures;
  const share = shareReceived(totalPledged, totalOwed);
  const collectedNote = [
    share !== null && `${share}% of pledges`,
    receivedThisWeek > 0 && `+${formatPlainAmount(receivedThisWeek)} this week`,
  ].filter(Boolean);

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {/* Stays a dash until events have a budget (phase 5). "Pledged" then also shows its share of the target. */}
      <Figure label="Budget target" value="-" note="TZS · not set yet" />
      <Figure
        label={onlyOwn ? "Pledged by your people" : "Pledged"}
        value={formatPlainAmount(totalPledged)}
        note={people(pledgedBy)}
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
