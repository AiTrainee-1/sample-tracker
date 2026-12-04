import "server-only";
import { cache } from "react";
import { Types, type QueryFilter } from "mongoose";
import { connectDB } from "@/lib/db";
import { ATTENDANCE_META } from "@/lib/domain";
import { dateToISO, isoToDate, todayISO } from "@/lib/format";
import { Activity, type IActivity } from "@/lib/models/activity";
import { Buyer, type IBuyer } from "@/lib/models/buyer";
import { Order, type IOrder } from "@/lib/models/order";
import { ProductionLog, type IProductionLog } from "@/lib/models/production-log";
import { Sample, type ISample } from "@/lib/models/sample";
import { Tailor, type ITailor } from "@/lib/models/tailor";
import { User, type IUser } from "@/lib/models/user";
import { analyzeConversion, sampleLocation } from "@/lib/planning";
import { allocateWage, computeDay } from "@/lib/production";
import { analyzeStages } from "@/lib/tna";
import type {
  ActivityView,
  BuyerRef,
  BuyerView,
  OrderView,
  ProductionLogView,
  SampleView,
  StageView,
  TailorView,
  UserView,
} from "@/lib/types";
import { getSettings } from "@/lib/server/core";

const iso = (d: Date | null | undefined) => (d ? dateToISO(d) : null);
const stamp = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
const sid = (v: unknown) => (v ? String(v) : null);

/** Factory "today". Call only after a dynamic API (cookies via requireUser) in a page. */
export function getToday(): string {
  return todayISO();
}

/** Request time in ms (for "5 min ago" labels). Call only after a dynamic API. */
export function getNow(): number {
  return Date.now();
}

/* ------------------------------------------------------------------ buyers */

function toBuyerRef(b: Pick<IBuyer, "_id" | "name" | "code" | "colorIndex" | "country">): BuyerRef {
  return { id: String(b._id), name: b.name, code: b.code, colorIndex: b.colorIndex ?? 0, country: b.country ?? "" };
}

const UNKNOWN_BUYER: BuyerRef = { id: "", name: "Unknown buyer", code: "—", colorIndex: 7, country: "" };

export const getBuyerRefs = cache(async (): Promise<Map<string, BuyerRef>> => {
  await connectDB();
  const docs = await Buyer.find().select("name code colorIndex country").lean();
  return new Map(docs.map((b) => [String(b._id), toBuyerRef(b)]));
});

export function toBuyerView(b: IBuyer): BuyerView {
  return {
    ...toBuyerRef(b),
    contactPerson: b.contactPerson ?? "",
    email: b.email ?? "",
    phone: b.phone ?? "",
    currency: b.currency,
    notes: b.notes ?? "",
    active: b.active,
    createdAt: stamp(b.createdAt)!,
  };
}

export async function listBuyers(includeInactive = true): Promise<BuyerView[]> {
  await connectDB();
  const docs = await Buyer.find(includeInactive ? {} : { active: true }).sort({ name: 1 }).lean();
  return docs.map(toBuyerView);
}

export async function getBuyer(id: string): Promise<BuyerView | null> {
  if (!Types.ObjectId.isValid(id)) return null;
  await connectDB();
  const doc = await Buyer.findById(id).lean();
  return doc ? toBuyerView(doc) : null;
}

/* ------------------------------------------------------------------- users */

export const getUserNames = cache(async (): Promise<Map<string, string>> => {
  await connectDB();
  const docs = await User.find().select("name").lean();
  return new Map(docs.map((u) => [String(u._id), u.name]));
});

export function toUserView(u: IUser): UserView {
  return {
    id: String(u._id),
    name: u.name,
    username: u.username,
    role: u.role,
    phone: u.phone ?? "",
    email: u.email ?? "",
    active: u.active,
    isSystemAdmin: !!u.isSystemAdmin,
    lastLoginAt: stamp(u.lastLoginAt),
    createdAt: stamp(u.createdAt)!,
    isDemo: !!u.isDemo,
  };
}

export async function listUsers(): Promise<UserView[]> {
  await connectDB();
  const docs = await User.find().sort({ isSystemAdmin: -1, role: 1, name: 1 }).lean();
  return docs.map(toUserView);
}

/** People who can own orders / samples (merchandisers and admins). */
export async function listMerchandisers(): Promise<Array<{ id: string; name: string }>> {
  await connectDB();
  const docs = await User.find({ role: { $in: ["merchandiser", "admin"] }, active: true }).select("name role").sort({ role: -1, name: 1 }).lean();
  return docs.map((u) => ({ id: String(u._id), name: u.name }));
}

/* ----------------------------------------------------------------- samples */

type OrderBrief = Pick<IOrder, "_id" | "code" | "styleNo" | "styleName" | "garmentType">;

