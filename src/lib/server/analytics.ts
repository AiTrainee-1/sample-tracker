import "server-only";
// Executive (MD portal) analytics. Everything is computed in JS on top of the
// data.ts loaders: data volumes are small (hundreds of samples), so one load of
// all samples / orders per request is cheaper than many aggregation queries.
import { cache } from "react";
import {
  COST_CATEGORIES,
  COST_LABEL,
  DEFAULT_STAGES,
  DEPARTMENTS,
  DEPARTMENT_KEYS,
  OPEN_SAMPLE_STATUSES,
  SAMPLE_STATUSES,
  type ConversionBucket,
  type CostCategory,
  type DepartmentKey,
  type SampleStatus,
  type SkillGrade,
} from "@/lib/domain";
import { addDaysISO, dayNumber, diffDays, FACTORY_TZ, formatDateShort, formatMonth, isoToDate } from "@/lib/format";
import { allocateWage, sumDays, type DayMetrics } from "@/lib/production";
import { getSettings } from "@/lib/server/core";
import { getToday, labourBySample, listBuyers, loadOrders, loadProductionLogs, loadSamples } from "@/lib/server/data";
import type { BuyerRef, BuyerView, OrderView, ProductionLogView, SampleView } from "@/lib/types";

/* ------------------------------------------------------------------ basics */

/** "Good morning" / "Good afternoon" / "Good evening" in the factory time zone. */
export function greetingFor(now: number): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: FACTORY_TZ }).format(new Date(now)));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const OPEN = new Set<SampleStatus>(OPEN_SAMPLE_STATUSES);
/** Still being made (planned / in progress / on hold). */
export const isLive = (s: SampleView) => OPEN.has(s.status);
/** Worst of "current stage overdue" and "dispatch projected late". */
export const slipOf = (s: SampleView) => Math.max(s.delayDays, s.projectedSlipDays);
export const isDelayed = (s: SampleView) => isLive(s) && slipOf(s) > 0;

const avg = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round1 = (n: number) => Math.round(n * 10) / 10;
const inRange = (d: string | null | undefined, from: string, to: string): d is string => !!d && d >= from && d <= to;

export function monthStartISO(today: string): string {
  return `${today.slice(0, 7)}-01`;
}

/** Monday of the week containing `iso`. */
export function weekStartISO(iso: string): string {
  // Day 0 (1970-01-01) was a Thursday, so (n + 3) % 7 is 0 on Mondays.
  return addDaysISO(iso, -((((dayNumber(iso) + 3) % 7) + 7) % 7));
}

function previousMonth(today: string): { from: string; to: string } {
  const thisMonth = monthStartISO(today);
  const to = addDaysISO(thisMonth, -1);
  return { from: monthStartISO(to), to };
}

/* ----------------------------------------------------------------- dataset */

export type MdDataset = {
  samples: SampleView[];
  orders: OrderView[];
  buyers: BuyerView[];
  windowDays: number;
  today: string;
};

/** All samples, orders and buyers once per request. */
export const loadMdDataset = cache(async (): Promise<MdDataset> => {
  const [samples, buyers, settings] = await Promise.all([loadSamples({}, { sort: { createdAt: 1 } }), listBuyers(true), getSettings()]);
  const orders = await loadOrders({}, samples);
  return { samples, orders, buyers, windowDays: settings.conversionWindowDays, today: getToday() };
});

/* -------------------------------------------------------------- conversion */

export type ConversionTally = {
  counts: Record<ConversionBucket, number>;
  orders: number;
  finalSubmitted: number;
  /** Orders whose window has closed or that were decided (the rate's denominator). */
  decided: number;
  /** converted_on_time ÷ decided; null when nothing is decided yet. */
  rate: number | null;
  poValue: number;
  converted: number;
  avgDaysToPo: number | null;
};

export function tallyConversion(orders: OrderView[]): ConversionTally {
  const counts: Record<ConversionBucket, number> = { not_submitted: 0, in_window: 0, overdue: 0, converted_on_time: 0, converted_late: 0, lost: 0 };
  let poValue = 0;
  let finalSubmitted = 0;
  let converted = 0;
  const days: number[] = [];
  for (const o of orders) {
    counts[o.conversion.bucket]++;
    if (o.conversion.finalSubmittedAt) finalSubmitted++;
    if (o.conversion.status === "converted") {
      converted++;
      poValue += o.conversion.poValueInr ?? 0;
      if (o.conversion.elapsedDays !== null) days.push(o.conversion.elapsedDays);
    }
  }
  const decided = counts.converted_on_time + counts.converted_late + counts.lost + counts.overdue;
  return {
    counts,
    orders: orders.length,
    finalSubmitted,
    decided,
    rate: decided > 0 ? counts.converted_on_time / decided : null,
    poValue,
    converted,
    avgDaysToPo: avg(days),
  };
}

