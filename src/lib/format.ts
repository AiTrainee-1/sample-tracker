// Formatting and date helpers (pure: safe on server and client).
//
// Date-only values (planned / actual dates, production dates) are stored as UTC
// midnight of the factory-local calendar day, so a day never shifts when it is
// read back. Timestamps (createdAt, activity) are real instants, shown in the
// factory time zone.
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const FACTORY_TZ = (() => {
  const tz = process.env.NEXT_PUBLIC_FACTORY_TIMEZONE || "Asia/Kolkata";
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return tz;
  } catch {
    return "Asia/Kolkata";
  }
})();

const DAY_MS = 86_400_000;
type DateLike = string | number | Date | null | undefined;

function toDate(value: DateLike): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/* ------------------------------- date-only -------------------------------- */

/** "YYYY-MM-DD" -> Date at UTC midnight. Returns null for invalid input. */
export function isoToDate(iso: string | null | undefined): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Date (UTC midnight) -> "YYYY-MM-DD". */
export function dateToISO(value: DateLike): string {
  const d = toDate(value);
  return d ? d.toISOString().slice(0, 10) : "";
}

/** Today's factory-local calendar date as "YYYY-MM-DD". Call at request time only. */
export function todayISO(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: FACTORY_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return parts; // en-CA formats as YYYY-MM-DD
}

/** Integer day number (days since epoch) for a date-only value. */
export function dayNumber(value: DateLike): number {
  const d = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? isoToDate(value) : toDate(value);
  return d ? Math.floor(d.getTime() / DAY_MS) : NaN;
}

/** b - a in whole days. */
export function diffDays(a: DateLike, b: DateLike): number {
  return dayNumber(b) - dayNumber(a);
}

export function addDays(value: DateLike, days: number): Date {
  const d = toDate(value) ?? new Date(0);
  return new Date(d.getTime() + days * DAY_MS);
}

export function addDaysISO(iso: string, days: number): string {
  return dateToISO(addDays(isoToDate(iso), days));
}

/** Moves forward `days` working days, skipping the weekly-off weekday (0 = Sunday). */
export function addWorkingDays(value: DateLike, days: number, weeklyOff: number | null = 0): Date {
  let d = toDate(value) ?? new Date(0);
  if (weeklyOff === null || weeklyOff < 0 || weeklyOff > 6) return addDays(d, days);
  let left = Math.max(0, Math.round(days));
  while (left > 0) {
    d = addDays(d, 1);
    if (d.getUTCDay() !== weeklyOff) left--;
  }
  return d;
}

/** Rolls a date forward off the weekly-off day. */
export function nextWorkingDay(value: DateLike, weeklyOff: number | null = 0): Date {
  let d = toDate(value) ?? new Date(0);
  if (weeklyOff === null || weeklyOff < 0 || weeklyOff > 6) return d;
  while (d.getUTCDay() === weeklyOff) d = addDays(d, 1);
  return d;
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const shortDateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
const weekdayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
const dateTimeFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true, timeZone: FACTORY_TZ });
const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: FACTORY_TZ });

/** "04 Dec 2026" for date-only values. */
export function formatDate(value: DateLike): string {
  const d = toDate(value);
  return d ? dateFmt.format(d) : "—";
}
/** "04 Dec". */
export function formatDateShort(value: DateLike): string {
  const d = toDate(value);
  return d ? shortDateFmt.format(d) : "—";
}
/** "Fri, 04 Dec". */
export function formatWeekday(value: DateLike): string {
  const d = toDate(value);
  return d ? weekdayFmt.format(d) : "—";
}
/** "Dec 26" for month buckets ("YYYY-MM" or a date). */
export function formatMonth(value: string | Date): string {
  const d = typeof value === "string" && /^\d{4}-\d{2}$/.test(value) ? new Date(`${value}-01T00:00:00Z`) : toDate(value);
  return d ? monthFmt.format(d) : "—";
}
/** "04 Dec 2026, 02:05 pm" in the factory time zone, for timestamps. */
export function formatDateTime(value: DateLike): string {
  const d = toDate(value);
  return d ? dateTimeFmt.format(d) : "—";
}
export function formatTime(value: DateLike): string {
  const d = toDate(value);
  return d ? timeFmt.format(d) : "—";
}

/** Relative wording for a day offset: 0 -> "today", 2 -> "in 2 days", -3 -> "3 days ago". */
export function relativeDays(days: number): string {
  if (!Number.isFinite(days)) return "—";
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/** "3d late" / "on time" / "2d early" for a delay value (positive = late). */
export function delayLabel(delay: number): string {
  if (!Number.isFinite(delay) || delay === 0) return "on time";
  return delay > 0 ? `${delay}d late` : `${-delay}d early`;
}

/** Time-ago for activity feeds ("5 min ago"). Pass `now` from the server. */
export function timeAgo(value: DateLike, now: number): string {
  const d = toDate(value);
  if (!d) return "—";
  const s = Math.max(0, Math.round((now - d.getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(d);
}

/* -------------------------------- numbers --------------------------------- */

const numberFmt = new Intl.NumberFormat("en-IN");
const decimalFmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const moneyFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const moneyFmt2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? "—" : numberFmt.format(Math.round(value));
}
export function formatDecimal(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? "—" : decimalFmt.format(value);
}
/** "₹12,450" (no decimals). */
export function formatMoney(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? "—" : moneyFmt.format(value);
}
/** "₹12.45" for per-piece / per-minute rates. */
export function formatRate(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? "—" : moneyFmt2.format(value);
}
/** Indian short scale: ₹950, ₹12.4K, ₹3.2L, ₹1.4Cr. */
export function formatMoneyCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value < 0 ? "−" : "";
  const v = Math.abs(value);
  if (v >= 1e7) return `${sign}₹${(v / 1e7).toFixed(v >= 1e8 ? 0 : 2)}Cr`;
  if (v >= 1e5) return `${sign}₹${(v / 1e5).toFixed(v >= 1e6 ? 1 : 2)}L`;
  if (v >= 1e3) return `${sign}₹${(v / 1e3).toFixed(1)}K`;
  return `${sign}₹${Math.round(v)}`;
}
/** Ratio (0.82) -> "82%". */
export function formatPercent(ratio: number | null | undefined, digits = 0): string {
  return ratio === null || ratio === undefined || !Number.isFinite(ratio) ? "—" : `${(ratio * 100).toFixed(digits)}%`;
}
/** Signed with a real minus sign: "+₹1,200" / "−₹300". */
export function formatSignedMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value >= 0 ? "+" : "−"}${moneyFmt.format(Math.abs(value))}`;
}
export function safeRatio(a: number, b: number): number {
  return b > 0 ? a / b : 0;
}

/* --------------------------------- misc ----------------------------------- */

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "?"
  );
}

/** Only allow same-site relative redirects (prevents open redirects via ?from=). */
export function safeRedirectPath(path: unknown, fallback: string): string {
  if (typeof path !== "string") return fallback;
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return fallback;
  return path;
}

/** 1536 -> "1.5 KB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const v = bytes / 1024 ** i;
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}
