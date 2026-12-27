import { Receipt } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeading, TablePageSkeleton } from "@/components/event/page-heading";
import { ListFooter } from "@/components/list-footer";
import { ListSearch } from "@/components/list-search";
import { PaymentAmount, PaymentDay, VoidNote, howPaid } from "@/components/payments/payment-parts";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { memberName } from "@/lib/collectors";
import { formatTime } from "@/lib/dates";
import { requireContributorView } from "@/lib/event-context";
import { readListParams } from "@/lib/list-params";
import { pageOfPayments, pledgeStanding } from "@/lib/payment-list";
import { can } from "@/lib/permissions";

type Props = PageProps<"/e/[slug]/payments">;

export default function PaymentsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<TablePageSkeleton />}>
      <Payments params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Payments({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { slug } = await params;
  const { event, me, scope } = await requireContributorView(slug);
  const onlyOwn = scope !== "everyone";
  const canRecord = can(me, "contributions.record");
  const path = `/e/${event.slug}/payments`;
  const contributorsPath = `/e/${event.slug}/contributors`;

  const { search, page: asked, pageSize } = readListParams(await searchParams);
  const { payments, total, matches, page, pageCount } = await pageOfPayments(event.id, scope, {
    search,
    page: asked,
    pageSize,
  });

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading
          title="Payments"
          description={
            onlyOwn
              ? "Money received from your people, and where their pledges stand."
              : "Money received, and where each person's pledge stands."
          }
        />
        {canRecord && <RecordPaymentDialog slug={event.slug} />}
      </div>

      {total === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <Receipt className="size-6 text-muted-foreground" />
            </div>
            <h2 className="font-medium">No payments yet</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              {canRecord
                ? "When money arrives, record it here and choose who it came from."
                : onlyOwn
                  ? "When your people pay, whoever handles the money records it, and it shows here."
                  : "Payments show here once they are recorded."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{onlyOwn ? "From your people" : "All payments"}</CardTitle>
              <CardDescription aria-live="polite">
                {search && `${matches} of `}
                {total} {total === 1 ? "payment" : "payments"}
              </CardDescription>
            </div>
            <ListSearch path={path} search={search} pageSize={pageSize} label="Search name, phone or reference" />
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="hidden lg:table-cell">Received</TableHead>
                  <TableHead>Contributor</TableHead>
                  {!onlyOwn && <TableHead className="hidden xl:table-cell">Collected by</TableHead>}
                  <TableHead className="hidden lg:table-cell">Method</TableHead>
                  <TableHead className="hidden lg:table-cell">Recorded</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center wrap-anywhere whitespace-normal text-muted-foreground">
                      No payment matches “{search}”.
                    </TableCell>
                  </TableRow>
                )}
                {payments.map((p) => {
                  const collectedBy = p.contributor.collector ? memberName(p.contributor.collector) : null;
                  const recordedBy = p.recordedBy?.name ?? "—";
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="hidden lg:table-cell">
                        <PaymentDay payment={p} />
                      </TableCell>
                      <TableCell className="w-full wrap-anywhere whitespace-normal lg:w-auto">
                        <Link
                          href={`${contributorsPath}/${p.contributor.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {p.contributor.name}
                        </Link>
                        <span className="block text-muted-foreground tabular-nums">
                          {pledgeStanding(p.contributor.pledgeAmount, p.contributor.paid)}
                        </span>
                        {!onlyOwn && (
                          <span className="block text-muted-foreground xl:hidden">
                            {collectedBy ? `Collected by ${collectedBy}` : "Not assigned to a member"}
                          </span>
                        )}
                        {/* Without room for every column, the payment's details sit under the person. */}
                        <div className="mt-1 lg:hidden">
                          <PaymentDay payment={p} />
                          <span className="block text-muted-foreground">{howPaid(p)}</span>
                          <span className="block text-muted-foreground">
                            By {recordedBy}, {formatTime(p.createdAt)}
                          </span>
                          <VoidNote payment={p} />
                        </div>
                      </TableCell>
                      {!onlyOwn && (
                        <TableCell className="hidden wrap-anywhere whitespace-normal text-muted-foreground xl:table-cell">
                          {collectedBy ?? "Not assigned"}
                        </TableCell>
                      )}
                      <TableCell className="hidden wrap-anywhere whitespace-normal lg:table-cell">
                        {howPaid(p)}
                        <VoidNote payment={p} />
                      </TableCell>
                      <TableCell className="hidden wrap-anywhere whitespace-normal text-muted-foreground lg:table-cell">
                        {recordedBy}
                        <span className="block whitespace-nowrap">{formatTime(p.createdAt)}</span>
                      </TableCell>
                      <TableCell className="align-top lg:align-middle">
                        <PaymentAmount slug={event.slug} payment={p} from={p.contributor.name} canVoid={canRecord} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <ListFooter
              path={path}
              search={search}
              page={page}
              pageSize={pageSize}
              pageCount={pageCount}
              matches={matches}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}
