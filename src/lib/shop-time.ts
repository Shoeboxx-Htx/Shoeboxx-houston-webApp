/**
 * Dates on screen, always in the shop's time zone. The server runs in UTC and
 * phones run in their own zone, so an unzoned toLocaleString() showed the
 * wrong hour first and then broke the page's hydration when the two differed.
 */
const STYLES = {
  date: { month: "short", day: "numeric", year: "numeric" },
  time: { hour: "numeric", minute: "2-digit" },
  dateTime: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
  dayTime: { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

export type ShopTimeStyle = keyof typeof STYLES;

export function shopTime(at: string | Date | null | undefined, timeZone: string, style: ShopTimeStyle = "date"): string {
  if (!at) return "";
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { ...STYLES[style], timeZone });
}

/** A calendar date with no time (a drop's release date): never shifts a day. */
export function calendarDate(day: string, long = false): string {
  return new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", {
    month: long ? "long" : "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
