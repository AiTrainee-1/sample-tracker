import "server-only";
import type { HydratedDocument, QueryFilter } from "mongoose";
import { connectDB } from "@/lib/db";
import { CONFIRMATION_STAGE, COSTING_STAGE, isConversionPending, type OrderState } from "@/lib/domain";
import { addDaysISO, dateToISO, diffDays, isoToDate } from "@/lib/format";
import { nextSequence } from "@/lib/models/counter";
import { EmailLog } from "@/lib/models/email-log";
import { SampleOrder, type IFileRef, type IOrderStage, type ISampleOrder } from "@/lib/models/sample-order";
import { canMarkDone, canRecordDelay, groupStatus, isGroup, isLeaf, planDates, stageHealth, worstHealth } from "@/lib/stages";
import type { ConversionView, FileView, OrderView, QueryView, StageView } from "@/lib/types";
import { getBuyerRefs, getPeople, getToday, sid, stamp, UNKNOWN_BUYER } from "@/lib/server/data";

const iso = (d: Date | null | undefined) => (d ? dateToISO(d) : null);
const sum = (list: Array<{ days: number }>) => list.reduce((n, d) => n + d.days, 0);

export function toFileView(f: IFileRef): FileView {
  const id = String(f.fileId);
  return { id, name: f.name, size: f.size, type: f.type, uploadedAt: stamp(f.uploadedAt)!, byName: f.byName ?? "", url: `/api/files/${id}` };
}

/* -------------------------------------------------------------------------- */
/* Mutation helpers (Server Actions + demo seeder)                              */
/* -------------------------------------------------------------------------- */

export async function nextOrderCode() {
  const n = await nextSequence("sample-order");
  return `SO-${String(n).padStart(5, "0")}`;
}

type StageLike = Pick<IOrderStage, "key" | "parent" | "role" | "after" | "days" | "delays" | "status" | "actualStart" | "actualEnd"> &
  Partial<Pick<IOrderStage, "plannedStart" | "plannedEnd" | "baselineStart" | "baselineEnd">>;

/**
 * Recomputes everything derived on an order: planned dates (with recorded delays),
 * Fabric Side roll-up, and when the order reaches Order Confirmation the buyer-
 * response clock starts. Call before every save. Works on plain objects too.
 */
export function refreshOrder<T extends { orderDate: Date; stages: StageLike[]; conversion: ISampleOrder["conversion"]; cancelled: boolean }>(order: T): T {
  const stages = order.stages;
  const leafs = stages.filter((s) => isLeaf(stages, s));

  // 1. Fabric Side (and any group) rolls up from its sub-stages.
  for (const g of stages.filter((s) => isGroup(s))) {
    const kids = stages.filter((s) => s.parent === g.key);
    if (!kids.length) continue;
    g.status = groupStatus(kids);
    const starts = kids.map((k) => k.actualStart).filter(Boolean) as Date[];
    g.actualStart = starts.length ? new Date(Math.min(...starts.map((d) => +d))) : null;
    g.actualEnd = g.status === "done" ? new Date(Math.max(...kids.map((k) => +(k.actualEnd ?? 0)))) : null;
  }

  // 2. Planned dates from the dependency chain.
  const plan = planDates(
    stages.map((s) => ({ key: s.key, parent: s.parent ?? null, role: s.role ?? null, after: s.after, days: s.days, delayDays: sum(s.delays ?? []) })),
    dateToISO(order.orderDate),
  );
  for (const s of stages) {
    const p = plan.get(s.key);
    if (!p) continue;
    s.plannedStart = isoToDate(p.plannedStart)!;
    s.plannedEnd = isoToDate(p.plannedEnd)!;
    s.baselineStart = isoToDate(p.baselineStart)!;
    s.baselineEnd = isoToDate(p.baselineEnd)!;
  }

  // 3. Reaching Order Confirmation starts the buyer-response window. It never opens
  //    before the Costing Sheet is done, whatever the stage is timed from.
  const c = order.conversion;
  if (!order.cancelled && c.status === "not_reached") {
    const oc = stages.find((s) => s.key === CONFIRMATION_STAGE);
    const others = leafs.filter((s) => s.key !== CONFIRMATION_STAGE);
    const costing = stages.find((s) => s.role === "costing" || s.key === COSTING_STAGE);
    const costingDone = !costing || costing.status === "done";
    let reachedAt: Date | null = null;
    if (oc) {
      const deps = stages.filter((s) => oc.after.includes(s.key));
      const ready = costingDone && (deps.length ? deps.every((d) => d.status === "done") : others.length > 0 && others.every((s) => s.status === "done"));
      if (oc.status !== "pending") reachedAt = oc.actualStart ?? new Date();
      else if (ready) {
        const ends = (deps.length ? deps : others).map((d) => +(d.actualEnd ?? 0));
        reachedAt = new Date(Math.max(...ends));
        oc.status = "in_progress";
        oc.actualStart = reachedAt;
      }
    } else if (others.length && others.every((s) => s.status === "done")) {
      reachedAt = new Date(Math.max(...others.map((s) => +(s.actualEnd ?? 0))));
    }
    if (reachedAt) {
      c.status = "awaiting";
      c.reachedAt = reachedAt;
    }
  }
  return order;
}

