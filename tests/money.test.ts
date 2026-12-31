import { expect, test } from "vitest";
import { MAX_AMOUNT, amountInputValue, formatAmount, groupThousands, parseAmount } from "@/lib/money";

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

test.each([
  ["", ""],
  ["5", "5"],
  ["500", "500"],
  ["5000", "5,000"],
  // What is left after adding or taking away a digit.
  ["5,0000", "50,000"],
  ["1,50", "150"],
  ["1,250,00", "125,000"],
  ["1250 000", "1,250,000"],
  ["007", "7"],
  ["0", "0"],
])("groups %j while it is typed", (typed, grouped) => {
  expect(groupThousands(typed)).toBe(grouped);
});

test.each(["1.5", "50.000", "-5000", "50k", "lots"])("leaves %j for the check to refuse", (typed) => {
  expect(groupThousands(typed)).toBe(typed);
  expect(parseAmount(groupThousands(typed))).toBeNull();
});

test("shows thousands separators", () => {
  expect(formatAmount(1_250_000)).toBe("TZS 1,250,000");
});

test("an amount shown in the edit form reads back as the same amount", () => {
  expect(parseAmount(amountInputValue(1_250_000))).toBe(1_250_000);
  expect(amountInputValue(0)).toBe("");
});
