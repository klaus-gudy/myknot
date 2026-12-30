import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { RecordSpendingButton } from "@/components/budget/budget-buttons";
import { VoidExpenseMenu } from "@/components/budget/void-expense-menu";
import { Figure } from "@/components/contributors/figure";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { PaymentAmount, RecordedBy } from "@/components/payments/payment-parts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { loadBudgetItem } from "@/lib/budget";
import { formatTime } from "@/lib/dates";
import { requireView } from "@/lib/event-context";
import { formatAmount } from "@/lib/money";
import { can } from "@/lib/permissions";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function BudgetItemPage({ params }: PageProps<"/e/[slug]/budget/[itemId]">) {
  const { slug, itemId } = await params;
  const { event, me } = await requireView(slug, "see_budget");
  const item = await loadBudgetItem(event.id, itemId);
  if (!item) notFound();
  const { expenses } = item;
  const canVoid = can(me, "void_spending");
  const voidedCount = expenses.filter((e) => e.voidedAt).length;

  return (
    <>
      <div className="grid gap-4">
        <EventLink
          href={`/e/${event.slug}/budget`}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Budget
        </EventLink>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 wrap-anywhere">
            <PageHeading title={item.name} />
          </div>
          {can(me, "record_spending") && (
            <RecordSpendingButton slug={event.slug} items={[{ id: item.id, name: item.name }]} />
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Figure label="Planned" value={formatAmount(item.planned)} />
        <Figure label="Spent" value={formatAmount(item.spent)} />
        {item.over > 0 ? (
          <Figure label="Over the plan" value={formatAmount(item.over)} tone="bad" />
        ) : (
          <Figure label="Still to pay" value={formatAmount(item.left)} />
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Spending</CardTitle>
          <CardDescription>
            {expenses.length === 0
              ? "Nothing spent yet."
              : `Recorded ${expenses.length} ${expenses.length === 1 ? "time" : "times"}${voidedCount > 0 ? `, ${voidedCount} voided` : ""}`}
          </CardDescription>
        </CardHeader>
        {expenses.length > 0 && (
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Spent</TableHead>
                  <TableHead>Recorded by</TableHead>
                  {canVoid && (
                    <TableHead className="w-0">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {expenses.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="align-top wrap-anywhere whitespace-normal">
                      <span className="font-medium whitespace-nowrap">
                        <PaymentAmount payment={e} />
                      </span>
                      {e.note && <span className="block text-muted-foreground">{e.note}</span>}
                    </TableCell>
                    <TableCell className="align-top wrap-anywhere whitespace-normal">
                      <RecordedBy payment={e} />
                    </TableCell>
                    {canVoid && (
                      <TableCell className="align-top">
                        <VoidExpenseMenu
                          slug={event.slug}
                          expense={{
                            id: e.id,
                            on: item.name,
                            amount: formatAmount(e.amount),
                            time: formatTime(e.createdAt),
                            voided: e.voidedAt !== null,
                          }}
                        />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        )}
      </Card>
    </>
  );
}