const liveOrders = (orders: OrderView[]) => orders.filter((o) => !o.cancelled);

/* ------------------------------------------------------------------- spend */

export type SpendKey = CostCategory | "stitching";
export type SpendBreakdown = {
  rows: Array<{ key: SpendKey; label: string; value: number }>;
  material: number;
  labour: number;
  total: number;
};

/** Material costs dated in the period (by category) + sample-room wages paid in the period. */
export function periodSpend(samples: SampleView[], logs: ProductionLogView[], from: string, to: string): SpendBreakdown {
  const byCat = new Map<CostCategory, number>();
  for (const s of samples) for (const c of s.costs) if (inRange(c.date, from, to)) byCat.set(c.category, (byCat.get(c.category) ?? 0) + c.amount);
  const labour = logs.reduce((sum, l) => sum + l.wage, 0);
  const material = [...byCat.values()].reduce((a, b) => a + b, 0);
  const rows: SpendBreakdown["rows"] = [
    ...COST_CATEGORIES.map((c) => ({ key: c.key as SpendKey, label: c.label, value: byCat.get(c.key) ?? 0 })),
    { key: "stitching", label: COST_LABEL.stitching, value: labour },
  ];
  return { rows, material, labour, total: material + labour };
}

/* ---------------------------------------------------------------- overview */

export type WeekDispatch = { week: string; label: string; onTime: number; late: number };
export type LocationCount = { key: DepartmentKey | "buyer"; label: string; count: number };

export async function getExecutiveOverview() {
  const { samples, orders, buyers, today, windowDays } = await loadMdDataset();
  const monthFrom = monthStartISO(today);
  const logs = await loadProductionLogs(monthFrom, today);

  const live = samples.filter(isLive);
  const delayed = live.filter(isDelayed).sort((a, b) => slipOf(b) - slipOf(a) || b.delayDays - a.delayDays);
  const active = liveOrders(orders);
  const conversion = tallyConversion(active);
  const submitted = samples.filter((s) => s.status === "submitted");

  // On-time dispatch over the last 90 days.
  const from90 = addDaysISO(today, -89);
  const dispatched90 = samples.filter((s) => inRange(s.actualDispatch, from90, today) && s.plannedDispatch);
  const onTime90 = dispatched90.filter((s) => s.actualDispatch! <= s.plannedDispatch!).length;

  // Dispatches per week, last 12 weeks (Monday-based).
  const firstWeek = addDaysISO(weekStartISO(today), -7 * 11);
  const weeks: WeekDispatch[] = Array.from({ length: 12 }, (_, i) => {
    const week = addDaysISO(firstWeek, 7 * i);
    return { week, label: formatDateShort(week), onTime: 0, late: 0 };
  });
  for (const s of samples) {
    if (!inRange(s.actualDispatch, firstWeek, today)) continue;
    const w = weeks[Math.floor(diffDays(firstWeek, s.actualDispatch) / 7)];
    if (!w) continue;
    if (s.plannedDispatch && s.actualDispatch > s.plannedDispatch) w.late++;
    else w.onTime++;
  }

  // Where the open samples are right now.
  const byDept = new Map<DepartmentKey, number>();
  for (const s of live) {
    const dep = s.current?.department ?? "merchandising";
    byDept.set(dep, (byDept.get(dep) ?? 0) + 1);
  }
  const locations: LocationCount[] = [
    ...DEPARTMENT_KEYS.map((k) => ({ key: k, label: DEPARTMENTS[k].label, count: byDept.get(k) ?? 0 })),
    { key: "buyer" as const, label: "With buyer", count: submitted.length },
  ];

  const statusCounts = Object.fromEntries(SAMPLE_STATUSES.map((st) => [st, 0])) as Record<SampleStatus, number>;
  for (const s of samples) statusCounts[s.status]++;

  const oldestSubmittedDays = submitted.reduce((m, s) => (s.actualDispatch ? Math.max(m, diffDays(s.actualDispatch, today)) : m), 0);
  const closingSoon = active.filter((o) => o.conversion.bucket === "in_window" && (o.conversion.daysLeft ?? 99) < 10).length;

  return {
    today,
    windowDays,
    kpi: {
      activeBuyers: buyers.filter((b) => b.active).length,
      buyersWithWork: new Set(live.map((s) => s.buyer.id)).size,
      stylesInDevelopment: active.filter((o) => o.conversion.status === "open").length,
      awaitingPo: conversion.counts.in_window,
      samplesInWork: live.length,
      inProgress: live.filter((s) => s.status === "in_progress").length,
      onHold: live.filter((s) => s.status === "on_hold").length,
      delayed: delayed.length,
      awaitingFeedback: submitted.length,
      oldestSubmittedDays,
      onTimeRate: dispatched90.length ? onTime90 / dispatched90.length : null,
      onTime90,
      dispatched90: dispatched90.length,
      conversionRate: conversion.rate,
      convertedOnTime: conversion.counts.converted_on_time,
      decided: conversion.decided,
      poValue: conversion.poValue,
      converted: conversion.converted,
      closingSoon,
    },
    spend: periodSpend(samples, logs, monthFrom, today),
    weeks,
    locations,
    statusCounts,
    totalSamples: samples.length,
    funnel: {
      developed: active.length,
      submitted: conversion.finalSubmitted,
      onTime: conversion.counts.converted_on_time,
      late: conversion.counts.converted_late,
    },
    topDelayed: delayed.slice(0, 8),
  };
}

