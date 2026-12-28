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
import { requireContributorView } from "@/lib/event-context";
import { formatAmount } from "@/lib/money";
import { pledgeStanding } from "@/lib/payment-list";
import { listOf } from "@/lib/contributor-access";
import { getContributorWithPayments } from "@/lib/payments";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";

type Props = PageProps<"/e/[slug]/contributors/[contributorId]">;

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function ContributorPage({ params }: Props) {
  const { slug, contributorId } = await params;
  const { event, me, scope } = await requireContributorView(slug);
  const found = await getContributorWithPayments(event.id, scope, contributorId);
  if (!found) notFound();
  const { contributor, payments, pledgeRequests, paid, owed, extra } = found;
  const showsCollector = scope === "everyone";
  const canRecord = can(me, "handle_contribution");
  const [listTitle, listSegment] =
    listOf({ pledgeAmount: contributor.pledgeAmount, paid }) === "leads" ? ["Leads", "leads"] : ["Contributors", "contributors"];
  const voidedCount = payments.filter((p) => p.voidedAt).length;

  return (
    <>
      <div className="grid gap-4">
        <EventLink
          href={`/e/${event.slug}/${listSegment}`}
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
          {canRecord && (
            <RecordPaymentDialog
              slug={event.slug}
              person={{
                id: contributor.id,
                name: contributor.name,
                phone: contributor.phone && formatPhone(contributor.phone),
                standing: pledgeStanding(contributor.pledgeAmount, paid),
                owed,
              }}
            />
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Figure label="Pledged" value={contributor.pledgeAmount > 0 ? formatAmount(contributor.pledgeAmount) : "Not yet"} />
        <Figure label="Paid" value={formatAmount(paid)} />
        <Figure
          label="Still owed"
          value={formatAmount(owed)}
          note={extra > 0 ? `${formatAmount(extra)} extra` : undefined}
        />
      </div>

      <Card>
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
                  {canRecord && (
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
                    {canRecord && (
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
      </Card>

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
