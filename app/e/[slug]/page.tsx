import { CircleCheck, Circle } from "lucide-react";
import { CollectionsByMember } from "@/components/contributors/collections-by-member";
import { Figure } from "@/components/contributors/figure";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { editableContributors } from "@/lib/contributor-access";
import { getDashboardFigures } from "@/lib/dashboard";
import { getEventContext } from "@/lib/event-context";
import { formatAmount } from "@/lib/money";
import { can } from "@/lib/permissions";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function DashboardPage({ params }: PageProps<"/e/[slug]">) {
  const { slug } = await params;
  const { event, roleNames, isOwner, me } = await getEventContext(slug);

  const { memberCount, roleCount, contributions } = await getDashboardFigures(event.id, me);

  const steps: { label: string; done: boolean; href?: string }[] = [
    { label: "Create your event", done: true },
  ];
  if (can(me, "members.invite")) {
    steps.push({ label: "Invite your committee", done: memberCount > 1, href: `/e/${event.slug}/committee` });
  }
  if (contributions) {
    steps.push({
      label: "Add contributors",
      done: contributions.count > 0,
      // Members who can only view get the step as progress, not as something to do.
      href: editableContributors(me) ? `/e/${event.slug}/contributors` : undefined,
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

      <div className={roleCount === null ? "grid gap-4" : "grid grid-cols-2 gap-4"}>
        <Card>
          <CardHeader>
            <CardDescription>Committee members</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{memberCount}</CardTitle>
          </CardHeader>
        </Card>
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
        <div className="grid gap-4 lg:grid-cols-3">
          <Figure
            label={contributions.onlyOwn ? "Your people" : "Contributors"}
            value={String(contributions.count)}
            note={`${formatAmount(contributions.totalPledged)} pledged`}
          />
          <Figure
            label={contributions.onlyOwn ? "Received from your people" : "Received"}
            value={formatAmount(contributions.totalReceived)}
            link={{ href: `/e/${event.slug}/payments`, label: "See the payments" }}
          />
          <Figure
            label={contributions.onlyOwn ? "Still expected from your people" : "Still expected"}
            value={formatAmount(contributions.totalOwed)}
          />
        </div>
      )}

      {contributions?.byMember && (
        <CollectionsByMember
          path={`/e/${event.slug}/contributors`}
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
