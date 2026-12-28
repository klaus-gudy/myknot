import { Receipt } from "lucide-react";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { ListFooter } from "@/components/list-footer";
import { ListSearch } from "@/components/list-search";
import { PaymentActions, PaymentAmount, RecordedBy, VoidedMark } from "@/components/payments/payment-parts";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireContributorView } from "@/lib/event-context";
import { readListParams } from "@/lib/list-params";
import { formatAmount } from "@/lib/money";
import { pageOfPayments } from "@/lib/payment-list";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/phone";

type Props = PageProps<"/e/[slug]/payments">;

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function PaymentsPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { event, me, scope } = await requireContributorView(slug);
  const onlyOwn = scope !== "everyone";
  const canRecord = can(me, "handle_contribution");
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
              ? "Money received from your people, latest first."
              : "Money received, latest first."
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
            <ListSearch path={path} search={search} pageSize={pageSize} label="Search name or phone" />
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden lg:table-cell">Phone</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Pledged</TableHead>
                  <TableHead className="text-right">Received</TableHead>
                  <TableHead className="hidden lg:table-cell">Recorded by</TableHead>
                  {canRecord && (
                    <TableHead className="hidden w-0 lg:table-cell">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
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
                  const { contributor } = p;
                  const phone = contributor.phone && formatPhone(contributor.phone);
                  const pledged = contributor.pledgeAmount > 0 ? formatAmount(contributor.pledgeAmount) : null;
                  const actions = canRecord && <PaymentActions slug={event.slug} payment={p} from={contributor.name} />;
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="w-full wrap-anywhere whitespace-normal lg:w-auto">
                        <EventLink
                          href={`${contributorsPath}/${contributor.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {contributor.name}
                        </EventLink>
                        {/* Without room for every column, the rest sits under the name and the amount. */}
                        <div className="lg:hidden">
                          {phone && <span className="block text-muted-foreground tabular-nums">{phone}</span>}
                          <div className="mt-1">
                            <RecordedBy payment={p} badge={false} />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground tabular-nums lg:table-cell">{phone ?? "—"}</TableCell>
                      <TableCell className="hidden text-right tabular-nums lg:table-cell">
                        {pledged ?? <span className="text-muted-foreground">No pledge</span>}
                      </TableCell>
                      <TableCell className="text-right align-top font-medium lg:align-middle">
                        <PaymentAmount payment={p} />
                        <div className="font-normal lg:hidden">
                          <span className="block text-muted-foreground tabular-nums">
                            {pledged ? `${pledged} pledged` : "No pledge"}
                          </span>
                          {/* Here and not beside the name, where it would take a line of its own. */}
                          <VoidedMark payment={p} />
                          {actions}
                        </div>
                      </TableCell>
                      <TableCell className="hidden wrap-anywhere whitespace-normal lg:table-cell">
                        <RecordedBy payment={p} />
                      </TableCell>
                      {canRecord && <TableCell className="hidden lg:table-cell">{actions}</TableCell>}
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
