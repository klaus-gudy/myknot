import { expect, test } from "vitest";
import { formatTime } from "@/lib/dates";

test("a moment is shown in Tanzanian time, also just after midnight there", () => {
  expect(formatTime(new Date("2026-12-27T11:05:00Z"))).toBe("Dec 27, 2026, 14:05");
  expect(formatTime(new Date("2026-12-27T21:07:00Z"))).toBe("Dec 28, 2026, 00:07");
});
