import "server-only";
// The MD / admin overview: what is open, what is late, where orders are,
// which stages lose the most days and how samples convert to bulk.
import { seriesColor } from "@/components/charts/palette";
import { CONFIRMATION_STAGE, FABRIC_GROUP, STAGE_DEF, STAGE_LIBRARY, STALE_ORDER_DAYS } from "@/lib/domain";
import { FACTORY_TZ, addDaysISO, formatMonth } from "@/lib/format";
import { listMerchandisers } from "@/lib/server/data";
import { loadOrders } from "@/lib/server/orders";
import type { OrderView, StageView } from "@/lib/types";

export function greetingFor(now: number): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: FACTORY_TZ, hour: "numeric", hourCycle: "h23" }).format(now));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export type OverviewTotals = {
  /** Every sample order that is not cancelled. */
  all: number;
  /** Not cancelled, converted or rejected. */
  open: number;
  development: number;
  /** In development with an overdue stage or a later finish than first planned. */
  runningLate: number;
  onTrack: number;
  overdueStages: number;
  /** Open stages planned to finish in the next 7 days (today included). */
  dueThisWeek: number;
  awaiting: number;
  responded: number;
  /** Waiting on the buyer past the 45-day order confirmation window. */
  windowOverdue: number;
  converted: number;
  rejected: number;
  /** converted / (converted + rejected); null before any decision. */
  conversionRate: number | null;
  /** Open orders with no update for STALE days. */
  stale: number;
};

export type OverviewBuyerRow = { buyer: string; color: string; development: number; awaiting: number; responded: number; converted: number; rejected: number; total: number };
export type OverviewStageRow = { stage: string; onTrack: number; overdue: number };
export type OverviewDelayRow = { stage: string; days: number; count: number; topReason: string };
export type OverviewWorkloadRow = { name: string; open: number; overdue: number; late: number };
export type OverviewMonthRow = { month: string; created: number; converted: number };
export type OverviewOverdueRow = {
  orderId: string;
  code: string;
  name: string;
  buyerName: string;
  buyerColor: string;
  stage: string;
  daysOverdue: number;
  merchandiser: string;
  delayRecorded: boolean;
};
export type OverviewDelayEvent = { orderId: string; code: string; buyerName: string; buyerColor: string; stage: string; days: number; reason: string; byName: string; at: string };

export type Overview = {
  today: string;
  totals: OverviewTotals;
  funnel: { created: number; reachedOc: number; responded: number; converted: number };
  byBuyer: OverviewBuyerRow[];
  whereNow: OverviewStageRow[];
  delaysByStage: OverviewDelayRow[];
  workload: OverviewWorkloadRow[];
  monthly: OverviewMonthRow[];
  overdueNow: OverviewOverdueRow[];
  recentDelays: OverviewDelayEvent[];
};

const LIB_INDEX = new Map(STAGE_LIBRARY.map((s, i) => [s.key, i]));
const MS_DAY = 86_400_000;

const isClosed = (o: OrderView) => o.state === "cancelled" || o.state === "converted" || o.state === "rejected";
const isLateDev = (o: OrderView) => o.state === "development" && (o.overdueCount > 0 || o.slipDays > 0);
/** Library stages report under their library name; a fabric sub-stage under its own name. */
const stageLabel = (s: Pick<StageView, "key" | "name">) => STAGE_DEF[s.key]?.name ?? s.name;

