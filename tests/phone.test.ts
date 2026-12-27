import { expect, test } from "vitest";
import { formatPhone, normalizePhone } from "@/lib/phone";

test.each([
  "0712345678",
  "0712 345 678",
  "0712-345-678",
  "(0712) 345.678",
  "712345678",
  "255712345678",
  "255 712 345 678",
  "2550712345678",
  "+255712345678",
  "+255 0712 345 678",
  "00255712345678",
  "00255 712 345 678",
  "  0712345678  ",
])("%j is the same number", (typed) => {
  expect(normalizePhone(typed)).toBe("+255712345678");
});

test.each(["", "0", "071234567", "07123456789", "25571234567", "lots", "0712345678 / 0713000111"])(
  "%j is refused",
  (typed) => {
    expect(normalizePhone(typed)).toBeNull();
  },
);

test("other countries need their code", () => {
  expect(normalizePhone("+254712345678")).toBe("+254712345678");
  expect(normalizePhone("00254712345678")).toBe("+254712345678");
  expect(normalizePhone("254712345678")).toBeNull();
});

test("numbers are shown as people here type them, and can be typed back in", () => {
  expect(formatPhone("+255712345678")).toBe("0712 345 678");
  expect(formatPhone("+254712345678")).toBe("+254 712 345678");
  for (const phone of ["+255712345678", "+255222123456", "+254712345678", "+447911123456"]) {
    expect(normalizePhone(formatPhone(phone))).toBe(phone);
  }
});
