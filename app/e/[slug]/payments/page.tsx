import { Receipt } from "lucide-react";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { ListFilter } from "@/components/list-filter";
import { ListFooter } from "@/components/list-footer";
import { ListSearch } from "@/components/list-search";
import { PaymentActions, PaymentAmount, RecordedBy } from "@/components/payments/payment-parts";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
import { SortHeading, ariaSort } from "@/components/sort-heading";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { covers, coversAll, coversNobody, payablePeople, visiblePeople, voidablePayments } from "@/lib/contributor-access";
import { requirePaymentView } from "@/lib/event-context";
import { listHref, readListParams } from "@/lib/list-params";
import { readSort, sortedHref } from "@/lib/list-sort";
import { formatAmount, formatPlainAmount } from "@/lib/money";
import { PAYMENT_COLUMNS, listRecorders, pageOfPayments } from "@/lib/payment-list";
import { formatPhone } from "@/lib/phone";

type Props = PageProps<"/e/[slug]/payments">;

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function PaymentsPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { event, me, scope } = await requirePaymentView(slug);
  const onlyOwn = scope !== "everyone";
  const canRecord = !coversNobody(payablePeople(me));
  const voidable = voidablePayments(me);
  // Phones, pledges and a person's own page belong to Contributors, which has its own permission.
  const namesOnly = !coversAll(visiblePeople(me).contributors, scope);
  const path = `/e/${event.slug}/payments`;
  const contributorsPath = `/e/${event.slug}/contributors`;

  const query = await searchParams;
  const { search, page: asked, pageSize } = readListParams(query);
  const askedSort = readSort(query, PAYMENT_COLUMNS);
  const sort = namesOnly && askedSort?.by === "pledged" ? null : askedSort;
  const recorders = await listRecorders(event.id, scope);
  const recorder = recorders.find((r) => r.userId === query.recordedBy);
  const { payments, total, matches, page, pageCount } = await pageOfPayments(
    event.id,
    scope,
    { search, page: asked, pageSize },
    { sort, recordedById: recorder?.userId, namesOnly },
  );

  const recordedByHref = (userId?: string) => (userId ? `${path}?${new URLSearchParams({ recordedBy: userId })}` : path);
  const unsortedPath = recordedByHref(recorder?.userId);
  const listPath = sortedHref(unsortedPath, sort);
  const sorting = { path: unsortedPath, sort, search, pageSize };
  const recorderChoice = (value: string, label: string, userId?: string) => ({
    value,
    label,
    href: listHref(sortedHref(recordedByHref(userId), sort), { search, page: 1, pageSize }),
  });

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading
          title="Payments"
          description={onlyOwn ? "Money received from your people." : "Money received."}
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
              <CardTitle className="wrap-anywhere">
                {recorder ? `Recorded by ${recorder.name}` : onlyOwn ? "From your people" : "All payments"}
              </CardTitle>
              <CardDescription aria-live="polite">
                {search && `${matches} of `}
                {total} {total === 1 ? "payment" : "payments"}
                {!namesOnly && <> · <span className="text-success">Green</span> completed a pledge</>}
              </CardDescription>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <ListFilter
                label="Recorded by"
                value={recorder?.userId ?? "anyone"}
                choices={[
                  recorderChoice("anyone", "Recorded by anyone"),
                  ...recorders.map(({ userId, name }) => recorderChoice(userId, name, userId)),
                ]}
              />
              <ListSearch key={unsortedPath} path={listPath} search={search} pageSize={pageSize} label={namesOnly ? "Search name" : "Search name or phone"} />
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead aria-sort={ariaSort(sort, "name")}>
                    <SortHeading {...sorting} by="name" title="Name" />
                  </TableHead>
                  {!namesOnly && (
                    <>
                      <TableHead className="hidden lg:table-cell">Phone</TableHead>
                      <TableHead className="hidden text-right lg:table-cell" aria-sort={ariaSort(sort, "pledged")}>
                        <SortHeading {...sorting} by="pledged" title="Pledged" />
                      </TableHead>
                    </>
                  )}
                  <TableHead className="text-right" aria-sort={ariaSort(sort, "received")}>
                    <SortHeading {...sorting} by="received" title="Received" />
                    {/* The pledge sits under the amount there, and so does its heading. */}
                    {!namesOnly && (
                      <span className="block lg:hidden">
                        <SortHeading {...sorting} by="pledged" title="Pledged" />
                      </span>
                    )}
                  </TableHead>
                  <TableHead className="hidden lg:table-cell">Recorded by</TableHead>
                  {voidable && (
                    <TableHead className="w-0">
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
                  const pledge = contributor.pledgeAmount ?? 0;
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="w-full wrap-anywhere whitespace-normal lg:w-auto">
                        {namesOnly ? (
                          <span className="font-medium">{contributor.name}</span>
                        ) : (
                          <EventLink
                            href={`${contributorsPath}/${contributor.id}`}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {contributor.name}
                          </EventLink>
                        )}
                        {/* Without room for every column, the phone and pledge sit under the name and the amount.
                            Who recorded it, and why it was voided, are on the person's own page. */}
                        {phone && <span className="block whitespace-nowrap text-muted-foreground tabular-nums lg:hidden">{phone}</span>}
                      </TableCell>
                      {!namesOnly && (
                        <>
                          <TableCell className="hidden text-muted-foreground tabular-nums lg:table-cell">{phone ?? "—"}</TableCell>
                          <TableCell className="hidden text-right tabular-nums lg:table-cell">
                            {pledge > 0 ? formatAmount(pledge) : <span className="text-muted-foreground">No pledge</span>}
                          </TableCell>
                        </>
                      )}
                      <TableCell className="text-right align-top font-medium lg:align-middle">
                        <PaymentAmount payment={p} />
                        {!namesOnly && (
                          <span className="block font-normal text-muted-foreground tabular-nums lg:hidden">
                            {pledge > 0 ? `${formatPlainAmount(pledge)} pledged` : "No pledge"}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden wrap-anywhere whitespace-normal lg:table-cell">
                        <RecordedBy payment={p} />
                      </TableCell>
                      {voidable && (
                        <TableCell>
                          {covers(voidable, contributor) && (
                            <PaymentActions slug={event.slug} payment={p} from={contributor.name} />
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <ListFooter
              path={listPath}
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
