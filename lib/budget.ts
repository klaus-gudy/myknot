import { listContributors } from "@/lib/contributors";
import { balanceOf } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

/** Where an item stands. `left` is never below 0, so going over on one doesn't make another look paid. */
export function itemStanding(planned: number, spent: number) {
  const { owed: left, extra: over } = balanceOf(planned, spent);
  return { left, over };
}

const spentOf = (expenses: { amount: number }[]) => expenses.reduce((sum, e) => sum + e.amount, 0);

/** An event's budget items, oldest first, with what counts as spent on each, and the totals. */
export async function loadBudget(eventId: string) {
  const found = await prisma.budgetItem.findMany({
    where: { eventId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      planned: true,
      expenses: { where: { voidedAt: null }, select: { amount: true } },
      // Voided spending counts here too: it also keeps an item from being deleted.
      _count: { select: { expenses: true } },
    },
  });
  const items = found.map(({ expenses, _count, ...item }) => {
    const spent = spentOf(expenses);
    return { ...item, spent, ...itemStanding(item.planned, spent), hasSpending: _count.expenses > 0 };
  });
  const total = (amount: "planned" | "spent" | "left" | "over") => items.reduce((sum, item) => sum + item[amount], 0);
  return { items, planned: total("planned"), spent: total("spent"), left: total("left"), over: total("over") };
}

/** One item with all its spending, latest first, or null if the event has no such item. */
export async function loadBudgetItem(eventId: string, itemId: string) {
  const item = await prisma.budgetItem.findFirst({
    where: { id: itemId, eventId },
    select: {
      id: true,
      name: true,
      planned: true,
      expenses: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { recordedBy: { select: { name: true } }, voidedBy: { select: { name: true } } },
      },
    },
  });
  if (!item) return null;
  const spent = spentOf(item.expenses.filter((e) => !e.voidedAt));
  return { ...item, spent, ...itemStanding(item.planned, spent) };
}

/**
 * Whether the money covers what is still to pay. `short` is what is missing
 * today, `shortAfterPledges` what would be if everyone paid what they owe.
 */
export function coverage({ collected, owed, spent, left }: { collected: number; owed: number; spent: number; left: number }) {
  const inHand = collected - spent;
  const short = Math.max(0, left - inHand);
  return { inHand, short, shortAfterPledges: Math.max(0, short - owed) };
}

/** What the whole event collected and is owed. Only for members with `see_all_totals`. */
export async function collectedMoney(eventId: string) {
  const { totalReceived, totalOwed } = await listContributors(eventId, "everyone");
  return { collected: totalReceived, owed: totalOwed };
}
