import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Figure } from "@/components/contributors/figure";
import { PageHeading, PageSkeleton } from "@/components/event/page-heading";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
import { VoidPaymentDialog } from "@/components/payments/void-payment-dialog";
import { Badge } from "@/components/ui/badge";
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
import { formatDay, formatTime } from "@/lib/dates";
import { requireContributorView } from "@/lib/event-context";
import { formatAmount } from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/payment-methods";
import { getContributorWithPayments } from "@/lib/payments";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

type Props = PageProps<"/e/[slug]/contributors/[contributorId]">;

export default function ContributorPage({ params }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ContributorDetails params={params} />
    </Suspense>
  );
}

async function ContributorDetails({ params }: { params: Props["params"] }) {
  const { slug, contributorId } = await params;
  const { event, me, scope } = await requireContributorView(slug);
  const found = await getContributorWithPayments(event.id, scope, contributorId);
  if (!found) notFound();
  const { contributor, payments, paid, owed, extra } = found;
  const showsCollector = scope === "everyone";
  const canRecord = can(me, "contributions.record");
  const voidedCount = payments.filter((p) => p.voidedAt).length;

  return (
    <>
      <div className="grid gap-4">
        <Link
          href={`/e/${event.slug}/contributors${showsCollector && contributor.collectorId !== me.userId ? "?view=everyone" : ""}`}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Contributors
        </Link>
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
          {canRecord && <RecordPaymentDialog slug={event.slug} contributor={contributor} />}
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
                  <TableHead className="hidden lg:table-cell">Method</TableHead>
                  <TableHead className="hidden lg:table-cell">Recorded</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => {
                  const how = [PAYMENT_METHOD_LABELS[p.method], p.reference].filter(Boolean).join(" · ");
                  const by = p.recordedBy?.name ?? "—";
                  const day = formatDay(p.receivedOn);
                  const voidNote = p.voidedAt && (
                    <span className="block text-muted-foreground">
                      Voided by {p.voidedBy?.name ?? "—"}, {formatTime(p.voidedAt)}: {p.voidReason}
                    </span>
                  );
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="w-full wrap-anywhere whitespace-normal lg:w-auto">
                        <span className="flex flex-wrap items-center gap-x-2">
                          <span className={cn(p.voidedAt && "line-through")}>{day}</span>
                          {p.voidedAt && <Badge variant="secondary">Voided</Badge>}
                        </span>
                        {/* Without room for every column, details sit under the date. */}
                        <span className="block text-muted-foreground lg:hidden">{how}</span>
                        <span className="block text-muted-foreground lg:hidden">
                          By {by}, {formatTime(p.createdAt)}
                        </span>
                        <span className="lg:hidden">{voidNote}</span>
                      </TableCell>
                      <TableCell className="hidden wrap-anywhere whitespace-normal lg:table-cell">
                        {how}
                        {voidNote}
                      </TableCell>
                      <TableCell className="hidden wrap-anywhere whitespace-normal text-muted-foreground lg:table-cell">
                        {by}
                        <span className="block whitespace-nowrap">{formatTime(p.createdAt)}</span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-end gap-1 tabular-nums lg:flex-row-reverse lg:items-center lg:gap-3">
                          <span className={cn(p.voidedAt && "text-muted-foreground line-through")}>
                            {formatAmount(p.amount)}
                          </span>
                          {canRecord && (
                            <VoidPaymentDialog
                              slug={event.slug}
                              payment={{ id: p.id, amount: formatAmount(p.amount), day, voided: p.voidedAt !== null }}
                            />
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        )}
      </Card>
    </>
  );
}
