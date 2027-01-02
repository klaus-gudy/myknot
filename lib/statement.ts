import type { MessageLanguage } from "@/lib/generated/prisma/client";
import { formatPlainAmount } from "@/lib/money";
import type { personFor } from "@/lib/payments";
import { balanceOf } from "@/lib/payments";

type Found = NonNullable<Awaited<ReturnType<typeof personFor>>>;

// For the person themself, so it is in their language and leaves out the
// committee's notes on why something changed.
export const STATEMENT_WORDS = {
  SW: {
    title: "Taarifa ya mchango",
    date: "Tarehe",
    what: "Maelezo",
    amount: "Kiasi",
    owed: "Salio",
    pledged: "Ahadi",
    paid: "Iliyolipwa",
    stillOwed: "Salio la ahadi",
    extra: "Zaidi ya ahadi",
    made: "Ahadi",
    changed: "Ahadi imebadilishwa",
    payment: "Malipo",
    voided: "Malipo yamefutwa",
    amounts: "Kiasi chote ni kwa shilingi za Tanzania (TZS).",
    thanks: "Asante kwa mchango wako.",
  },
  EN: {
    title: "Contribution statement",
    date: "Date",
    what: "What",
    amount: "Amount",
    owed: "Balance",
    pledged: "Pledged",
    paid: "Paid",
    stillOwed: "Still to pay",
    extra: "Beyond the pledge",
    made: "Pledge",
    changed: "Pledge changed",
    payment: "Payment",
    voided: "Payment cancelled",
    amounts: "All amounts are in Tanzanian shillings (TZS).",
    thanks: "Thank you for your contribution.",
  },
} satisfies Record<MessageLanguage, Record<string, string>>;

type Line = { at: Date; what: "made" | "changed" | "payment" | "voided"; amount: number; owed: number };

/** Everything that changed what someone owes, oldest first, with what they owed after it. */
export function statementLines({ contributor, pledges, money }: Pick<Found, "contributor" | "pledges" | "money">): Line[] {
  const changes = [...pledges].reverse();
  // They pledged before changes were kept.
  const start = changes[0]?.before ?? contributor.pledgeAmount;
  if (start > 0) changes.unshift({ at: contributor.createdAt, before: 0, after: start });

  const steps = [
    ...changes.map(({ at, before, after }) => ({ at, what: before === 0 ? ("made" as const) : ("changed" as const), amount: after })),
    ...(money?.payments ?? []).flatMap((p) => [
      { at: p.createdAt, what: "payment" as const, amount: p.amount },
      ...(p.voidedAt ? [{ at: p.voidedAt, what: "voided" as const, amount: -p.amount }] : []),
    ]),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  let pledged = 0;
  let paid = 0;
  return steps.map((step) => {
    if (step.what === "payment" || step.what === "voided") paid += step.amount;
    else pledged = step.amount;
    return { ...step, owed: balanceOf(pledged, paid).owed };
  });
}

/** The statement in a few lines, to send in a chat. */
export function statementText(event: string, language: MessageLanguage, { contributor, money }: Pick<Found, "contributor" | "money">) {
  const words = STATEMENT_WORDS[language];
  const line = (label: string, amount: number) => `${label}: TZS ${formatPlainAmount(amount)}`;
  return [
    `${words.title}, ${event}`,
    contributor.name,
    line(words.pledged, contributor.pledgeAmount),
    line(words.paid, money?.paid ?? 0),
    money && money.extra > 0 ? line(words.extra, money.extra) : line(words.stillOwed, money?.owed ?? 0),
    words.thanks,
  ].join("\n");
}
