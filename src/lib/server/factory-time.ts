import "server-only";
// Real timestamps on factory calendar days (dates are stored as UTC midnight;
// these helpers turn "10:30 on that factory day" into the right instant).
import { FACTORY_TZ, isoToDate } from "@/lib/format";

/** Offset of the factory time zone from UTC at `at`, in ms (IST = +5:30). */
export function tzOffsetMs(at: Date, tz: string = FACTORY_TZ): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour") % 24, n("minute"), n("second"));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant a factory calendar day ("YYYY-MM-DD") starts. */
export function factoryDayStart(iso: string): Date {
  const midnight = isoToDate(iso) ?? new Date(0);
  return new Date(midnight.getTime() - tzOffsetMs(midnight));
}

/** A real timestamp on a date-only factory day at a local hour (10.5 = 10:30 am). */
export function factoryInstant(day: Date, hours: number): Date {
  const t = day.getTime() + hours * 3_600_000;
  return new Date(t - tzOffsetMs(new Date(t)));
}
