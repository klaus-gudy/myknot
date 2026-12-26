import { expect, test } from "vitest";
import { MAX_AMOUNT, amountInputValue, formatAmount, parseAmount } from "@/lib/money";

test.each([
  ["50000", 50_000],
  ["50,000", 50_000],
  [" 1,250,000 ", 1_250_000],
  ["0", 0],
  [String(MAX_AMOUNT), MAX_AMOUNT],
])("reads %j", (input, amount) => {
  expect(parseAmount(input)).toBe(amount);
});

test.each(["", "-5", "50.5", "50.000", "5,00", "1,50,000", "50k", "1e6", "0x10", String(MAX_AMOUNT + 1)])(
  "refuses %j",
  (input) => {
    expect(parseAmount(input)).toBeNull();
  },
);

test("shows thousands separators", () => {
  expect(formatAmount(1_250_000)).toBe("TZS 1,250,000");
});

test("an amount shown in the edit form reads back as the same amount", () => {
  expect(parseAmount(amountInputValue(1_250_000))).toBe(1_250_000);
  expect(amountInputValue(0)).toBe("");
});
