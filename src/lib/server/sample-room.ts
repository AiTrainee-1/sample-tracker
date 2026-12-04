import "server-only";
import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { ATTENDANCE_META } from "@/lib/domain";
import { addDaysISO, formatDate, formatDateShort, isoToDate } from "@/lib/format";
import { ProductionLog } from "@/lib/models/production-log";
import { sumDays, type DayMetrics } from "@/lib/production";
import type { ProductionLogView, TailorView } from "@/lib/types";
import { firstParam } from "@/lib/validations";
import { listTailors } from "@/lib/server/data";
import { tailorColorMap } from "@/components/sample-room/calc";

/* ------------------------------------------------------------------ periods */

export type PeriodPreset = "week" | "month" | "30d" | "lastmonth" | "custom";
export type Period = { from: string; to: string; preset: PeriodPreset; label: string; dayCount: number };

export const PERIOD_PRESETS: Array<{ key: Exclude<PeriodPreset, "custom">; label: string }> = [
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "30d", label: "Last 30 days" },
  { key: "lastmonth", label: "Last month" },
];

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const validIso = (v: string | undefined): v is string => !!v && ISO_RE.test(v) && isoToDate(v) !== null;

/** Monday of the week containing `iso`. */
export function weekStart(iso: string): string {
  const d = isoToDate(iso)!;
  return addDaysISO(iso, -((d.getUTCDay() + 6) % 7));
}

export function dayCount(from: string, to: string): number {
  return Math.round((isoToDate(to)!.getTime() - isoToDate(from)!.getTime()) / 86_400_000) + 1;
}

/** Resolves ?preset / ?from / ?to into an inclusive date range that never runs past today. */
export function resolvePeriod(
  sp: Record<string, string | string[] | undefined>,
  today: string,
  fallback: Exclude<PeriodPreset, "custom"> = "30d",
): Period {
  const fromParam = firstParam(sp.from);
  const toParam = firstParam(sp.to);
  const presetParam = firstParam(sp.preset);

  if (validIso(fromParam) || validIso(toParam)) {
    let from = validIso(fromParam) ? fromParam : validIso(toParam) ? addDaysISO(toParam, -29) : addDaysISO(today, -29);
    let to = validIso(toParam) ? toParam : today;
    if (to > today) to = today;
    if (from > to) [from, to] = [to, from];
    if (from > today) from = today;
    if (dayCount(from, to) > 400) from = addDaysISO(to, -399);
    return { from, to, preset: "custom", label: `${formatDate(from)} – ${formatDate(to)}`, dayCount: dayCount(from, to) };
  }

  const preset = (PERIOD_PRESETS.some((p) => p.key === presetParam) ? presetParam : fallback) as Exclude<PeriodPreset, "custom">;
  let from: string;
  let to = today;
  switch (preset) {
    case "week":
      from = weekStart(today);
      break;
    case "month":
      from = `${today.slice(0, 8)}01`;
      break;
    case "lastmonth": {
      to = addDaysISO(`${today.slice(0, 8)}01`, -1);
      from = `${to.slice(0, 8)}01`;
      break;
    }
    default:
      from = addDaysISO(today, -29);
  }
  return { from, to, preset, label: PERIOD_PRESETS.find((p) => p.key === preset)!.label, dayCount: dayCount(from, to) };
}

/** Every date from `from` to `to` inclusive. */
export function listDays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from, guard = 0; d <= to && guard < 400; d = addDaysISO(d, 1), guard++) out.push(d);
  return out;
}

/** Days to plot: the weekly-off day is dropped unless someone actually worked on it. */
export function workingDays(from: string, to: string, weeklyOff: number, logs: ProductionLogView[]): string[] {
  const logged = new Set(logs.map((l) => l.date));
  return listDays(from, to).filter((d) => isoToDate(d)!.getUTCDay() !== weeklyOff || logged.has(d));
}

/* ------------------------------------------------------------------ tailors */

/** Every tailor (active first, then by code) and the stable chart colour of each. */
export async function loadTailorsWithColors(): Promise<{ tailors: TailorView[]; colors: Map<string, string> }> {
  const tailors = await listTailors(true);
  return { tailors, colors: tailorColorMap(tailors) };
}

/** Whether a tailor has any production history (then the record can only be deactivated). */
export async function tailorHasLogs(tailorId: string): Promise<boolean> {
  if (!Types.ObjectId.isValid(tailorId)) return false;
  await connectDB();
  return !!(await ProductionLog.exists({ tailor: new Types.ObjectId(tailorId) }));
}

export type TailorStat = {
  tailor: TailorView;
  color: string;
  /** Attendance-weighted days (present = 1, half day = 0.5). */
  daysPresent: number;
  daysLogged: number;
  absentDays: number;
  metrics: DayMetrics;
  piecesPerDay: number;
  logs: ProductionLogView[];
};

const attendanceDays = (logs: ProductionLogView[]) => logs.reduce((s, l) => s + (ATTENDANCE_META[l.attendance]?.factor ?? 0), 0);

/**
 * Per-tailor roll-up of a set of logs. Tailors with no logs are kept when they
 * are active (they show as idle); inactive tailors only when they have logs.
 */
export function statsByTailor(tailors: TailorView[], logs: ProductionLogView[], colors: Map<string, string>): TailorStat[] {
  const byTailor = new Map<string, ProductionLogView[]>();
  for (const l of logs) {
    const list = byTailor.get(l.tailorId) ?? [];
    list.push(l);
    byTailor.set(l.tailorId, list);
  }
  const out: TailorStat[] = [];
  for (const t of tailors) {
    const list = byTailor.get(t.id) ?? [];
    if (!list.length && !t.active) continue;
    const metrics = sumDays(list.map((l) => l.metrics));
    const daysPresent = attendanceDays(list);
    out.push({
      tailor: t,
      color: colors.get(t.id) ?? "#98a2b3",
      daysPresent,
      daysLogged: list.length,
      absentDays: list.filter((l) => l.attendance === "absent").length,
      metrics,
      piecesPerDay: daysPresent > 0 ? metrics.pieces / daysPresent : 0,
      logs: list,
    });
  }
  return out;
}

export type DayStat = { date: string; label: string; metrics: DayMetrics; present: number; logged: number };

export function statsByDay(days: string[], logs: ProductionLogView[]): DayStat[] {
  const byDay = new Map<string, ProductionLogView[]>();
  for (const l of logs) {
    const list = byDay.get(l.date) ?? [];
    list.push(l);
    byDay.set(l.date, list);
  }
  return days.map((date) => {
    const list = byDay.get(date) ?? [];
    return {
      date,
      label: formatDateShort(date),
      metrics: sumDays(list.map((l) => l.metrics)),
      present: list.filter((l) => l.attendance !== "absent").length,
      logged: list.length,
    };
  });
}

/** Rounds a ratio for chart data (keeps 3 decimals so tooltips show whole percents). */
export const ratio = (v: number) => Math.round(v * 1000) / 1000;
export const money = (v: number) => Math.round(v);
