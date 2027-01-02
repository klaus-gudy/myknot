const TIME_ZONE = "Africa/Dar_es_Salaam";

const timeFormat = new Intl.DateTimeFormat("en", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Shows a moment in Tanzanian time, wherever the code runs, as "Dec 27, 2026, 14:05". */
export function formatTime(moment: Date): string {
  return timeFormat.format(moment);
}

const HOUR = 60 * 60 * 1000;
/** Tanzania is three hours ahead of UTC all year. */
const TANZANIA_OFFSET = 3 * HOUR;

/** The moment the week holding `moment` began: Monday at midnight in Tanzania. */
export function startOfWeek(moment: Date): Date {
  const local = new Date(moment.getTime() + TANZANIA_OFFSET);
  const daysSinceMonday = (local.getUTCDay() + 6) % 7;
  const monday = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysSinceMonday);
  return new Date(monday - TANZANIA_OFFSET);
}

const FIRST_HOUR = 9;
const LAST_HOUR = 19;

const hourInTanzania = (moment: Date) => new Date(moment.getTime() + TANZANIA_OFFSET).getUTCHours();

/** Whether it is a decent time to send someone a message: 9:00 to 19:00 in Tanzania. */
export function isDaytime(moment: Date): boolean {
  const hour = hourInTanzania(moment);
  return hour >= FIRST_HOUR && hour < LAST_HOUR;
}

/** The moment itself in daytime, otherwise the next 9:00 in Tanzania. */
export function nextDaytime(moment: Date): Date {
  if (isDaytime(moment)) return moment;
  const local = new Date(moment.getTime() + TANZANIA_OFFSET);
  const tomorrow = hourInTanzania(moment) >= LAST_HOUR ? 1 : 0;
  const morning = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + tomorrow, FIRST_HOUR);
  return new Date(morning - TANZANIA_OFFSET);
}

/** How long ago in whole days, by the calendar in Tanzania: "today", "yesterday" or "3 days ago". */
export function daysAgo(moment: Date, now: Date): string {
  const day = (m: Date) => Math.floor((m.getTime() + TANZANIA_OFFSET) / (24 * HOUR));
  const days = day(now) - day(moment);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

const dayFormat = new Intl.DateTimeFormat("en", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

/** Shows a day without a time, which is stored as midnight UTC, as "Dec 27, 2026". */
export const formatDay = (day: Date) => dayFormat.format(day);

/** How far away such a day is, by the calendar in Tanzania: "today", "in 5 days" or "5 days ago". */
export function daysUntil(day: Date, now: Date): string {
  const days = Math.round(day.getTime() / (24 * HOUR)) - Math.floor((now.getTime() + TANZANIA_OFFSET) / (24 * HOUR));
  if (days === 0) return "today";
  const count = `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"}`;
  return days > 0 ? `in ${count}` : `${count} ago`;
}

/** A moment as its parts in Tanzania, like "2027-06-12 14:05". */
export const localTime = (moment: Date) => new Date(moment.getTime() + TANZANIA_OFFSET).toISOString().slice(0, 16).replace("T", " ");

/** When a day typed as "2027-06-12" begins in Tanzania. Undefined for anything else. */
export function startOfDay(day: unknown): Date | undefined {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const moment = new Date(Date.parse(day) - TANZANIA_OFFSET);
  return Number.isNaN(moment.getTime()) || localTime(moment).slice(0, 10) !== day ? undefined : moment;
}

/** The end of the day that began then. */
export const endOfDay = (start: Date) => new Date(start.getTime() + 24 * HOUR);
