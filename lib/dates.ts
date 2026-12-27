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