/* -------------------------------------------------------------------------- */
/* Read side                                                                   */
/* -------------------------------------------------------------------------- */

type Ctx = {
  today: string;
  buyers: Awaited<ReturnType<typeof getBuyerRefs>>;
  people: Awaited<ReturnType<typeof getPeople>>;
  queries: Map<string, QueryView[]>; // `${orderId}:${stageKey}`
};

function toStageViews(o: ISampleOrder, ctx: Ctx): StageView[] {
  const names = new Map(o.stages.map((s) => [s.key, s.name]));
  let top = 0;
  let sub = 0;
  const numbers = new Map<string, string>();
  for (const s of o.stages) {
    if (s.parent) numbers.set(s.key, `${numbers.get(s.parent) ?? top}.${++sub}`);
    else {
      numbers.set(s.key, String(++top));
      sub = 0;
    }
  }
  return o.stages.map((s) => {
    const plannedStart = dateToISO(s.plannedStart);
    const plannedEnd = dateToISO(s.plannedEnd);
    const baselineEnd = dateToISO(s.baselineEnd);
    const delayDays = sum(s.delays ?? []);
    const leaf = isLeaf(o.stages, s);
    const healthInput = { status: s.status, plannedStart, plannedEnd, delayDays };
    const remarks = (s.remarks ?? []).map((r) => ({ id: String(r._id), text: r.text, at: stamp(r.at)!, byName: r.byName }));
    const closed = o.cancelled || o.conversion.status === "converted" || o.conversion.status === "rejected";
    return {
      key: s.key,
      name: s.name,
      number: numbers.get(s.key) ?? "",
      parent: s.parent ?? null,
      role: s.role ?? null,
      after: s.after,
      afterNames: s.after.length ? s.after.map((k) => names.get(k) ?? k) : ["Sample order date"],
      days: s.days,
      minDays: s.minDays ?? s.days,
      status: s.status,
      actualStart: iso(s.actualStart),
      actualEnd: iso(s.actualEnd),
      plannedStart,
      plannedEnd,
      baselineStart: dateToISO(s.baselineStart),
      baselineEnd,
      delays: (s.delays ?? []).map((d) => ({ id: String(d._id), days: d.days, reason: d.reason, at: stamp(d.at)!, byName: d.byName })),
      delayDays,
      shiftDays: Math.max(0, diffDays(baselineEnd, plannedEnd) - delayDays),
      remarks,
      lastRemark: remarks.at(-1) ?? null,
      files: (s.files ?? []).map(toFileView),
      queries: ctx.queries.get(`${o._id}:${s.key}`) ?? [],
      health: stageHealth(healthInput, ctx.today),
      dueInDays: diffDays(ctx.today, plannedEnd),
      isLeaf: leaf,
      canDone: leaf && !closed && canMarkDone(healthInput, ctx.today),
      canDelay: leaf && !closed && canRecordDelay(healthInput, ctx.today),
      updatedAt: stamp(s.updatedAt),
      updatedByName: s.updatedByName ?? "",
    };
  });
}

function toConversionView(o: ISampleOrder, stages: StageView[], today: string): ConversionView {
  const c = o.conversion ?? { status: "not_reached" };
  const oc = stages.find((s) => s.key === CONFIRMATION_STAGE);
  const reachedAt = iso(c.reachedAt);
  const dueAt = oc ? oc.plannedEnd : reachedAt ? addDaysISO(reachedAt, 45) : null;
  const waiting = c.status === "awaiting" || c.status === "responded";
  return {
    status: c.status,
    reachedAt,
    dueAt,
    daysLeft: waiting && dueAt ? diffDays(today, dueAt) : null,
    respondedAt: iso(c.respondedAt),
    response: c.response ?? "",
    decidedAt: iso(c.decidedAt),
    poNumber: c.poNumber ?? "",
    poQty: c.poQty ?? null,
    reason: c.reason ?? "",
    byName: c.byName ?? "",
  };
}

