import type { Audience } from "@/lib/messages/audiences";

/**
 * What can start a message by itself. Those with a date act some days before or
 * after it; the others at once. `audiences` are the templates that make sense.
 */
export const TRIGGERS = {
  pledge_recorded: { name: "Someone pledges", dated: false, audiences: ["contributors"], suggested: "pledge_recorded" },
  pledge_increased: { name: "A pledge is raised", dated: false, audiences: ["contributors"], suggested: "pledge_increased" },
  pledge_reduced: { name: "A pledge is lowered", dated: false, audiences: ["contributors"], suggested: "pledge_reduced" },
  payment_recorded: { name: "A payment is recorded", dated: false, audiences: ["payment"], suggested: "payment_received" },
  pledge_settled: { name: "A pledge is paid in full", dated: false, audiences: ["settled"], suggested: "pledge_settled" },
  payment_voided: { name: "A payment is voided", dated: false, audiences: ["voided"], suggested: "payment_reversed" },
  deadline: { name: "The contribution deadline", dated: true, audiences: ["owing", "contributors", "guests"], suggested: "pledge_due_soon" },
  wedding: { name: "The wedding day", dated: true, audiences: ["contributors", "owing", "settled", "guests"], suggested: "countdown_7" },
} as const satisfies Record<string, { name: string; dated: boolean; audiences: readonly Audience[]; suggested: string }>;

export type Trigger = keyof typeof TRIGGERS;

export const isTrigger = (value: unknown): value is Trigger => typeof value === "string" && Object.hasOwn(TRIGGERS, value);

export const audiencesFor = (trigger: Trigger): readonly Audience[] => TRIGGERS[trigger].audiences;

export const MAX_DAYS = 365;

/** When a rule acts, in words: "7 days before the wedding day". */
export function ruleTime(trigger: Trigger, days: number): string {
  const { name, dated } = TRIGGERS[trigger];
  if (!dated) return name;
  const date = name.replace("The ", "the ");
  if (days === 0) return `On ${date}`;
  const count = Math.abs(days);
  return `${count} ${count === 1 ? "day" : "days"} ${days < 0 ? "before" : "after"} ${date}`;
}
