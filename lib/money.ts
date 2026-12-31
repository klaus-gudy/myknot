// Amounts are whole Tanzanian shillings, stored as integers.

/** Well above any real pledge, and safely inside a Postgres integer. */
export const MAX_AMOUNT = 1_000_000_000;

/**
 * Reads an amount typed as "50000" or "50,000". Returns null for anything
 * else, including decimals, negatives and amounts over MAX_AMOUNT.
 */
export function parseAmount(input: string): number | null {
  const text = input.trim();
  if (!/^(\d+|\d{1,3}(,\d{3})+)$/.test(text)) return null;
  const amount = Number(text.replaceAll(",", ""));
  return amount <= MAX_AMOUNT ? amount : null;
}

/**
 * Puts commas into an amount while it is typed: "50000" → "50,000". Leaves
 * anything with other characters alone, as "1.5" without its dot would be 15.
 */
export function groupThousands(typed: string): string {
  if (!/^[\d,\s]*$/.test(typed)) return typed;
  const digits = typed.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return digits.replace(/\B(?=(\d{3})+$)/g, ",");
}

const amountFormat = new Intl.NumberFormat("en");

/** 50000 → "TZS 50,000" */
export function formatAmount(amount: number): string {
  return `TZS ${formatPlainAmount(amount)}`;
}

/** 50000 → "50,000", for where the currency is already shown nearby. */
export function formatPlainAmount(amount: number): string {
  return amountFormat.format(amount);
}

export const AMOUNT_ERROR = `Enter a whole amount like 50,000, up to ${formatAmount(MAX_AMOUNT)}.`;

/** 50000 → "50,000", ready to edit in a form. Zero is left empty. */
export function amountInputValue(amount: number): string {
  return amount > 0 ? amountFormat.format(amount) : "";
}
