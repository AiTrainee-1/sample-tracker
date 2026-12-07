"use server";

import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { Buyer } from "@/lib/models/buyer";
import { Notification } from "@/lib/models/notification";
import { SampleOrder, type IOrderStage } from "@/lib/models/sample-order";
import { User } from "@/lib/models/user";
import { parseOrderForm } from "@/lib/order-schema";
import { isoToDate } from "@/lib/format";
import { logActivity, touch } from "@/lib/server/core";
import { claimFiles, deleteFiles, storedToRef } from "@/lib/server/files";
import { notify } from "@/lib/server/notify";
import { nextOrderCode, refreshOrder } from "@/lib/server/orders";
import { formValues, isObjectId, type FormState } from "@/lib/validations";

/** A stage someone has already worked on: it cannot be removed from the order. */
function hasProgress(s: Pick<IOrderStage, "status" | "delays" | "remarks" | "files">) {
  return s.status !== "pending" || (s.delays?.length ?? 0) > 0 || (s.remarks?.length ?? 0) > 0 || (s.files?.length ?? 0) > 0;
}

function optional(v: string | undefined) {
  return v === undefined || v === "" ? undefined : v;
}

/* ------------------------------------------------------------------ create */

export async function createOrder(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("createOrders");
  const parsed = parseOrderForm(formData);
  if (!parsed.ok) return { errors: parsed.errors, message: parsed.message, values: formValues(formData) };
  const f = parsed.fields;

  await connectDB();
  if (!(await Buyer.exists({ _id: f.buyer, active: true }))) return { errors: { buyer: ["Choose an active buyer"] }, values: formValues(formData) };

  const files = await claimFiles(parsed.techPack, user.id, ["techpack"]);
  const orderDate = isoToDate(f.orderDate)!;
  const now = new Date();
  const doc = new SampleOrder({
    code: await nextOrderCode(),
    name: f.name,
    buyer: f.buyer,
    ioNumber: optional(f.ioNumber),
    color: optional(f.color),
    style: optional(f.style),
    description: optional(f.description),
    season: optional(f.season),
    category: f.category,
    quantity: f.quantity,
    fabricType: f.fabricType,
    orderDate,
    deliveryDate: f.deliveryDate ? isoToDate(f.deliveryDate) : undefined,
    techPack: files.map(storedToRef),
    stages: parsed.stages.map((s) => ({
      ...s,
      status: "pending",
      delays: [],
      remarks: [],
      files: [],
      plannedStart: orderDate,
      plannedEnd: orderDate,
      baselineStart: orderDate,
      baselineEnd: orderDate,
    })),
    conversion: { status: "not_reached" },
    cancelled: false,
    merchandiser: user.id,
    lastActivityAt: now,
    createdBy: user.id,
  });
  refreshOrder(doc);
  await doc.save();

  await logActivity(user, {
    kind: "order",
    action: "create",
    message: `Created sample order ${doc.code} · ${doc.name} (${parsed.stages.length} stages)`,
    order: doc._id,
    buyer: doc.buyer,
  });
  touch();
  return { ok: true, message: `Sample order ${doc.code} created`, redirectTo: `/sample-orders/${doc._id}` };
}

/* ------------------------------------------------------------------ update */

