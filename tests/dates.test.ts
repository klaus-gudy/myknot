import { expect, test } from "vitest";
import { formatTime, startOfWeek } from "@/lib/dates";

test("a moment is shown in Tanzanian time, also just after midnight there", () => {
  expect(formatTime(new Date("2026-12-27T11:05:00Z"))).toBe("Dec 27, 2026, 14:05");
  expect(formatTime(new Date("2026-12-27T21:07:00Z"))).toBe("Dec 28, 2026, 00:07");
});

test("a week starts on Monday at midnight in Tanzania", () => {
  const monday = new Date("2026-12-27T21:00:00Z");
  expect(startOfWeek(monday)).toEqual(monday);
  expect(startOfWeek(new Date("2027-01-03T20:59:59Z"))).toEqual(monday);
  expect(startOfWeek(new Date("2026-12-27T20:59:59Z"))).toEqual(new Date("2026-12-20T21:00:00Z"));
});
