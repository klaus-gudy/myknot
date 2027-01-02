import { ArrowLeft, FileText } from "lucide-react";
import { notFound } from "next/navigation";
import { Figure } from "@/components/contributors/figure";
import { ActivityList } from "@/components/event/activity-list";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { PaymentActions, PaymentAmount, RecordedBy } from "@/components/payments/payment-parts";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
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
import { memberName } from "@/lib/collectors";
import { requirePersonView } from "@/lib/event-context";
import { formatAmount } from "@/lib/money";
import { pledgeStanding } from "@/lib/payment-list";
import { covers, payablePeople, visiblePeople, voidablePayments } from "@/lib/contributor-access";
import { personFor } from "@/lib/payments";
import { formatPhone } from "@/lib/phone";

type Props = PageProps<"/e/[slug]/contributors/[contributorId]">;

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function ContributorPage({ params }: Props) {
  const { slug, contributorId } = await params;
  const { event, me } = await requirePersonView(slug);
  const found = await personFor(me, event.id, contributorId);
  if (!found) notFound();
  const { contributor, pledgeHistory, list, money } = found;
  const showsCollector = visiblePeople(me)[list] === "everyone";
  const canRecord = covers(payablePeople(me)[list], contributor);
  const canVoid = covers(voidablePayments(me), contributor);
  const listTitle = list === "guests" ? "Guests" : "Contributors";
  const payments = money?.payments ?? [];
  const voidedCount = payments.filter((p) => p.voidedAt).length;

  return (
    <>
      <div className="grid gap-4">
        <EventLink
          href={`/e/${event.slug}/${list}`}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {listTitle}
        </EventLink>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 wrap-anywhere">
            <PageHeading
              title={contributor.name}
              description={
                <>
                  {contributor.phone ? formatPhone(contributor.phone) : "No phone number"}
                  {contributor.email && <span className="block">{contributor.email}</span>}
                  {showsCollector && (
                    <span className="block">
                      {contributor.collector
                        ? `Collected by ${memberName(contributor.collector)}`
                        : "Not assigned to a member"}
                    </span>
                  )}
                  {contributor.group && <span className="block">Group: {contributor.group.name}</span>}
                  {contributor.inactiveAt && <span className="block">Inactive: off the lists and gets no messages</span>}
                </>
              }
            />
          </div>
          <div className="flex flex-wrap gap-2">
          {money && (
            <EventLink
              href={`/e/${event.slug}/contributors/${contributor.id}/statement`}
              className={buttonVariants({ variant: "outline" })}
            >
              <FileText />
              Statement
            </EventLink>
          )}
          {canRecord && money && (
            <RecordPaymentDialog
              slug={event.slug}
              person={{
                id: contributor.id,
                name: contributor.name,
                phone: contributor.phone && formatPhone(contributor.phone),
                standing: pledgeStanding(contributor.pledgeAmount, money.paid),
                owed: money.owed,
              }}
            />
          )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Figure label="Pledged" value={contributor.pledgeAmount > 0 ? formatAmount(contributor.pledgeAmount) : "Not yet"} />
        {money && (
          <>
            <Figure label="Paid" value={formatAmount(money.paid)} />
            <Figure
              label="Still owed"
              value={formatAmount(money.owed)}
              note={money.extra > 0 ? `${formatAmount(money.extra)} extra` : undefined}
            />
          </>
        )}
      </div>

      {money && <Card>
        <CardHeader>
          <CardTitle>Payments</CardTitle>
          <CardDescription>
            {payments.length === 0
              ? "No payments yet."
              : `${payments.length} ${payments.length === 1 ? "payment" : "payments"}${voidedCount > 0 ? `, ${voidedCount} voided` : ""}`}
          </CardDescription>
        </CardHeader>
        {payments.length > 0 && (
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Received</TableHead>
                  <TableHead>Recorded by</TableHead>
                  {canVoid && (
                    <TableHead className="w-0">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="align-top font-medium">
                      <PaymentAmount payment={p} />
                    </TableCell>
                    <TableCell className="wrap-anywhere whitespace-normal">
                      <RecordedBy payment={p} />
                    </TableCell>
                    {canVoid && (
                      <TableCell className="align-top">
                        <PaymentActions slug={event.slug} payment={p} from={contributor.name} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        )}
      </Card>}

      {pledgeHistory.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Pledge history</CardTitle>
          </CardHeader>
          <CardContent>
            <ActivityList entries={pledgeHistory} />
          </CardContent>
        </Card>
      )}
    </>
  );
}