const getOrderBriefs = cache(async (): Promise<Map<string, OrderBrief>> => {
  await connectDB();
  const docs = await Order.find().select("code styleNo styleName garmentType").lean();
  return new Map(docs.map((o) => [String(o._id), o]));
});

type SampleCtx = {
  buyers: Map<string, BuyerRef>;
  orders: Map<string, OrderBrief>;
  users: Map<string, string>;
  today: string;
  weeklyOff: number;
};

async function sampleCtx(): Promise<SampleCtx> {
  const [buyers, orders, users, settings] = await Promise.all([getBuyerRefs(), getOrderBriefs(), getUserNames(), getSettings()]);
  return { buyers, orders, users, today: getToday(), weeklyOff: settings.weeklyOff };
}

export function toSampleView(s: ISample, ctx: SampleCtx): SampleView {
  const order = ctx.orders.get(String(s.order));
  const rawStages = [...(s.stages ?? [])]
    .sort((a, b) => a.seq - b.seq)
    .map((st) => ({
      id: String(st._id ?? `${s._id}-${st.key}`),
      key: st.key,
      name: st.name,
      department: st.department,
      seq: st.seq,
      plannedStart: iso(st.plannedStart)!,
      plannedEnd: iso(st.plannedEnd)!,
      actualStart: iso(st.actualStart),
      actualEnd: iso(st.actualEnd),
      status: st.status,
      holdReason: st.holdReason ?? "",
      remarks: st.remarks ?? "",
      updatedByName: st.updatedByName ?? "",
      updatedAt: stamp(st.updatedAt),
    }));
  const insight = analyzeStages(rawStages, ctx.today, ctx.weeklyOff);
  const stages = insight.stages as StageView[];
  const current = (insight.current as StageView | null) ?? null;
  const live = s.status === "planned" || s.status === "in_progress" || s.status === "on_hold";
  const materialCost = (s.costs ?? []).reduce((sum, c) => sum + (c.amount || 0), 0);

  return {
    id: String(s._id),
    code: s.code,
    orderId: String(s.order),
    orderCode: order?.code ?? "—",
    styleNo: order?.styleNo ?? "—",
    styleName: order?.styleName ?? "",
    garmentType: order?.garmentType ?? "other",
    buyer: ctx.buyers.get(String(s.buyer)) ?? UNKNOWN_BUYER,
    type: s.type,
    round: s.round ?? 1,
    isFinal: !!s.isFinal,
    quantity: s.quantity,
    sizes: s.sizes ?? "",
    color: s.color ?? "",
    priority: s.priority,
    status: s.status,
    requiredBy: iso(s.requiredBy),
    plannedStart: iso(s.plannedStart)!,
    createdAt: stamp(s.createdAt)!,
    updatedAt: stamp(s.updatedAt)!,
    stages,
    current: live ? current : null,
    location: sampleLocation(s.status, live ? (current?.department ?? null) : null, live ? current?.name : null),
    health: live && current ? current.health : "closed",
    progress: insight.progress,
    completedCount: insight.completedCount,
    totalCount: insight.totalCount,
    delayDays: live ? insight.delayDays : 0,
    worstSlipDays: insight.worstSlipDays,
    lateCompleted: insight.lateCompleted,
    plannedDispatch: insight.plannedDispatch,
    actualDispatch: insight.actualDispatch,
    projectedDispatch: insight.projectedDispatch,
    projectedSlipDays: live ? insight.projectedSlipDays : 0,
    sam: s.sam ?? 0,
    stitchRate: s.stitchRate ?? 0,
    chargesRecovered: s.chargesRecovered ?? 0,
    costs: (s.costs ?? []).map((c) => ({
      id: String(c._id),
      category: c.category,
      amount: c.amount,
      note: c.note ?? "",
      date: iso(c.date)!,
      byName: c.byName ?? "",
    })),
    materialCost,
    dispatch: s.dispatch?.date
      ? { date: iso(s.dispatch.date), courier: s.dispatch.courier ?? "", awb: s.dispatch.awb ?? "", pieces: s.dispatch.pieces ?? null }
      : null,
    feedback: s.feedback?.outcome
      ? { outcome: s.feedback.outcome, date: iso(s.feedback.date), comments: s.feedback.comments ?? "", byName: s.feedback.byName ?? "" }
      : null,
    merchandiserId: sid(s.merchandiser),
    merchandiserName: s.merchandiser ? (ctx.users.get(String(s.merchandiser)) ?? null) : null,
    notes: s.notes ?? "",
    isDemo: !!s.isDemo,
  };
}

