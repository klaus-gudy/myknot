import Link from "next/link";
import { CircleCheck, Circle } from "lucide-react";
import { Suspense } from "react";
import { PageHeading, PageSkeleton } from "@/components/event/page-heading";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getEventContext } from "@/lib/event-context";
import { prisma } from "@/lib/prisma";

export default function DashboardPage({ params }: PageProps<"/e/[slug]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Dashboard params={params} />
    </Suspense>
  );
}

async function Dashboard({ params }: { params: PageProps<"/e/[slug]">["params"] }) {
  const { slug } = await params;
  const { event, membership, isOwner } = await getEventContext(slug);

  const [memberCount, roleCount] = await Promise.all([
    prisma.membership.count({ where: { eventId: event.id, status: "ACTIVE" } }),
    prisma.role.count({ where: { eventId: event.id } }),
  ]);

  const steps = [
    { label: "Create your event", done: true },
    { label: "Invite your committee", done: memberCount > 1, href: `/e/${event.slug}/committee` },
    { label: "Add contributors", done: false, soon: true },
  ];

  return (
    <>
      <PageHeading
        title={event.name}
        description={
          <>
            You are {isOwner ? "the owner and " : ""}
            <span className="font-medium text-foreground">{membership.role.name}</span> of this event.
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Committee members</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{memberCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Roles</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{roleCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Contributors</CardDescription>
            <CardTitle className="text-3xl tabular-nums">0</CardTitle>
          </CardHeader>
        </Card>
      </div>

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
                  <Link href={step.href} className="font-medium underline-offset-4 hover:underline">
                    {step.label}
                  </Link>
                ) : (
                  <span className={step.done ? "text-muted-foreground line-through" : ""}>{step.label}</span>
                )}
                {step.soon && <Badge variant="secondary">Soon</Badge>}
              </li>
            ))}
          </ul>
          <Link
            href={`/e/${event.slug}/committee`}
            className={buttonVariants({ variant: "outline", className: "mt-6" })}
          >
            View committee
          </Link>
        </CardContent>
      </Card>
    </>
  );
}
