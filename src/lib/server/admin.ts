import "server-only";
import mongoose, { type QueryFilter } from "mongoose";
import { connectDB } from "@/lib/db";
import { OPEN_SAMPLE_STATUSES } from "@/lib/domain";
import { addDaysISO, FACTORY_TZ, isoToDate } from "@/lib/format";
import { Activity, type ActivityKind, type IActivity } from "@/lib/models/activity";
import { Buyer } from "@/lib/models/buyer";
import { Order } from "@/lib/models/order";
import { Sample } from "@/lib/models/sample";
import { Settings } from "@/lib/models/settings";
import { Tailor } from "@/lib/models/tailor";
import { User } from "@/lib/models/user";
import { isRole, type Role } from "@/lib/roles";
import { toActivityView } from "@/lib/server/data";
import type { ActivityView } from "@/lib/types";

/* --------------------------------------------------------------- time zone */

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

/** "Good morning" / "Good afternoon" / "Good evening" for the factory's local time. */
export function greetingAt(nowMs: number): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: FACTORY_TZ, hour: "numeric", hourCycle: "h23" }).format(nowMs)) % 24;
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/* ------------------------------------------------------------------ health */

export type DbHealth = { ok: boolean; latencyMs: number | null; dbName: string; configuredDb: string; error?: string };

/** Pings MongoDB through the shared Mongoose connection. Never throws. */
export async function dbHealth(): Promise<DbHealth> {
  const configuredDb = process.env.MONGODB_DB || "sample-tracker";
  const started = performance.now();
  try {
    await connectDB();
    const db = mongoose.connection.db;
    if (!db) throw new Error("No database handle");
    await db.admin().ping();
    return { ok: true, latencyMs: Math.round(performance.now() - started), dbName: mongoose.connection.name || configuredDb, configuredDb };
  } catch (error) {
    console.error("[admin] database ping failed", error);
    return { ok: false, latencyMs: null, dbName: configuredDb, configuredDb, error: error instanceof Error ? error.name : "UnknownError" };
  }
}

/* ---------------------------------------------------------------- overview */

export type AdminOverview = {
  usersTotal: number;
  usersActive: number;
  buyers: number;
  orders: number;
  samples: number;
  openSamples: number;
  tailors: number;
  activeTailors: number;
  activityToday: number;
  byRole: Array<{ role: Role; total: number; active: number }>;
  settingsUpdatedAt: string | null;
};

export async function adminOverview(todayIso: string): Promise<AdminOverview> {
  await connectDB();
  const since = factoryDayStart(todayIso);
  const [usersTotal, usersActive, buyers, orders, samples, openSamples, tailors, activeTailors, activityToday, byRole, settings] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ active: true }),
    Buyer.countDocuments(),
    Order.countDocuments(),
    Sample.countDocuments(),
    Sample.countDocuments({ status: { $in: OPEN_SAMPLE_STATUSES } }),
    Tailor.countDocuments(),
    Tailor.countDocuments({ active: true }),
    Activity.countDocuments({ createdAt: { $gte: since } }),
    User.aggregate<{ _id: string; total: number; active: number }>([
      { $group: { _id: "$role", total: { $sum: 1 }, active: { $sum: { $cond: ["$active", 1, 0] } } } },
    ]),
    Settings.findById("global").select("updatedAt").lean(),
  ]);
  return {
    usersTotal,
    usersActive,
    buyers,
    orders,
    samples,
    openSamples,
    tailors,
    activeTailors,
    activityToday,
    byRole: byRole.filter((r) => isRole(r._id)).map((r) => ({ role: r._id as Role, total: r.total, active: r.active })),
    settingsUpdatedAt: settings?.updatedAt ? new Date(settings.updatedAt).toISOString() : null,
  };
}

/* ---------------------------------------------------------------- activity */

export const ACTIVITY_KINDS: ActivityKind[] = [
  "sample",
  "stage",
  "dispatch",
  "feedback",
  "conversion",
  "order",
  "buyer",
  "cost",
  "production",
  "tailor",
  "user",
  "workflow",
  "settings",
  "auth",
  "system",
];

export function isActivityKind(value: unknown): value is ActivityKind {
  return typeof value === "string" && (ACTIVITY_KINDS as string[]).includes(value);
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type ActivityQuery = { kind?: ActivityKind; q?: string; from?: string; to?: string; page: number; pageSize: number };

/** Filtered, paginated audit trail plus per-kind counts for the same filter (kind excluded). */
export async function queryActivity(query: ActivityQuery): Promise<{ items: ActivityView[]; total: number; kindCounts: Map<string, number> }> {
  await connectDB();
  const base: QueryFilter<IActivity> = {};
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q.slice(0, 80)), "i");
    base.$or = [{ actorName: rx }, { message: rx }];
  }
  if (query.from || query.to) {
    base.createdAt = {
      ...(query.from ? { $gte: factoryDayStart(query.from) } : {}),
      ...(query.to ? { $lt: factoryDayStart(addDaysISO(query.to, 1)) } : {}),
    };
  }
  const filter: QueryFilter<IActivity> = query.kind ? { ...base, kind: query.kind } : base;
  const [total, docs, counts] = await Promise.all([
    Activity.countDocuments(filter),
    Activity.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .lean(),
    Activity.aggregate<{ _id: string; n: number }>([{ $match: base }, { $group: { _id: "$kind", n: { $sum: 1 } } }]),
  ]);
  return {
    items: docs.map((d) => toActivityView(d as IActivity)),
    total,
    kindCounts: new Map(counts.map((c) => [c._id, c.n])),
  };
}

/* ---------------------------------------------------------------- admins */

/** Active administrators other than `exceptId` (the env system admin counts). */
export async function otherActiveAdmins(exceptId: string): Promise<number> {
  await connectDB();
  return User.countDocuments({ role: "admin", active: true, _id: { $ne: exceptId } });
}

/* ----------------------------------------------------------- usage stats */

export type ActivityStats = {
  today: number;
  week: number;
  people: Array<{ name: string; role: string; n: number; last: string }>;
};

/** Volume today / last 7 days and the most active people this week. */
export async function activityStats(todayIso: string): Promise<ActivityStats> {
  await connectDB();
  const dayStart = factoryDayStart(todayIso);
  const weekStart = factoryDayStart(addDaysISO(todayIso, -6));
  const [today, week, people] = await Promise.all([
    Activity.countDocuments({ createdAt: { $gte: dayStart } }),
    Activity.countDocuments({ createdAt: { $gte: weekStart } }),
    Activity.aggregate<{ _id: string; role: string; n: number; last: Date }>([
      { $match: { createdAt: { $gte: weekStart }, kind: { $ne: "auth" } } },
      { $group: { _id: "$actorName", role: { $last: "$actorRole" }, n: { $sum: 1 }, last: { $max: "$createdAt" } } },
      { $sort: { n: -1 } },
      { $limit: 8 },
    ]),
  ]);
  return { today, week, people: people.map((p) => ({ name: p._id ?? "System", role: p.role ?? "", n: p.n, last: new Date(p.last).toISOString() })) };
}
