import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { Figure } from "@/components/contributors/figure";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { PaymentActions, PaymentAmount, RecordedBy } from "@/components/payments/payment-parts";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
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
import { formatTime } from "@/lib/dates";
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
  const { contributor, pledgeRequests, list, money } = found;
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
                  {showsCollector && (
                    <span className="block">
                      {contributor.collector
                        ? `Collected by ${memberName(contributor.collector)}`
                        : "Not assigned to a member"}
                    </span>
                  )}
                </>
              }
            />
          </div>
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

      {pledgeRequests.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Pledges sent through a link</CardTitle>
            <CardDescription>Each one replaced the pledge they had. If one is wrong, edit their pledge on {listTitle}.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Sent</TableHead>
                  <TableHead>Name typed</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pledgeRequests.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="whitespace-normal text-muted-foreground">{formatTime(p.createdAt)}</TableCell>
                    <TableCell className="wrap-anywhere whitespace-normal">{p.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatAmount(p.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