export async function loadSamples(
  filter: QueryFilter<ISample> = {},
  opts: { sort?: Record<string, 1 | -1>; limit?: number } = {},
): Promise<SampleView[]> {
  await connectDB();
  const ctx = await sampleCtx();
  let q = Sample.find(filter).sort(opts.sort ?? { createdAt: -1 });
  if (opts.limit) q = q.limit(opts.limit);
  const docs = await q.lean();
  return docs.map((d) => toSampleView(d as ISample, ctx));
}

export async function loadSample(id: string): Promise<SampleView | null> {
  if (!Types.ObjectId.isValid(id)) return null;
  await connectDB();
  const [doc, ctx] = await Promise.all([Sample.findById(id).lean(), sampleCtx()]);
  return doc ? toSampleView(doc as ISample, ctx) : null;
}

/** Samples that are still being made (planned / in progress / on hold). */
export function loadOpenSamples() {
  return loadSamples({ status: { $in: ["planned", "in_progress", "on_hold"] } }, { sort: { plannedStart: 1 } });
}

/* ------------------------------------------------------------------ orders */

function orderView(o: IOrder, ctx: SampleCtx, windowDays: number, samples: SampleView[]): OrderView {
  const c = o.conversion ?? { status: "open" };
  const conv = {
    status: c.status ?? "open",
    finalSubmittedAt: iso(c.finalSubmittedAt),
    finalSampleId: sid(c.finalSample),
    dueAt: iso(c.dueAt),
    poNumber: c.poNumber ?? "",
    poDate: iso(c.poDate),
    poQty: c.poQty ?? null,
    poValueInr: c.poValueInr ?? null,
    lostReason: c.lostReason ?? "",
    decidedAt: iso(c.decidedAt),
    remarks: c.remarks ?? "",
  };
  const latest = samples[samples.length - 1] ?? null;
  return {
    id: String(o._id),
    code: o.code,
    buyer: ctx.buyers.get(String(o.buyer)) ?? UNKNOWN_BUYER,
    styleNo: o.styleNo,
    styleName: o.styleName,
    garmentType: o.garmentType,
    fabric: o.fabric ?? "",
    gsm: o.gsm ?? null,
    colors: o.colors ?? [],
    sizeRange: o.sizeRange ?? "",
    season: o.season ?? "",
    expectedQty: o.expectedQty ?? null,
    targetPrice: o.targetPrice ?? null,
    currency: o.currency,
    priority: o.priority,
    enquiryDate: iso(o.enquiryDate)!,
    merchandiserId: sid(o.merchandiser),
    merchandiserName: o.merchandiser ? (ctx.users.get(String(o.merchandiser)) ?? null) : null,
    notes: o.notes ?? "",
    cancelled: !!o.cancelled,
    createdAt: stamp(o.createdAt)!,
    conversion: { ...conv, ...analyzeConversion(conv, ctx.today, windowDays) },
    sampleCount: samples.length,
    openSamples: samples.filter((s) => s.status === "planned" || s.status === "in_progress" || s.status === "on_hold").length,
    submittedSamples: samples.filter((s) => s.status === "submitted").length,
    approvedSamples: samples.filter((s) => s.status === "approved").length,
    delayedSamples: samples.filter((s) => s.delayDays > 0).length,
    latestSample: latest
      ? { id: latest.id, code: latest.code, type: latest.type, round: latest.round, status: latest.status, location: latest.location }
      : null,
    isDemo: !!o.isDemo,
  };
}

/** Orders with their samples rolled up. Pass `samples` when the caller already loaded them. */
export async function loadOrders(filter: QueryFilter<IOrder> = {}, samples?: SampleView[]): Promise<OrderView[]> {
  await connectDB();
  const [docs, ctx, settings] = await Promise.all([Order.find(filter).sort({ createdAt: -1 }).lean(), sampleCtx(), getSettings()]);
  const ids = docs.map((d) => d._id);
  const all = samples ?? (await loadSamples({ order: { $in: ids } }, { sort: { createdAt: 1 } }));
  const byOrder = new Map<string, SampleView[]>();
  for (const s of [...all].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const list = byOrder.get(s.orderId) ?? [];
    list.push(s);
    byOrder.set(s.orderId, list);
  }
  return docs.map((o) => orderView(o as IOrder, ctx, settings.conversionWindowDays, byOrder.get(String(o._id)) ?? []));
}

export async function loadOrder(id: string): Promise<{ order: OrderView; samples: SampleView[] } | null> {
  if (!Types.ObjectId.isValid(id)) return null;
  await connectDB();
  const samples = await loadSamples({ order: new Types.ObjectId(id) }, { sort: { createdAt: 1 } });
  const [order] = await loadOrders({ _id: new Types.ObjectId(id) }, samples);
  return order ? { order, samples } : null;
}

/* ----------------------------------------------------------------- tailors */

