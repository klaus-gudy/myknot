import type { VariableGroup } from "@/lib/messages/variables";

/**
 * Who a template is for. It decides which variables fit, and is checked again
 * just before sending, so nobody is reminded of what they already paid.
 */
export const AUDIENCES = {
  guests: "Guests",
  contributors: "Contributors",
  owing: "Contributors who still owe",
  settled: "Contributors who paid in full",
  payment: "Whoever made a payment",
  voided: "Whoever's payment was voided",
  committee: "The committee",
} as const;

export type Audience = keyof typeof AUDIENCES;

export const isAudience = (value: unknown): value is Audience => typeof value === "string" && Object.hasOwn(AUDIENCES, value);

/** Those an own template can be for, and a member can choose people from. The others need a payment or can't be reached yet. */
export const OWN_AUDIENCES = ["guests", "contributors", "owing", "settled"] as const satisfies Audience[];

const ALWAYS: VariableGroup[] = ["Contributor", "Wedding", "Payment instructions", "Fundraising progress", "Platform"];

export const GROUPS_FOR: Record<Audience, VariableGroup[]> = {
  guests: ALWAYS,
  contributors: [...ALWAYS, "Pledge"],
  owing: [...ALWAYS, "Pledge"],
  settled: [...ALWAYS, "Pledge"],
  payment: [...ALWAYS, "Pledge", "Payment"],
  voided: [...ALWAYS, "Pledge", "Payment"],
  committee: [...ALWAYS, "Pledge", "Payment"],
};

type Standing = { pledged: number; paid: number; payment: { voidedAt: Date | null } | null };

/** Whether someone is in the audience right now. `paid` leaves out voided payments. */
export function isIn(audience: Audience, { pledged, paid, payment }: Standing): boolean {
  switch (audience) {
    case "guests":
      return pledged === 0 && paid === 0;
    case "contributors":
      return pledged > 0 || paid > 0;
    case "owing":
      return pledged > paid;
    case "settled":
      return pledged > 0 && paid >= pledged;
    case "payment":
      return payment !== null && !payment.voidedAt;
    case "voided":
      return payment !== null && payment.voidedAt !== null;
    case "committee":
      return false;
  }
}
