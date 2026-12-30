import { Wallet } from "lucide-react";
import { AddItemButton, RecordSpendingButton } from "@/components/budget/budget-buttons";
import { ItemActions } from "@/components/budget/item-actions";
import { Figure } from "@/components/contributors/figure";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { collectedMoney, coverage, loadBudget } from "@/lib/budget";
import { requireView } from "@/lib/event-context";
import { formatPlainAmount } from "@/lib/money";
import { can } from "@/lib/permissions";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function BudgetPage({ params }: PageProps<"/e/[slug]/budget">) {
  const { slug } = await params;
  const { event, me } = await requireView(slug, "see_budget");
  const may = { change: can(me, "manage_budget"), record: can(me, "record_spending") };
  // What the event collected has its own permission. It isn't even read for the others.
  const [budget, money] = await Promise.all([
    loadBudget(event.id),
    can(me, "see_all_totals") ? collectedMoney(event.id) : null,
  ]);
  const { items, planned, spent, left, over } = budget;
  const overCount = items.filter((item) => item.over > 0).length;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading title="Budget" description="What the event has to pay for." />
        {items.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {may.change && <AddItemButton slug={event.slug} variant={may.record ? "outline" : undefined} />}
            {may.record && <RecordSpendingButton slug={event.slug} items={items.map(({ id, name }) => ({ id, name }))} />}
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <Wallet className="size-6 text-muted-foreground" />
            </div>
            <h2 className="font-medium">No budget yet</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              {may.change
                ? "Add what has to be paid for, such as the hall, food or clothes, with what you plan to spend."
                : "Items show here once someone adds them."}
            </p>
            {may.change && <AddItemButton slug={event.slug} />}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className={money ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-4" : "grid gap-4 sm:grid-cols-3"}>
            <Figure label="Planned" value={formatPlainAmount(planned)} note={`TZS · ${countOf(items.length)}`} />
            <Figure
              label="Spent"
              value={formatPlainAmount(spent)}
              note={
                over > 0
                  ? `${formatPlainAmount(over)} over the plan on ${countOf(overCount)}`
                  : `${Math.floor((spent / planned) * 100)}% of the plan`
              }
            />
            <Figure label="Still to pay" value={formatPlainAmount(left)} note={left === 0 ? "everything is paid" : undefined} />
            {money && <MoneyInHand {...coverage({ ...money, spent, left })} left={left} />}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Items</CardTitle>
              <CardDescription>Open one to see its spending.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">Planned</TableHead>
                    <TableHead className="text-right">Spent</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">Still to pay</TableHead>
                    {(may.change || may.record) && (
                      <TableHead className="w-0">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const standing = <Standing left={item.left} over={item.over} />;
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="w-full wrap-anywhere whitespace-normal lg:w-auto">
                          <EventLink
                            href={`/e/${event.slug}/budget/${item.id}`}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {item.name}
                          </EventLink>
                          {/* Without room for every column, they sit under the name and what was spent. */}
                          <span className="block text-muted-foreground tabular-nums lg:hidden">
                            {formatPlainAmount(item.planned)} planned
                          </span>
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums lg:table-cell">
                          {formatPlainAmount(item.planned)}
                        </TableCell>
                        <TableCell className="text-right align-top tabular-nums lg:align-middle">
                          <span className="font-medium">{formatPlainAmount(item.spent)}</span>
                          <span className="block lg:hidden">{standing}</span>
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums lg:table-cell">{standing}</TableCell>
                        {(may.change || may.record) && (
                          <TableCell>
                            <ItemActions slug={event.slug} item={item} may={may} />
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}

const countOf = (items: number) => `${items} ${items === 1 ? "item" : "items"}`;

/** What is left of one item's plan, or in red how far it went over. */
function Standing({ left, over }: { left: number; over: number }) {
  if (over > 0) return <span className="text-destructive">{formatPlainAmount(over)} over</span>;
  return <span className="text-muted-foreground">{left > 0 ? `${formatPlainAmount(left)} left` : "Paid"}</span>;
}

/** Whether what was collected and not yet spent is enough for the rest. */
function MoneyInHand({ inHand, short, shortAfterPledges, left }: ReturnType<typeof coverage> & { left: number }) {
  const missing = formatPlainAmount(short);
  const note =
    short === 0
      ? left > 0
        ? "enough for what is still to pay"
        : "collected and not spent"
      : shortAfterPledges === 0
        ? `${missing} short until pledges are paid`
        : `${missing} short, ${formatPlainAmount(shortAfterPledges)} even if every pledge is paid`;
  return (
    <Figure label="Money in hand" value={formatPlainAmount(inHand)} note={note} tone={short === 0 ? "good" : "bad"} />
  );
}
