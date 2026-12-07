import "server-only";
// MD / admin Monitor: sample orders that are not being followed up properly.
import { CONFIRMATION_STAGE, STALE_ORDER_DAYS, STALE_STAGE_DAYS } from "@/lib/domain";
import { listMerchandisers } from "@/lib/server/data";
import { loadOrders, OPEN_ORDER_FILTER } from "@/lib/server/orders";
import type { BuyerRef, OrderView, PersonRef, StageView } from "@/lib/types";

export const MONITOR_VIEWS = [
  { value: "stale", label: "Not followed up" },
  { value: "not_updated", label: "Stages not updated" },
  { value: "delayed", label: "Delayed orders" },
  { value: "pending", label: "Pending stages" },
  { value: "overdue", label: "Overdue stages" },
] as const;
export type MonitorView = (typeof MONITOR_VIEWS)[number]["value"];

/** Stages due within this many days count as "pending". */
export const PENDING_WINDOW_DAYS = 3;

export type StageRow = { order: OrderView; stage: StageView; lastUpdate: string | null };
export type OrderRow = { order: OrderView; focus: StageView | null };

export type ScoreRow = {
  merch: PersonRef;
  open: number;
  overdue: number;
  stale: number;
  notUpdated: number;
  delays: number;
  lastActivity: string | null;
};

export type MonitorData = {
  orders: OrderView[];
  stale: OrderRow[];
  notUpdated: StageRow[];
  delayed: OrderRow[];
  pending: StageRow[];
  overdue: StageRow[];
  scorecard: ScoreRow[];
  merchandisers: PersonRef[];
  buyers: BuyerRef[];
};

const DAY = 86_400_000;
const latest = (a: string | null, b: string | null) => (!a ? b : !b ? a : b > a ? b : a);
const daysSince = (iso: string | null, now: number) => (iso ? (now - Date.parse(iso)) / DAY : Infinity);

/** Last time anything was recorded on a stage (status change, remark or delay). */
export function stageLastUpdate(s: StageView): string | null {
  let at = s.updatedAt;
  for (const r of s.remarks) at = latest(at, r.at);
  for (const d of s.delays) at = latest(at, d.at);
  return at;
}

const openLeafs = (o: OrderView) => o.stages.filter((s) => s.isLeaf && s.status !== "done");

export async function getMonitorData(opts: { merch?: string; buyer?: string; today: string; now: number }): Promise<MonitorData> {
  const [all, merchandisers] = await Promise.all([loadOrders(OPEN_ORDER_FILTER), listMerchandisers()]);
  const buyerMap = new Map<string, BuyerRef>();
  for (const o of all) buyerMap.set(o.buyer.id, o.buyer);

  const orders = all.filter((o) => (!opts.merch || o.merchandiser?.id === opts.merch) && (!opts.buyer || o.buyer.id === opts.buyer));
  const { today, now } = opts;

  const stale: OrderRow[] = [];
  const notUpdated: StageRow[] = [];
  const delayed: OrderRow[] = [];
  const pending: StageRow[] = [];
  const overdue: StageRow[] = [];

  for (const o of orders) {
    const open = openLeafs(o);
    if (daysSince(o.lastActivityAt, now) >= STALE_ORDER_DAYS) stale.push({ order: o, focus: open.find((s) => s.status === "in_progress") ?? open[0] ?? null });
    for (const s of open) {
      const lastUpdate = stageLastUpdate(s);
      if (s.health === "overdue") overdue.push({ order: o, stage: s, lastUpdate });
      else if (s.dueInDays >= 0 && s.dueInDays <= PENDING_WINDOW_DAYS) pending.push({ order: o, stage: s, lastUpdate });
      // The buyer-response wait is tracked on Bulk Conversion, not here.
      if (s.key !== CONFIRMATION_STAGE && s.plannedStart <= today && daysSince(lastUpdate, now) >= STALE_STAGE_DAYS) notUpdated.push({ order: o, stage: s, lastUpdate });
    }
    if (o.delayCount > 0 || o.overdueCount > 0) {
      const focus = open.find((s) => s.health === "overdue") ?? [...o.stages].filter((s) => s.delays.length).sort((a, b) => b.delayDays - a.delayDays)[0] ?? null;
      delayed.push({ order: o, focus });
    }
  }

  stale.sort((a, b) => a.order.lastActivityAt.localeCompare(b.order.lastActivityAt));
  notUpdated.sort((a, b) => (a.lastUpdate ?? "").localeCompare(b.lastUpdate ?? "") || a.stage.plannedEnd.localeCompare(b.stage.plannedEnd));
  delayed.sort((a, b) => b.order.overdueCount - a.order.overdueCount || b.order.delayDays - a.order.delayDays);
  pending.sort((a, b) => a.stage.dueInDays - b.stage.dueInDays);
  overdue.sort((a, b) => a.stage.dueInDays - b.stage.dueInDays);

  // Scorecard covers every merchandiser (filters only narrow the lists).
  const byMerch = new Map<string, ScoreRow>();
  for (const m of merchandisers) byMerch.set(m.id, { merch: m, open: 0, overdue: 0, stale: 0, notUpdated: 0, delays: 0, lastActivity: null });
  for (const o of all) {
    if (!o.merchandiser) continue;
    const row = byMerch.get(o.merchandiser.id) ?? { merch: o.merchandiser, open: 0, overdue: 0, stale: 0, notUpdated: 0, delays: 0, lastActivity: null };
    row.open++;
    row.overdue += o.overdueCount;
    row.delays += o.delayCount;
    if (daysSince(o.lastActivityAt, now) >= STALE_ORDER_DAYS) row.stale++;
    row.notUpdated += openLeafs(o).filter((s) => s.key !== CONFIRMATION_STAGE && s.plannedStart <= today && daysSince(stageLastUpdate(s), now) >= STALE_STAGE_DAYS).length;
    row.lastActivity = latest(row.lastActivity, o.lastActivityAt);
    byMerch.set(o.merchandiser.id, row);
  }
  const scorecard = [...byMerch.values()].sort((a, b) => b.overdue - a.overdue || b.stale - a.stale || b.open - a.open || a.merch.name.localeCompare(b.merch.name));

  return {
    orders,
    stale,
    notUpdated,
    delayed,
    pending,
    overdue,
    scorecard,
    merchandisers,
    buyers: [...buyerMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