/* ---------------------------------------------------------------- pipeline */

export type PipelineOrder = { order: OrderView; samples: SampleView[]; live: number; delayed: number };
export type PipelineBuyer = { buyer: BuyerRef; orders: PipelineOrder[]; live: number; delayed: number; samples: number };
export type MatrixRow = { department: DepartmentKey; label: string; completed: number; inProgress: number; pending: number; delayed: number };
export type StageDuration = { key: string; label: string; planned: number; actual: number; count: number };
export type DeptAttribution = { department: DepartmentKey; label: string; avgOverrun: number; late: number; completed: number };
export type OverdueGroup = { department: DepartmentKey; label: string; samples: SampleView[] };

const SHORT_STAGE: Record<string, string> = {
  techpack: "Tech pack",
  pattern: "Pattern",
  yarn: "Yarn sourcing",
  knitting: "Knitting",
  dyeing: "Dyeing",
  compacting: "Compacting",
  cutting: "Cutting",
  printing: "Printing",
  embroidery: "Embroidery",
  stitching: "Stitching",
  checking: "Checking",
  finishing: "Iron & pack",
  dispatch: "Dispatch",
  feedback: "Buyer feedback",
};
const STAGE_ORDER = new Map(DEFAULT_STAGES.map((s, i) => [s.key, i]));

