import "server-only";
import { cache } from "react";
import { Types, type QueryFilter } from "mongoose";
import { connectDB } from "@/lib/db";
import { todayISO } from "@/lib/format";
import { Activity, type IActivity } from "@/lib/models/activity";
import { Buyer, type IBuyer } from "@/lib/models/buyer";
import { User, type IUser } from "@/lib/models/user";
import type { ActivityView, BuyerRef, BuyerView, PersonRef, UserView } from "@/lib/types";

export const stamp = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
export const sid = (v: unknown) => (v ? String(v) : null);

/** Factory "today". Call only after a dynamic API (cookies via requireUser) in a page. */
export function getToday(): string {
  return todayISO();
}

/** Request time in ms (for "5 min ago" labels). Call only after a dynamic API. */
export function getNow(): number {
  return Date.now();
}

/* ------------------------------------------------------------------ buyers */

export function toBuyerRef(b: Pick<IBuyer, "_id" | "name" | "code" | "colorIndex" | "country">): BuyerRef {
  return { id: String(b._id), name: b.name, code: b.code, colorIndex: b.colorIndex ?? 0, country: b.country ?? "" };
}

export const UNKNOWN_BUYER: BuyerRef = { id: "", name: "Unknown buyer", code: "—", colorIndex: 7, country: "" };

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

export const getPeople = cache(async (): Promise<Map<string, PersonRef & { role: string; email: string; active: boolean }>> => {
  await connectDB();
  const docs = await User.find().select("name role email active").lean();
  return new Map(docs.map((u) => [String(u._id), { id: String(u._id), name: u.name, role: u.role, email: u.email ?? "", active: u.active }]));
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

/** Active merchandisers (sample order owners). */
export async function listMerchandisers(): Promise<PersonRef[]> {
  await connectDB();
  const docs = await User.find({ role: "merchandiser", active: true }).select("name").sort({ name: 1 }).lean();
  return docs.map((u) => ({ id: String(u._id), name: u.name }));
}

/** Everyone who can chat (merchandisers and MDs), for mentions and forwarding. */
export async function listChatPeople(): Promise<Array<PersonRef & { role: string }>> {
  await connectDB();
  const docs = await User.find({ role: { $in: ["merchandiser", "md"] }, active: true }).select("name role").sort({ name: 1 }).lean();
  return docs.map((u) => ({ id: String(u._id), name: u.name, role: u.role }));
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
    orderId: sid(a.order),
    buyerId: sid(a.buyer),
    stageKey: a.stageKey ?? null,
    createdAt: stamp(a.createdAt)!,
  };
}

export async function loadActivity(filter: QueryFilter<IActivity> = {}, limit = 50): Promise<ActivityView[]> {
  await connectDB();
  const docs = await Activity.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  return docs.map((a) => toActivityView(a as IActivity));
}