export async function updateOrder(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("editOrders");
  if (!isObjectId(id)) return { message: "Sample order not found" };
  const parsed = parseOrderForm(formData);
  if (!parsed.ok) return { errors: parsed.errors, message: parsed.message, values: formValues(formData) };
  const f = parsed.fields;

  await connectDB();
  const doc = await SampleOrder.findById(id);
  if (!doc) return { message: "Sample order not found" };
  if (String(doc.buyer) !== f.buyer && !(await Buyer.exists({ _id: f.buyer, active: true })))
    return { errors: { buyer: ["Choose an active buyer"] }, values: formValues(formData) };

  // Stages: keep everything recorded on stages that stay; refuse to drop worked-on stages.
  const keep = new Set(parsed.stages.map((s) => s.key));
  const blocked = doc.stages.find((s) => !keep.has(s.key) && hasProgress(s));
  if (blocked) {
    const message = `"${blocked.name}" already has updates, so it cannot be removed.`;
    return { errors: { stages: [message] }, message, values: formValues(formData) };
  }
  const plain = doc.toObject();
  const existing = new Map(plain.stages.map((s) => [s.key, s]));
  const orderDate = isoToDate(f.orderDate)!;
  const stages = parsed.stages.map((s) => {
    const old = existing.get(s.key);
    if (old) {
      return { ...old, name: s.name, parent: s.parent, role: s.role, after: s.after, days: s.days, minDays: s.minDays };
    }
    return {
      ...s,
      status: "pending" as const,
      delays: [],
      remarks: [],
      files: [],
      plannedStart: orderDate,
      plannedEnd: orderDate,
      baselineStart: orderDate,
      baselineEnd: orderDate,
    };
  });
  const added = parsed.stages.filter((s) => !existing.has(s.key)).length;
  const removed = doc.stages.filter((s) => !keep.has(s.key)).length;

  // Tech pack: keep the files still listed, add fresh uploads, delete the rest.
  const currentIds = new Set(doc.techPack.map((t) => String(t.fileId)));
  const wanted = parsed.techPack;
  const fresh = await claimFiles(
    wanted.filter((w) => !currentIds.has(w)),
    user.id,
    ["techpack"],
  );
  const freshById = new Map(fresh.map((x) => [String(x._id), storedToRef(x)]));
  const keptById = new Map(plain.techPack.map((t) => [String(t.fileId), t]));
  const techPack = wanted.map((w) => keptById.get(w) ?? freshById.get(w)).filter((x) => !!x);
  const dropped = doc.techPack.filter((t) => !wanted.includes(String(t.fileId))).map((t) => t.fileId);

  // Reassign (admin only).
  let newOwner: string | null = null;
  if (user.role === "admin" && f.merchandiser && f.merchandiser !== String(doc.merchandiser)) {
    const merch = await User.findOne({ _id: f.merchandiser, role: "merchandiser", active: true }).select("name").lean();
    if (!merch) return { errors: { merchandiser: ["Choose an active merchandiser"] }, values: formValues(formData) };
    newOwner = String(merch._id);
  }

  doc.set({
    name: f.name,
    buyer: f.buyer,
    ioNumber: optional(f.ioNumber),
    color: optional(f.color),
    style: optional(f.style),
    description: optional(f.description),
    season: optional(f.season),
    category: f.category,
    quantity: f.quantity,
    fabricType: f.fabricType,
    orderDate,
    deliveryDate: f.deliveryDate ? isoToDate(f.deliveryDate) : undefined,
    techPack,
    stages,
    lastActivityAt: new Date(),
  });
  if (newOwner) doc.merchandiser = new Types.ObjectId(newOwner);
  refreshOrder(doc);
  await doc.save();
  await deleteFiles(dropped);

  const changes = [added ? `${added} stage${added === 1 ? "" : "s"} added` : "", removed ? `${removed} removed` : ""].filter(Boolean).join(", ");
  await logActivity(user, {
    kind: "order",
    action: "update",
    message: `Updated sample order ${doc.code}${changes ? ` (${changes})` : ""}`,
    order: doc._id,
    buyer: doc.buyer,
  });
  if (newOwner) {
    await notify([newOwner], {
      kind: "assigned",
      title: `${doc.code} · ${doc.name} is now yours`,
      body: `${user.name} assigned this sample order to you.`,
      href: `/sample-orders/${doc._id}`,
      order: doc._id,
      fromName: user.name,
    });
    await logActivity(user, { kind: "order", action: "assign", message: `Reassigned ${doc.code} to a new merchandiser`, order: doc._id, buyer: doc.buyer });
  }
  touch();
  return { ok: true, message: `${doc.code} saved`, redirectTo: `/sample-orders/${doc._id}` };
}

/* ------------------------------------------------------------- delete / cancel */

export async function deleteOrder(id: string): Promise<FormState> {
  const user = await requirePermission("editOrders");
  if (!isObjectId(id)) return { message: "Sample order not found" };
  await connectDB();
  const doc = await SampleOrder.findById(id);
  if (!doc) return { message: "Sample order not found" };
  if (user.role !== "admin" && (doc.stages.some(hasProgress) || doc.conversion?.status !== "not_reached")) {
    return { message: "This sample order already has updates. Cancel it instead, or ask the admin to delete it." };
  }
  const fileIds = [...doc.techPack.map((t) => t.fileId), ...doc.stages.flatMap((s) => (s.files ?? []).map((x) => x.fileId))];
  const { code, name, buyer } = doc;
  await doc.deleteOne();
  await Promise.all([deleteFiles(fileIds), Notification.deleteMany({ order: id })]);
  await logActivity(user, { kind: "order", action: "delete", message: `Deleted sample order ${code} · ${name}`, buyer });
  touch();
  return { ok: true, message: `${code} deleted`, redirectTo: "/sample-orders" };
}

export async function cancelOrder(id: string, reason: string): Promise<FormState> {
  const user = await requirePermission("editOrders");
  if (!isObjectId(id)) return { message: "Sample order not found" };
  const why = String(reason ?? "").trim().slice(0, 500);
  if (why.length < 3) return { message: "Give a short reason for cancelling" };
  await connectDB();
  const doc = await SampleOrder.findById(id);
  if (!doc) return { message: "Sample order not found" };
  if (doc.cancelled) return { ok: true, message: `${doc.code} is already cancelled` };
  doc.cancelled = true;
  doc.cancelReason = why;
  doc.lastActivityAt = new Date();
  refreshOrder(doc);
  await doc.save();
  await logActivity(user, { kind: "order", action: "cancel", message: `Cancelled ${doc.code}: ${why}`, order: doc._id, buyer: doc.buyer });
  touch();
  return { ok: true, message: `${doc.code} cancelled` };
}

export async function reopenOrder(id: string): Promise<FormState> {
  const user = await requirePermission("editOrders");
  if (!isObjectId(id)) return { message: "Sample order not found" };
  await connectDB();
  const doc = await SampleOrder.findById(id);
  if (!doc) return { message: "Sample order not found" };
  if (!doc.cancelled) return { ok: true, message: `${doc.code} is already open` };
  doc.cancelled = false;
  doc.cancelReason = undefined;
  doc.lastActivityAt = new Date();
  refreshOrder(doc);
  await doc.save();
  await logActivity(user, { kind: "order", action: "reopen", message: `Reopened ${doc.code}`, order: doc._id, buyer: doc.buyer });
  touch();
  return { ok: true, message: `${doc.code} reopened` };
}