export async function getOverview(today: string, now: number): Promise<Overview> {
  const [all, merchandisers] = await Promise.all([loadOrders({}), listMerchandisers()]);
  const orders = all.filter((o) => o.state !== "cancelled");
  const open = orders.filter((o) => !isClosed(o));
  const weekEnd = addDaysISO(today, 6);

  /* ------------------------------------------------------------- totals */
  let overdueStages = 0;
  let dueThisWeek = 0;
  for (const o of open)
    for (const s of o.stages) {
      if (!s.isLeaf || s.key === CONFIRMATION_STAGE) continue;
      if (s.health === "overdue") overdueStages++;
      if (!s.actualEnd && s.plannedEnd >= today && s.plannedEnd <= weekEnd) dueThisWeek++;
    }
  const count = (state: OrderView["state"]) => orders.filter((o) => o.state === state).length;
  const development = count("development");
  const runningLate = orders.filter(isLateDev).length;
  const converted = count("converted");
  const rejected = count("rejected");
  const totals: OverviewTotals = {
    all: orders.length,
    open: open.length,
    development,
    runningLate,
    onTrack: development - runningLate,
    overdueStages,
    dueThisWeek,
    awaiting: count("awaiting"),
    responded: count("responded"),
    windowOverdue: orders.filter((o) => (o.state === "awaiting" || o.state === "responded") && (o.conversion.daysLeft ?? 0) < 0).length,
    converted,
    rejected,
    conversionRate: converted + rejected ? converted / (converted + rejected) : null,
    stale: open.filter((o) => now - Date.parse(o.lastActivityAt) >= STALE_ORDER_DAYS * MS_DAY).length,
  };

  const funnel = {
    created: orders.length,
    reachedOc: orders.filter((o) => o.conversion.status !== "not_reached").length,
    responded: orders.filter((o) => o.conversion.status === "responded" || o.conversion.status === "converted" || o.conversion.status === "rejected").length,
    converted,
  };

  /* ------------------------------------------------------------ buyers */
  const buyers = new Map<string, OverviewBuyerRow>();
  for (const o of orders) {
    let row = buyers.get(o.buyer.id);
    if (!row)
      buyers.set(
        o.buyer.id,
        (row = { buyer: o.buyer.name, color: seriesColor(o.buyer.colorIndex), development: 0, awaiting: 0, responded: 0, converted: 0, rejected: 0, total: 0 }),
      );
    if (o.state !== "cancelled") row[o.state]++;
    row.total++;
  }
  const byBuyer = [...buyers.values()].sort((a, b) => b.total - a.total || a.buyer.localeCompare(b.buyer));

  /* ---------------------------------------------------- where orders are */
  const where = new Map<string, { stage: string; idx: number; onTrack: number; overdue: number }>();
  const bump = (key: string, stage: string, idx: number, overdue: boolean) => {
    let row = where.get(key);
    if (!row) where.set(key, (row = { stage, idx, onTrack: 0, overdue: 0 }));
    if (overdue) row.overdue++;
    else row.onTrack++;
  };
  for (const o of orders) {
    if (o.state === "development") {
      // Several stages run side by side: report the one furthest down the flow.
      const cur = o.current
        .map((c) => {
          const st = o.stages.find((s) => s.key === c.key);
          const key = st?.parent === FABRIC_GROUP ? FABRIC_GROUP : c.key;
          const customIdx = Math.max(-1, ...(st?.after ?? []).map((k) => LIB_INDEX.get(k) ?? -1)) + 0.5;
          return { key, idx: LIB_INDEX.get(key) ?? customIdx, name: STAGE_DEF[key]?.name ?? c.name };
        })
        .sort((a, b) => b.idx - a.idx)[0];
      if (!cur) continue;
      const custom = !STAGE_DEF[cur.key];
      bump(custom ? "custom" : cur.key, custom ? "Custom stages" : cur.name, cur.idx, o.overdueCount > 0);
    } else if (o.state === "awaiting" || o.state === "responded") {
      bump("buyer", "Awaiting buyer (order confirmation)", 1000, (o.conversion.daysLeft ?? 0) < 0);
    }
  }
  const whereNow = [...where.values()].sort((a, b) => a.idx - b.idx).map(({ stage, onTrack, overdue }) => ({ stage, onTrack, overdue }));

  /* ------------------------------------------------- delays by stage */
  const delays = new Map<string, { stage: string; days: number; count: number; reasons: Map<string, number> }>();
  const events: OverviewDelayEvent[] = [];
  for (const o of orders)
    for (const s of o.stages)
      for (const d of s.delays) {
        const label = stageLabel(s);
        let row = delays.get(label);
        if (!row) delays.set(label, (row = { stage: label, days: 0, count: 0, reasons: new Map() }));
        row.days += d.days;
        row.count++;
        const reason = d.reason.trim();
        row.reasons.set(reason, (row.reasons.get(reason) ?? 0) + 1);
        events.push({ orderId: o.id, code: o.code, buyerName: o.buyer.name, buyerColor: seriesColor(o.buyer.colorIndex), stage: s.name, days: d.days, reason, byName: d.byName, at: d.at });
      }
  const delaysByStage = [...delays.values()]
    .sort((a, b) => b.days - a.days || b.count - a.count)
    .slice(0, 8)
    .map((r) => ({ stage: r.stage, days: r.days, count: r.count, topReason: [...r.reasons.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "" }));
  const recentDelays = events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);

  /* ------------------------------------------------------- workload */
  const work = new Map<string, OverviewWorkloadRow>(merchandisers.map((m) => [m.id, { name: m.name, open: 0, overdue: 0, late: 0 }]));
  for (const o of open) {
    const id = o.merchandiser?.id ?? "none";
    let row = work.get(id);
    if (!row) work.set(id, (row = { name: o.merchandiser?.name ?? "Unassigned", open: 0, overdue: 0, late: 0 }));
    row.open++;
    row.overdue += o.overdueCount;
    if (isLateDev(o)) row.late++;
  }
  const workload = [...work.values()].sort((a, b) => b.open - a.open || b.overdue - a.overdue || a.name.localeCompare(b.name));

  /* ------------------------------------------------------- monthly */
  const months: string[] = [];
  const [y, m] = today.split("-").map(Number) as [number, number];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  const monthly = months.map((key) => ({
    month: formatMonth(key),
    created: orders.filter((o) => o.orderDate.slice(0, 7) === key).length,
    converted: orders.filter((o) => o.state === "converted" && o.conversion.decidedAt?.slice(0, 7) === key).length,
  }));

  /* --------------------------------------------------- overdue now */
  const overdueNow: OverviewOverdueRow[] = [];
  for (const o of open)
    for (const s of o.stages)
      if (s.isLeaf && s.key !== CONFIRMATION_STAGE && s.health === "overdue")
        overdueNow.push({
          orderId: o.id,
          code: o.code,
          name: o.name,
          buyerName: o.buyer.name,
          buyerColor: seriesColor(o.buyer.colorIndex),
          stage: s.name,
          daysOverdue: -s.dueInDays,
          merchandiser: o.merchandiser?.name ?? "Unassigned",
          delayRecorded: s.delays.length > 0,
        });
  overdueNow.sort((a, b) => b.daysOverdue - a.daysOverdue || a.code.localeCompare(b.code));

  return { today, totals, funnel, byBuyer, whereNow, delaysByStage, workload, monthly, overdueNow: overdueNow.slice(0, 10), recentDelays };
}
