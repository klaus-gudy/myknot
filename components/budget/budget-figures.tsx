import { Figure } from "@/components/contributors/figure"
import type { getDashboardFigures } from "@/lib/dashboard"
import { formatPlainAmount } from "@/lib/money"

type Budget = NonNullable<Awaited<ReturnType<typeof getDashboardFigures>>["budget"]>

const countOf = (items: number) => `${items} ${items === 1 ? "item" : "items"}`

/** The budget's totals in cards on the dashboard. The first names the currency for all of them. */
export function BudgetFigures({ budget, href }: { budget: Budget; /** Left out for those who may not open Budget. */ href?: string }) {
  const { count, overCount, planned, spent, left, over, money } = budget
  return (
    <div className={money ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-4" : "grid gap-4 sm:grid-cols-3"}>
      <Figure
        label="Budget"
        value={formatPlainAmount(planned)}
        note={`TZS · ${countOf(count)}`}
        link={href ? { href, label: "See the budget" } : undefined}
      />
      <Figure
        label="Spent"
        value={formatPlainAmount(spent)}
        note={
          over > 0
            ? `${formatPlainAmount(over)} over the plan on ${countOf(overCount)}`
            : `${Math.floor((spent / planned) * 100)}% of the plan`
        }
      />
      <Figure label="Still to pay" value={formatPlainAmount(left)} note={left === 0 ? "everything is paid" : "of the budget"} />
      {money && <MoneyInHand {...money} left={left} />}
    </div>
  )
}

/** Whether what was collected and not yet spent is enough for the rest. */
function MoneyInHand({ inHand, short, shortAfterPledges, left }: NonNullable<Budget["money"]> & { left: number }) {
  const missing = formatPlainAmount(short)
  const note =
    short === 0
      ? left > 0
        ? "enough for what is still to pay"
        : "collected and not spent"
      : shortAfterPledges === 0
        ? `${missing} short until pledges are paid`
        : `${missing} short, ${formatPlainAmount(shortAfterPledges)} even if every pledge is paid`
  return <Figure label="Money in hand" value={formatPlainAmount(inHand)} note={note} tone={short === 0 ? "good" : "bad"} />
}