export async function getPipeline() {
  const { samples, orders, today } = await loadMdDataset();
  const active = samples.filter((s) => s.status !== "cancelled");
  const live = active.filter(isLive);

  /* drill-down: buyer → open orders → samples */
  const samplesByOrder = new Map<string, SampleView[]>();
  for (const s of active) {
    const list = samplesByOrder.get(s.orderId) ?? [];
    list.push(s);
    samplesByOrder.set(s.orderId, list);
  }
  const byBuyer = new Map<string, PipelineBuyer>();
  for (const o of orders) {
    if (o.cancelled || o.conversion.status !== "open") continue;
    const list = samplesByOrder.get(o.id) ?? [];
    const entry: PipelineOrder = { order: o, samples: list, live: list.filter(isLive).length, delayed: list.filter(isDelayed).length };
    const b = byBuyer.get(o.buyer.id) ?? { buyer: o.buyer, orders: [], live: 0, delayed: 0, samples: 0 };
    b.orders.push(entry);
    b.live += entry.live;
    b.delayed += entry.delayed;
    b.samples += list.length;
    byBuyer.set(o.buyer.id, b);
  }
  const tree = [...byBuyer.values()].sort((a, b) => a.buyer.name.localeCompare(b.buyer.name));
  for (const b of tree) b.orders.sort((x, y) => y.delayed - x.delayed || x.order.code.localeCompare(y.order.code));

  /* stage health matrix (buyer feedback excluded: that time sits with the buyer) */
  const matrix = new Map<DepartmentKey, MatrixRow>(
    DEPARTMENT_KEYS.map((k) => [k, { department: k, label: DEPARTMENTS[k].label, completed: 0, inProgress: 0, pending: 0, delayed: 0 }]),
  );
  /* planned vs actual per stage, and department attribution, over completed stages */
  const durations = new Map<string, { label: string; planned: number[]; actual: number[]; seq: number }>();
  const attribution = new Map<DepartmentKey, { overrun: number[]; late: number }>();
  let completedStages = 0;
  let lateStages = 0;

  for (const s of active) {
    const sampleLive = isLive(s);
    for (const st of s.stages) {
      if (st.status === "skipped") continue;
      if (st.status === "completed") {
        const d = durations.get(st.key) ?? { label: SHORT_STAGE[st.key] ?? st.name, planned: [], actual: [], seq: st.seq };
        d.planned.push(st.plannedDays);
        d.actual.push(st.actualDays ?? st.plannedDays);
        durations.set(st.key, d);
      }
      if (st.key === "feedback") continue;
      const row = matrix.get(st.department);
      if (st.status === "completed") {
        if (row) row.completed++;
        completedStages++;
        if (st.delayDays > 0) lateStages++;
        const a = attribution.get(st.department) ?? { overrun: [], late: 0 };
        a.overrun.push(st.overrunDays);
        if (st.delayDays > 0) a.late++;
        attribution.set(st.department, a);
      } else if (sampleLive && row) {
        if (st.delayDays > 0) row.delayed++;
        else if (st.status === "in_progress" || st.status === "on_hold") row.inProgress++;
        else row.pending++;
      }
    }
  }

  const stageDurations: StageDuration[] = [...durations.entries()]
    .sort(([ka, a], [kb, b]) => (STAGE_ORDER.get(ka) ?? 100 + a.seq) - (STAGE_ORDER.get(kb) ?? 100 + b.seq))
    .map(([key, d]) => ({ key, label: d.label, planned: round1(avg(d.planned) ?? 0), actual: round1(avg(d.actual) ?? 0), count: d.planned.length }));

  const departments: DeptAttribution[] = [...attribution.entries()]
    .map(([department, a]) => ({
      department,
      label: DEPARTMENTS[department].label,
      avgOverrun: round1(avg(a.overrun) ?? 0),
      late: a.late,
      completed: a.overrun.length,
    }))
    .sort((a, b) => b.avgOverrun - a.avgOverrun || b.late - a.late);

  /* overdue now, grouped by the department holding the sample */
  const overdue = live.filter((s) => s.delayDays > 0).sort((a, b) => b.delayDays - a.delayDays);
  const groups = new Map<DepartmentKey, SampleView[]>();
  for (const s of overdue) {
    const dep = s.current?.department ?? "merchandising";
    groups.set(dep, [...(groups.get(dep) ?? []), s]);
  }
  const overdueGroups: OverdueGroup[] = DEPARTMENT_KEYS.filter((k) => groups.has(k)).map((k) => ({ department: k, label: DEPARTMENTS[k].label, samples: groups.get(k)! }));

  return {
    today,
    kpi: {
      openOrders: tree.reduce((n, b) => n + b.orders.length, 0),
      samplesInWork: live.length,
      overdueNow: overdue.length,
      dispatchAtRisk: live.filter((s) => s.projectedSlipDays > 0).length,
      completedStages,
      lateStages,
    },
    tree,
    matrix: [...matrix.values()],
    stageDurations,
    departments,
    overdueGroups,
  };
}

/* -------------------------------------------------------------- production */

export type PresetKey = "week" | "month" | "last30" | "lastMonth";
export type Period = { from: string; to: string; preset: PresetKey | null };

export function periodPresets(today: string): Array<{ key: PresetKey; label: string; from: string; to: string }> {
  const last = previousMonth(today);
  return [
    { key: "week", label: "This week", from: weekStartISO(today), to: today },
    { key: "month", label: "This month", from: monthStartISO(today), to: today },
    { key: "last30", label: "Last 30 days", from: addDaysISO(today, -29), to: today },
    { key: "lastMonth", label: "Last month", from: last.from, to: last.to },
  ];
}

const MAX_SPAN_DAYS = 366;