export function toOrderView(o: ISampleOrder, ctx: Ctx): OrderView {
  const stages = toStageViews(o, ctx);
  const conversion = toConversionView(o, stages, ctx.today);
  const leafs = stages.filter((s) => s.isLeaf);
  const done = leafs.filter((s) => s.status === "done");
  const open = leafs.filter((s) => s.status !== "done");
  const running = open.filter((s) => s.status === "in_progress");
  const current = (running.length ? running : open.slice(0, 1)).map((s) => ({ key: s.key, name: s.name }));
  const sampling = leafs.filter((s) => s.key !== CONFIRMATION_STAGE);
  const latest = (list: string[]) => (list.length ? list.reduce((a, b) => (b > a ? b : a)) : null);
  const plannedFinish = latest(sampling.map((s) => s.plannedEnd));
  const baselineFinish = latest(sampling.map((s) => s.baselineEnd));
  const nextOpen = [...open].sort((a, b) => a.plannedEnd.localeCompare(b.plannedEnd))[0];

  const state: OrderState = o.cancelled
    ? "cancelled"
    : conversion.status === "not_reached"
      ? "development"
      : isConversionPending(conversion.status)
        ? "pending"
        : conversion.status;

  let location: string;
  if (o.cancelled) location = "Cancelled";
  else if (conversion.status === "converted") location = "Bulk done: converted to bulk";
  else if (conversion.status === "rejected") location = "Bulk cancelled: not converted";
  else if (running.length) location = running.map((s) => s.name).join(" + ");
  else if (open.length) location = `Next: ${open[0]!.name}`;
  else location = "All stages done";

  const merch = o.merchandiser ? ctx.people.get(String(o.merchandiser)) : undefined;
  const closed = state === "cancelled" || state === "converted" || state === "rejected";

  return {
    id: String(o._id),
    code: o.code,
    name: o.name,
    buyer: ctx.buyers.get(String(o.buyer)) ?? UNKNOWN_BUYER,
    ioNumber: o.ioNumber ?? "",
    color: o.color ?? "",
    style: o.style ?? "",
    description: o.description ?? "",
    season: o.season ?? "",
    category: o.category,
    quantity: o.quantity,
    fabricType: o.fabricType,
    orderDate: dateToISO(o.orderDate),
    deliveryDate: iso(o.deliveryDate),
    techPack: (o.techPack ?? []).map(toFileView),
    stages,
    merchandiser: merch ? { id: merch.id, name: merch.name } : o.merchandiser ? { id: String(o.merchandiser), name: "Former user" } : null,
    conversion,
    state,
    cancelled: o.cancelled,
    cancelReason: o.cancelReason ?? "",
    progress: leafs.length ? done.length / leafs.length : 0,
    doneCount: done.length,
    totalCount: leafs.length,
    current: closed ? [] : current,
    location,
    health: closed ? null : worstHealth(open.map((s) => s.health)),
    overdueCount: closed ? 0 : open.filter((s) => s.health === "overdue").length,
    delayCount: stages.reduce((n, s) => n + s.delays.length, 0),
    delayDays: stages.reduce((n, s) => n + s.delayDays, 0),
    plannedFinish,
    baselineFinish,
    slipDays: plannedFinish && baselineFinish ? Math.max(0, diffDays(baselineFinish, plannedFinish)) : 0,
    nextDue: !closed && nextOpen ? { key: nextOpen.key, name: nextOpen.name, date: nextOpen.plannedEnd } : null,
    lastActivityAt: stamp(o.lastActivityAt ?? o.updatedAt)!,
    createdAt: stamp(o.createdAt)!,
    updatedAt: stamp(o.updatedAt)!,
    isDemo: !!o.isDemo,
  };
}

/** MD / admin questions per stage, newest first. */
async function loadQueries(orderIds?: string[]): Promise<Map<string, QueryView[]>> {
  const docs = await EmailLog.find({ kind: "md_query", ...(orderIds ? { order: { $in: orderIds } } : { order: { $exists: true } }) })
    .sort({ createdAt: -1 })
    .limit(2000)
    .lean();
  const out = new Map<string, QueryView[]>();
  for (const d of docs) {
    const k = `${d.order}:${d.stageKey ?? ""}`;
    const list = out.get(k) ?? [];
    list.push({
      id: String(d._id),
      subject: d.subject,
      body: d.body ?? "",
      byName: d.byName ?? "",
      toName: d.toName ?? "",
      at: stamp(d.createdAt)!,
      status: d.status,
      error: d.error ?? "",
    });
    out.set(k, list);
  }
  return out;
}

export async function loadOrders(filter: QueryFilter<ISampleOrder> = {}, opts: { withQueries?: boolean } = {}): Promise<OrderView[]> {
  await connectDB();
  const [docs, buyers, people] = await Promise.all([SampleOrder.find(filter).sort({ createdAt: -1 }).lean(), getBuyerRefs(), getPeople()]);
  const queries = opts.withQueries ? await loadQueries() : new Map<string, QueryView[]>();
  const ctx: Ctx = { today: getToday(), buyers, people, queries };
  return docs.map((d) => toOrderView(d as ISampleOrder, ctx));
}

export async function loadOrder(id: string): Promise<OrderView | null> {
  if (!/^[a-f\d]{24}$/i.test(id)) return null;
  await connectDB();
  const [doc, buyers, people, queries] = await Promise.all([SampleOrder.findById(id).lean(), getBuyerRefs(), getPeople(), loadQueries([id])]);
  if (!doc) return null;
  return toOrderView(doc as ISampleOrder, { today: getToday(), buyers, people, queries });
}

/** Open = not cancelled and not decided (converted / rejected). */
export const OPEN_ORDER_FILTER: QueryFilter<ISampleOrder> = { cancelled: false, "conversion.status": { $nin: ["converted", "rejected"] } };

export type OrderDoc = HydratedDocument<ISampleOrder>;
export { sid };
