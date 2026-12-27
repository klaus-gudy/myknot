import { expect, test } from "vitest";
import { formatDay, formatTime, parseDay, todayInTanzania } from "@/lib/dates";

test("today follows Tanzania, three hours ahead of UTC", () => {
  expect(todayInTanzania(new Date("2026-12-27T20:59:59Z"))).toBe("2026-12-27");
  expect(todayInTanzania(new Date("2026-12-27T21:00:00Z"))).toBe("2026-12-28");
});

test("a day keeps its date when read and shown", () => {
  expect(parseDay("2026-12-01")).toEqual(new Date("2026-12-01T00:00:00Z"));
  expect(formatDay(parseDay("2026-12-01")!)).toBe("Dec 1, 2026");
});

test("a moment is shown in Tanzanian time, also just after midnight there", () => {
  expect(formatTime(new Date("2026-12-27T11:05:00Z"))).toBe("Dec 27, 2026, 14:05");
  expect(formatTime(new Date("2026-12-27T21:07:00Z"))).toBe("Dec 28, 2026, 00:07");
});

test.each(["", "2026-02-30", "2026-13-01", "27/12/2026", "2026-1-5", "2026-12-27T10:00", "+02026-12-27"])(
  "refuses %j",
  (input) => {
    expect(parseDay(input)).toBeNull();
  },
);
