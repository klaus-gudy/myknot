import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Figure } from "@/components/contributors/figure";
import { PageHeading, PageSkeleton } from "@/components/event/page-heading";
import { PaymentAmount, PaymentDay, VoidNote, howPaid } from "@/components/payments/payment-parts";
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
import { getContributorWithPayments } from "@/lib/payments";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";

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
  const { contributor, payments, pledgeRequests, paid, owed, extra } = found;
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
                  <TableHead className="hidden lg:table-cell">Method</TableHead>
                  <TableHead className="hidden lg:table-cell">Recorded</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="w-full wrap-anywhere whitespace-normal lg:w-auto">
                      <PaymentDay payment={p} />
                      {/* Without room for every column, details sit under the date. */}
                      <div className="text-muted-foreground lg:hidden">
                        <span className="block">{howPaid(p)}</span>
                        <span className="block">
                          By {p.recordedBy?.name ?? "—"}, {formatTime(p.createdAt)}
                        </span>
                        <VoidNote payment={p} />
                      </div>
                    </TableCell>
                    <TableCell className="hidden wrap-anywhere whitespace-normal lg:table-cell">
                      {howPaid(p)}
                      <VoidNote payment={p} />
                    </TableCell>
                    <TableCell className="hidden wrap-anywhere whitespace-normal text-muted-foreground lg:table-cell">
                      {p.recordedBy?.name ?? "—"}
                      <span className="block whitespace-nowrap">{formatTime(p.createdAt)}</span>
                    </TableCell>
                    <TableCell>
                      <PaymentAmount slug={event.slug} payment={p} from={contributor.name} canVoid={canRecord} />
                    </TableCell>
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
            <CardDescription>Each one replaced the pledge they had. If one is wrong, edit their pledge on Contributors.</CardDescription>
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
