// Two kinds of date. A day without a time, like the day a payment arrived, is
// written as "2026-12-27" in forms and stored as a Postgres date, which Prisma
// reads as midnight UTC. A moment, like when someone joined, has a time too.

const TIME_ZONE = "Africa/Dar_es_Salaam";

const isoDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today in Tanzania as "2026-12-27", wherever the code runs. */
export function todayInTanzania(now = new Date()): string {
  return isoDay.format(now);
}

/** Reads "2026-12-27". Returns null for anything else, including days that don't exist. */
export function parseDay(input: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) return null;
  const day = new Date(`${input}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(input) ? day : null;
}

const dayFormat = new Intl.DateTimeFormat("en", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** Shows a stored day as "Dec 27, 2026". */
export function formatDay(day: Date): string {
  return dayFormat.format(day);
}

const timeFormat = new Intl.DateTimeFormat("en", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Shows a moment in Tanzanian time, as "Dec 27, 2026, 14:05". */
export function formatTime(moment: Date): string {
  return timeFormat.format(moment);
}