/** ?from=YYYY-MM-DD&to=YYYY-MM-DD with a safe default (first of this month → today). */
export function resolvePeriod(search: Record<string, string | string[] | undefined>, today: string): Period {
  const pick = (v: string | string[] | undefined) => (typeof v === "string" && isoToDate(v) ? v : null);
  let from = pick(search.from) ?? monthStartISO(today);
  let to = pick(search.to) ?? today;
  if (from > to) [from, to] = [to, from];
  if (diffDays(from, to) >= MAX_SPAN_DAYS) from = addDaysISO(to, -(MAX_SPAN_DAYS - 1));
  const preset = periodPresets(today).find((p) => p.from === from && p.to === to)?.key ?? null;
  return { from, to, preset };
}

export type DailyPoint = { key: string; label: string; pieces: number; efficiency: number | null; wage: number; output: number };
export type TailorRow = { id: string; code: string; name: string; grade: SkillGrade; daysPresent: number; metrics: DayMetrics };
export type CostlySample = { sample: SampleView; material: number; labour: number; total: number; perPiece: number };

export async function getProductionReport(period: Period) {
  const { samples, today } = await loadMdDataset();
  const logs = await loadProductionLogs(period.from, period.to);
  const totals = sumDays(logs.map((l) => l.metrics));

  /* daily series (weekly buckets for long ranges so bars stay readable) */
  const span = diffDays(period.from, period.to) + 1;
  const weekly = span > 62;
  const bucketOf = (date: string) => (weekly ? weekStartISO(date) : date);
  const buckets = new Map<string, DayMetrics[]>();
  for (let d = period.from; d <= period.to; d = addDaysISO(d, 1)) if (!buckets.has(bucketOf(d))) buckets.set(bucketOf(d), []);
  for (const l of logs) buckets.get(bucketOf(l.date))?.push(l.metrics);
  const daily: DailyPoint[] = [...buckets.entries()].map(([key, list]) => {
    const m = sumDays(list);
    return {
      key,
      label: weekly ? `Wk ${formatDateShort(key)}` : formatDateShort(key),
      pieces: m.pieces,
      efficiency: m.availableMinutes > 0 ? Math.round(m.efficiency * 1000) / 1000 : null,
      wage: Math.round(m.wage),
      output: Math.round(m.outputValue),
    };
  });

  /* per tailor */
  const byTailor = new Map<string, { row: Omit<TailorRow, "metrics">; days: DayMetrics[] }>();
  for (const l of logs) {
    const t = byTailor.get(l.tailorId) ?? { row: { id: l.tailorId, code: l.tailorCode, name: l.tailorName, grade: l.grade, daysPresent: 0 }, days: [] };
    t.row.daysPresent += l.attendance === "present" ? 1 : l.attendance === "half_day" ? 0.5 : 0;
    t.days.push(l.metrics);
    byTailor.set(l.tailorId, t);
  }
  const tailors: TailorRow[] = [...byTailor.values()]
    .map((t) => ({ ...t.row, metrics: sumDays(t.days) }))
    .sort((a, b) => b.metrics.coverage - a.metrics.coverage || a.name.localeCompare(b.name));

  /* spend + costliest samples in the period (material dated in period + wage allocated by earned minutes) */
  const spend = periodSpend(samples, logs, period.from, period.to);
  const labour = new Map<string, number>();
  for (const l of logs) for (const [id, cost] of allocateWage(l.wage, l.lines)) labour.set(id, (labour.get(id) ?? 0) + cost);
  const costly: CostlySample[] = [];
  for (const s of samples) {
    const material = s.costs.filter((c) => inRange(c.date, period.from, period.to)).reduce((sum, c) => sum + c.amount, 0);
    const lab = labour.get(s.id) ?? 0;
    const total = material + lab;
    if (total > 0) costly.push({ sample: s, material, labour: lab, total, perPiece: s.quantity > 0 ? total / s.quantity : total });
  }
  costly.sort((a, b) => b.total - a.total);

  return { today, period, logs: logs.length, weekly, totals, daily, tailors, spend, costliest: costly.slice(0, 10) };
}

/* -------------------------------------------------------------- conversion */

export type WindowRow = { order: OrderView; daysLeft: number; elapsed: number; consumed: number };
export type BuyerConversion = { buyer: BuyerRef; tally: ConversionTally };

