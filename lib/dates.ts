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
