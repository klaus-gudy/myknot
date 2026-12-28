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