export function toTailorView(t: ITailor): TailorView {
  return {
    id: String(t._id),
    code: t.code,
    name: t.name,
    phone: t.phone ?? "",
    grade: t.grade,
    skill: t.skill,
    dailyWage: t.dailyWage,
    joinedOn: iso(t.joinedOn),
    active: t.active,
    isDemo: !!t.isDemo,
  };
}

export async function listTailors(includeInactive = false): Promise<TailorView[]> {
  await connectDB();
  const docs = await Tailor.find(includeInactive ? {} : { active: true }).sort({ active: -1, code: 1 }).lean();
  return docs.map(toTailorView);
}

/* -------------------------------------------------------------- production */

/** Production logs between two factory dates (inclusive), with computed metrics. */
export async function loadProductionLogs(from: string, to: string, extra: QueryFilter<IProductionLog> = {}): Promise<ProductionLogView[]> {
  await connectDB();
  const [logs, tailors, ctx] = await Promise.all([
    ProductionLog.find({ ...extra, date: { $gte: isoToDate(from)!, $lte: isoToDate(to)! } }).sort({ date: 1 }).lean(),
    Tailor.find().select("code name grade").lean(),
    sampleCtx(),
  ]);
  const tailorMap = new Map(tailors.map((t) => [String(t._id), t]));
  const sampleIds = [...new Set(logs.flatMap((l) => l.lines.map((x) => String(x.sample))))];
  const samples = await Sample.find({ _id: { $in: sampleIds } }).select("code order buyer").lean();
  const sampleMap = new Map(samples.map((s) => [String(s._id), s]));

  return logs.map((l) => {
    const t = tailorMap.get(String(l.tailor));
    const lines = l.lines.map((x) => {
      const s = sampleMap.get(String(x.sample));
      const buyer = s ? ctx.buyers.get(String(s.buyer)) : undefined;
      return {
        id: String(x._id),
        sampleId: String(x.sample),
        sampleCode: s?.code ?? "—",
        styleNo: s ? (ctx.orders.get(String(s.order))?.styleNo ?? "") : "",
        buyerName: buyer?.name ?? "",
        buyerColorIndex: buyer?.colorIndex ?? 7,
        pieces: x.pieces,
        sam: x.sam,
        rate: x.rate,
      };
    });
    const hours = l.attendance === "absent" ? 0 : l.hours * (ATTENDANCE_META[l.attendance]?.factor ?? 1) || 0;
    return {
      id: String(l._id),
      date: iso(l.date)!,
      tailorId: String(l.tailor),
      tailorName: t?.name ?? "Unknown",
      tailorCode: t?.code ?? "—",
      grade: t?.grade ?? "B",
      attendance: l.attendance,
      hours: l.hours,
      overtimeHours: l.overtimeHours,
      wage: l.wage,
      lines,
      remarks: l.remarks ?? "",
      enteredByName: l.enteredByName ?? "",
      metrics: computeDay({ wage: l.wage, hours, overtimeHours: l.overtimeHours, lines }),
    };
  });
}

export type SampleLabour = { pieces: number; minutes: number; cost: number; value: number };

/** Stitching labour charged to each sample: every tailor-day wage split by earned minutes. */
export async function labourBySample(sampleIds?: string[]): Promise<Map<string, SampleLabour>> {
  await connectDB();
  const filter = sampleIds ? { "lines.sample": { $in: sampleIds.map((id) => new Types.ObjectId(id)) } } : {};
  const logs = await ProductionLog.find(filter).select("wage lines").lean();
  const out = new Map<string, SampleLabour>();
  for (const l of logs) {
    const lines = l.lines.map((x) => ({ sampleId: String(x.sample), pieces: x.pieces, sam: x.sam, rate: x.rate }));
    const shares = allocateWage(l.wage, lines);
    for (const x of lines) {
      const cur = out.get(x.sampleId) ?? { pieces: 0, minutes: 0, cost: 0, value: 0 };
      cur.pieces += x.pieces;
      cur.minutes += x.pieces * x.sam;
      cur.value += x.pieces * x.rate;
      out.set(x.sampleId, cur);
    }
    for (const [id, cost] of shares) {
      const cur = out.get(id);
      if (cur) cur.cost += cost;
    }
  }
  return out;
}

/* ---------------------------------------------------------------- activity */

export function toActivityView(a: IActivity): ActivityView {
  return {
    id: String(a._id),
    kind: a.kind,
    action: a.action,
    message: a.message,
    actorName: a.actorName,
    actorRole: a.actorRole ?? "",
    sampleId: sid(a.sample),
    orderId: sid(a.order),
    buyerId: sid(a.buyer),
    createdAt: stamp(a.createdAt)!,
  };
}

export async function loadActivity(filter: QueryFilter<IActivity> = {}, limit = 50): Promise<ActivityView[]> {
  await connectDB();
  const docs = await Activity.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  return docs.map((a) => toActivityView(a as IActivity));
}