export async function getConversionAnalytics() {
  const { orders, buyers, today, windowDays } = await loadMdDataset();
  const active = liveOrders(orders);
  const overall = tallyConversion(active);

  const byBuyer = new Map<string, OrderView[]>();
  for (const o of active) byBuyer.set(o.buyer.id, [...(byBuyer.get(o.buyer.id) ?? []), o]);
  const buyerRows: BuyerConversion[] = buyers
    .filter((b) => byBuyer.has(b.id))
    .map((b) => ({ buyer: { id: b.id, name: b.name, code: b.code, colorIndex: b.colorIndex, country: b.country }, tally: tallyConversion(byBuyer.get(b.id)!) }));

  const windowRow = (o: OrderView): WindowRow => {
    const daysLeft = o.conversion.daysLeft ?? 0;
    const elapsed = o.conversion.elapsedDays ?? 0;
    const length = Math.max(1, elapsed + daysLeft);
    return { order: o, daysLeft, elapsed, consumed: Math.min(1, Math.max(0, elapsed / length)) };
  };
  const openWindows = active.filter((o) => o.conversion.bucket === "in_window").map(windowRow).sort((a, b) => a.daysLeft - b.daysLeft);
  const overdue = active.filter((o) => o.conversion.bucket === "overdue").map(windowRow).sort((a, b) => a.daysLeft - b.daysLeft);

  /* last 6 months: final submissions vs bulk POs */
  const months: string[] = [];
  let cursor = monthStartISO(today);
  for (let i = 0; i < 6; i++) {
    months.unshift(cursor.slice(0, 7));
    cursor = monthStartISO(addDaysISO(cursor, -1));
  }
  const monthly = months.map((m) => ({
    month: m,
    label: formatMonth(m),
    submissions: active.filter((o) => o.conversion.finalSubmittedAt?.startsWith(m)).length,
    conversions: active.filter((o) => o.conversion.status === "converted" && o.conversion.poDate?.startsWith(m)).length,
  }));

  return { today, windowDays, overall, buyers: buyerRows, openWindows, overdue, monthly };
}

/* ------------------------------------------------------------------ buyers */

export type BuyerPortfolioRow = {
  buyer: BuyerView;
  orders: number;
  samples: number;
  statusCounts: Record<SampleStatus, number>;
  fedBack: number;
  approvalRate: number | null;
  dispatched: number;
  avgDispatchDelay: number | null;
  conversion: ConversionTally;
  spend: number;
};

export async function getBuyerPortfolio() {
  const { samples, orders, buyers } = await loadMdDataset();
  const labour = await labourBySample();
  const active = liveOrders(orders);

  const rows: BuyerPortfolioRow[] = buyers.map((b) => {
    const bs = samples.filter((s) => s.buyer.id === b.id);
    const bo = active.filter((o) => o.buyer.id === b.id);
    const statusCounts = Object.fromEntries(SAMPLE_STATUSES.map((st) => [st, 0])) as Record<SampleStatus, number>;
    for (const s of bs) statusCounts[s.status]++;
    const fedBack = statusCounts.approved + statusCounts.revision + statusCounts.rejected;
    const delays = bs.filter((s) => s.actualDispatch && s.plannedDispatch).map((s) => diffDays(s.plannedDispatch, s.actualDispatch));
    const spend = bs.reduce((sum, s) => sum + s.materialCost + (labour.get(s.id)?.cost ?? 0), 0);
    return {
      buyer: b,
      orders: bo.length,
      samples: bs.length,
      statusCounts,
      fedBack,
      approvalRate: fedBack > 0 ? statusCounts.approved / fedBack : null,
      dispatched: delays.length,
      avgDispatchDelay: delays.length ? round1(avg(delays)!) : null,
      conversion: tallyConversion(bo),
      spend: Math.round(spend),
    };
  });

  const allFedBack = rows.reduce((n, r) => n + r.fedBack, 0);
  const allApproved = rows.reduce((n, r) => n + r.statusCounts.approved, 0);
  return {
    rows,
    totals: {
      activeBuyers: buyers.filter((b) => b.active).length,
      orders: rows.reduce((n, r) => n + r.orders, 0),
      approvalRate: allFedBack > 0 ? allApproved / allFedBack : null,
      fedBack: allFedBack,
      poValue: rows.reduce((n, r) => n + r.conversion.poValue, 0),
      spend: rows.reduce((n, r) => n + r.spend, 0),
    },
  };
}
