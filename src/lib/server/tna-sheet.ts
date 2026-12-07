import "server-only";
// Builds the TNA sheet (MD and admin) from what the merchandisers have entered.
import { seriesColor } from "@/components/charts/palette";
import { TNA_SCOPES, type TnaColumn, type TnaData, type TnaOrder, type TnaScope } from "@/components/md/tna/model";
import { CONFIRMATION_STAGE, CONVERSION_META, FABRIC_TYPES, ORDER_STATE_META, SAMPLE_CATEGORIES, STAGE_DEF, STAGE_LIBRARY } from "@/lib/domain";
import { getToday } from "@/lib/server/data";
import { loadOrders } from "@/lib/server/orders";
import type { BuyerRef, OrderView, PersonRef } from "@/lib/types";

/** Open order that has an overdue stage, a recorded delay or a later finish than first planned. */
export const isLate = (o: OrderView) => !isClosed(o) && (o.overdueCount > 0 || o.delayCount > 0 || o.slipDays > 0);
export const isClosed = (o: OrderView) => o.state === "cancelled" || o.state === "converted" || o.state === "rejected";

function inScope(o: OrderView, scope: TnaScope): boolean {
  switch (scope) {
    case "development":
      return o.state === "development";
    case "late":
      return isLate(o);
    case "conversion":
      return o.state === "awaiting" || o.state === "responded";
    case "decided":
      return o.state === "converted" || o.state === "rejected";
    default:
      return true;
  }
}

/**
 * Stage columns: library order (sub-stages right after their group), custom
 * stages after the stage they follow in the first order that uses them.
 */
function buildColumns(orders: OrderView[]): TnaColumn[] {
  const used = new Set(orders.flatMap((o) => o.stages.map((s) => s.key)));
  const cols: TnaColumn[] = STAGE_LIBRARY.filter((d) => used.has(d.key)).map((d) => ({
    key: d.key,
    name: d.name,
    number: "",
    parent: d.parent ?? null,
    isGroup: d.role === "group",
  }));
  const have = new Set(cols.map((c) => c.key));
  for (const o of orders) {
    o.stages.forEach((s, i) => {
      if (have.has(s.key)) return;
      have.add(s.key);
      // Insert after the previous top-level stage of this order (and its sub-stages).
      let prev: string | null = null;
      for (let j = i - 1; j >= 0; j--) {
        const p = o.stages[j]!;
        const top = p.parent ?? p.key;
        if (have.has(top)) {
          prev = top;
          break;
        }
      }
      const col: TnaColumn = { key: s.key, name: s.name, number: "", parent: null, isGroup: false };
      if (!prev) {
        const oc = cols.findIndex((c) => c.key === CONFIRMATION_STAGE);
        cols.splice(oc === -1 ? cols.length : oc, 0, col);
        return;
      }
      let at = cols.findIndex((c) => c.key === prev);
      while (at + 1 < cols.length && cols[at + 1]!.parent === prev) at++;
      cols.splice(at + 1, 0, col);
    });
  }
  // Column numbers follow the library numbering (custom stages get none).
  let top = 0;
  let sub = 0;
  for (const c of cols) {
    if (!STAGE_DEF[c.key]) continue;
    if (c.parent) c.number = `${top}.${++sub}`;
    else {
      c.number = String(++top);
      sub = 0;
    }
  }
  return cols;
}

export function toTnaOrder(o: OrderView): TnaOrder {
  const conv = CONVERSION_META[o.conversion.status];
  const state = ORDER_STATE_META[o.state];
  return {
    id: o.id,
    code: o.code,
    name: o.name,
    style: o.style,
    ioNumber: o.ioNumber,
    color: o.color,
    season: o.season,
    categoryLabel: SAMPLE_CATEGORIES[o.category].label,
    quantity: o.quantity,
    fabricLabel: FABRIC_TYPES[o.fabricType].label,
    buyer: { id: o.buyer.id, name: o.buyer.name, code: o.buyer.code, color: seriesColor(o.buyer.colorIndex) },
    merchandiser: o.merchandiser?.name ?? "",
    merchandiserId: o.merchandiser?.id ?? null,
    state: o.state,
    stateLabel: state.label,
    stateTone: state.tone,
    progress: o.progress,
    done: o.doneCount,
    total: o.totalCount,
    location: o.location,
    health: o.health,
    overdue: o.overdueCount,
    delayDays: o.delayDays,
    plannedFinish: o.plannedFinish,
    baselineFinish: o.baselineFinish,
    slip: o.slipDays,
    orderDate: o.orderDate,
    deliveryDate: o.deliveryDate,
    conversion: {
      status: o.conversion.status,
      label: conv.label,
      tone: conv.tone,
      dueAt: o.conversion.dueAt,
      daysLeft: o.conversion.daysLeft,
      reachedAt: o.conversion.reachedAt,
      decidedAt: o.conversion.decidedAt,
      poNumber: o.conversion.poNumber,
      reason: o.conversion.reason,
    },
    stages: o.stages.map((s) => ({
      key: s.key,
      name: s.name,
      number: s.number,
      parent: s.parent,
      isLeaf: s.isLeaf,
      after: s.after,
      afterNames: s.afterNames,
      days: s.days,
      minDays: s.minDays,
      status: s.status,
      ps: s.plannedStart,
      pe: s.plannedEnd,
      bs: s.baselineStart,
      be: s.baselineEnd,
      as: s.actualStart,
      ae: s.actualEnd,
      health: s.health,
      delayDays: s.delayDays,
      shiftDays: s.shiftDays,
      dueIn: s.dueInDays,
      delays: s.delays.map((d) => ({ days: d.days, reason: d.reason, byName: d.byName, at: d.at })),
      remarks: s.remarks.map((r) => ({ text: r.text, byName: r.byName, at: r.at })),
      queries: s.queries.map((q) => ({ subject: q.subject, body: q.body, byName: q.byName, toName: q.toName, at: q.at, status: q.status, error: q.error })),
      by: s.updatedByName,
      at: s.updatedAt,
    })),
    scopes: TNA_SCOPES.filter((t) => inScope(o, t.value)).map((t) => t.value),
  };
}

/** Every sample order with its TNA. The board filters (scope, buyer, merchandiser, search) in the browser. */
export async function loadTnaSheet() {
  const orders = await loadOrders({}, { withQueries: true });

  const buyers = new Map<string, BuyerRef>();
  const merchandisers = new Map<string, PersonRef>();
  for (const o of orders) {
    buyers.set(o.buyer.id, o.buyer);
    if (o.merchandiser) merchandisers.set(o.merchandiser.id, o.merchandiser);
  }

  const sorted = [...orders].sort((a, b) => a.buyer.name.localeCompare(b.buyer.name) || a.orderDate.localeCompare(b.orderDate) || a.code.localeCompare(b.code));
  const data: TnaData = { today: getToday(), orders: sorted.map(toTnaOrder), columns: buildColumns(sorted) };
  return {
    data,
    buyers: [...buyers.values()].sort((a, b) => a.name.localeCompare(b.name)).map((b) => ({ id: b.id, name: b.name })),
    merchandisers: [...merchandisers.values()].sort((a, b) => a.name.localeCompare(b.name)).map((m) => ({ id: m.id, name: m.name })),
  };
}
