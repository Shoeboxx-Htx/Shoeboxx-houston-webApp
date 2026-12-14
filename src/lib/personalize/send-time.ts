/**
 * When to deliver a personal email: at the hour (and, for the weekly email,
 * the weekday) this shopper is usually on the site. Pure; times are worked
 * out in the store's time zone.
 */

export const STORE_TIME_ZONE = "America/Chicago";
/** Default when we don't know them yet: early evening. */
export const DEFAULT_SEND_HOUR = 18;
/** Minimum visits before we trust a pattern. */
export const MIN_VISITS_FOR_PATTERN = 5;
/** Never send between 10pm and 8am, whatever the pattern says. */
export const QUIET_HOURS = { start: 22, end: 8 } as const;

function parts(at: Date, tz: string): { hour: number; weekday: number } {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23", weekday: "short" });
  const p = f.formatToParts(at);
  const hour = Number(p.find((x) => x.type === "hour")?.value ?? 0) % 24;
  const wd = p.find((x) => x.type === "weekday")?.value ?? "Sun";
  return { hour, weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd) };
}

function clampQuiet(hour: number): number {
  if (hour >= QUIET_HOURS.start) return QUIET_HOURS.start - 1;
  if (hour < QUIET_HOURS.end) return QUIET_HOURS.end;
  return hour;
}

export interface SendPattern {
  hour: number;
  /** 0 = Sunday; null when there's no clear favorite day. */
  weekday: number | null;
  learned: boolean;
}

/**
 * Their most common visit hour (and weekday, if one day stands out). Visits
 * within the same hour of the same day count once, so one long session
 * doesn't dominate.
 */
export function sendPattern(
  visits: readonly string[],
  opts: { fixedHour?: number | null; tz?: string } = {},
): SendPattern {
  const tz = opts.tz ?? STORE_TIME_ZONE;
  const seen = new Set<string>();
  const hours = new Array<number>(24).fill(0);
  const days = new Array<number>(7).fill(0);
  for (const v of visits) {
    const d = new Date(v);
    if (Number.isNaN(+d)) continue;
    const key = `${d.toISOString().slice(0, 13)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const { hour, weekday } = parts(d, tz);
    hours[hour]++;
    days[weekday]++;
  }
  const total = seen.size;
  const fixed = opts.fixedHour;
  if (total < MIN_VISITS_FOR_PATTERN) {
    return { hour: clampQuiet(fixed ?? DEFAULT_SEND_HOUR), weekday: null, learned: false };
  }
  // Smooth over neighbouring hours so 7:59 and 8:01 count together.
  let bestHour = DEFAULT_SEND_HOUR;
  let bestScore = -1;
  for (let h = 0; h < 24; h++) {
    const s = hours[h] * 2 + hours[(h + 23) % 24] + hours[(h + 1) % 24];
    if (s > bestScore) {
      bestScore = s;
      bestHour = h;
    }
  }
  const topDay = days.indexOf(Math.max(...days));
  const weekday = days[topDay] / total >= 0.3 ? topDay : null;
  return { hour: clampQuiet(fixed ?? bestHour), weekday, learned: fixed == null };
}

/** Offset of `tz` from UTC at `at`, in minutes (e.g. -360 for CST). */
function tzOffsetMinutes(at: Date, tz: string): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
  return Math.round((asUtc - +at) / 60000);
}

/**
 * The next time it is `hour`:00 in the store's time zone, at or after `now`
 * (today if that hour hasn't passed, else tomorrow).
 */
export function nextSendAt(hour: number, now: Date = new Date(), tz: string = STORE_TIME_ZONE): Date {
  const offset = tzOffsetMinutes(now, tz);
  const local = new Date(+now + offset * 60000);
  const target = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hour, 0) - offset * 60000;
  return target >= +now ? new Date(target) : new Date(target + 86_400_000);
}

/** Store-time weekday (0 = Sunday) of `at`. */
export function storeWeekday(at: Date = new Date(), tz: string = STORE_TIME_ZONE): number {
  return parts(at, tz).weekday;
}
