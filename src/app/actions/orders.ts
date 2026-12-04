"use server";

import { z } from "zod";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { addDays, isoToDate } from "@/lib/format";
import { Buyer } from "@/lib/models/buyer";
import { Order } from "@/lib/models/order";
import { Sample } from "@/lib/models/sample";
import { getSettings, logActivity, touch } from "@/lib/server/core";
import { nextOrderCode } from "@/lib/server/sample-ops";
import {
  fieldErrors,
  formValues,
  isObjectId,
  isoDate,
  optionalNumber,
  optionalText,
  orderSchema,
  requiredText,
  type FormState,
} from "@/lib/validations";

function read(formData: FormData) {
  return orderSchema.safeParse(Object.fromEntries(["buyer", "styleNo", "styleName", "garmentType", "fabric", "gsm", "colors", "sizeRange", "season", "expectedQty", "targetPrice", "currency", "priority", "enquiryDate", "merchandiser", "notes"].map((k) => [k, formData.get(k) ?? undefined])));
}

function toDoc(d: z.infer<typeof orderSchema>) {
  return {
    ...d,
    colors: (d.colors ?? "")
      .split(/[,;\n]/)
      .map((c) => c.trim())
      .filter(Boolean),
    enquiryDate: isoToDate(d.enquiryDate)!,
  };
}

export async function createOrder(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageOrders");
  const parsed = read(formData);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  const buyer = await Buyer.findById(parsed.data.buyer).select("name");
  if (!buyer) return { errors: { buyer: ["Choose a buyer"] }, values: formValues(formData) };

  const order = await Order.create({
    ...toDoc(parsed.data),
    merchandiser: parsed.data.merchandiser ?? (user.role === "merchandiser" ? user.id : undefined),
    code: await nextOrderCode(),
    createdBy: user.id,
    conversion: { status: "open" },
  });
  await logActivity(user, {
    kind: "order",
    action: "create",
    message: `Opened ${order.code} · ${order.styleNo} ${order.styleName} for ${buyer.name}`,
    order: order._id,
    buyer: buyer._id,
  });
  touch();
  return { ok: true, message: `Order ${order.code} created. Plan its first sample next.`, redirectTo: `/orders/${order._id}` };
}

export async function updateOrder(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageOrders");
  if (!isObjectId(id)) return { message: "Order not found" };
  const parsed = read(formData);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  const order = await Order.findById(id);
  if (!order) return { message: "Order not found" };
  const doc = toDoc(parsed.data);
  const buyerChanged = String(order.buyer) !== doc.buyer;
  order.set({ ...doc, merchandiser: doc.merchandiser ?? undefined });
  for (const k of ["fabric", "gsm", "sizeRange", "season", "expectedQty", "targetPrice", "notes", "merchandiser"] as const) {
    if (doc[k] === undefined) order.set(k, undefined);
  }
  await order.save();
  // Samples carry the buyer for fast analytics: keep them in step.
  if (buyerChanged) await Sample.updateMany({ order: order._id }, { $set: { buyer: order.buyer } });

  await logActivity(user, { kind: "order", action: "update", message: `Updated ${order.code} · ${order.styleNo}`, order: order._id, buyer: order.buyer });
  touch();
  return { ok: true, message: "Order saved", redirectTo: `/orders/${order._id}` };
}

export async function setOrderCancelled(id: string, cancelled: boolean) {
  const user = await requirePermission("manageOrders");
  if (!isObjectId(id)) return;
  await connectDB();
  const order = await Order.findByIdAndUpdate(id, { $set: { cancelled } }, { returnDocument: "after" });
  if (!order) return;
  await logActivity(user, {
    kind: "order",
    action: cancelled ? "cancel" : "reopen",
    message: `${cancelled ? "Dropped" : "Reopened"} ${order.code} · ${order.styleNo}`,
    order: order._id,
    buyer: order.buyer,
  });
  touch();
}

export async function deleteOrder(id: string): Promise<FormState> {
  const user = await requirePermission("manageOrders");
  if (!isObjectId(id)) return { message: "Order not found" };
  await connectDB();
  if (await Sample.exists({ order: id })) return { message: "This order has samples. Drop the order instead of deleting it." };
  const order = await Order.findByIdAndDelete(id);
  if (order) await logActivity(user, { kind: "order", action: "delete", message: `Deleted ${order.code} · ${order.styleNo}`, buyer: order.buyer });
  touch();
  return { ok: true, message: "Order deleted", redirectTo: "/orders" };
}

/* ------------------------------------------------------- bulk conversion */

const convertedSchema = z.object({
  poNumber: requiredText("PO number", 60),
  poDate: isoDate("PO date"),
  poQty: optionalNumber("PO quantity", { min: 1, int: true }),
  poValueInr: optionalNumber("PO value", { min: 0 }),
  remarks: optionalText(1000),
});

export async function recordBulkPO(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageConversion");
  if (!isObjectId(id)) return { message: "Order not found" };
  const parsed = convertedSchema.safeParse(Object.fromEntries(["poNumber", "poDate", "poQty", "poValueInr", "remarks"].map((k) => [k, formData.get(k) ?? undefined])));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  const order = await Order.findById(id);
  if (!order) return { message: "Order not found" };
  const poDate = isoToDate(parsed.data.poDate)!;
  if (order.conversion.finalSubmittedAt && poDate < order.conversion.finalSubmittedAt) {
    return { errors: { poDate: ["PO date cannot be before the final sample submission"] }, values: formValues(formData) };
  }
  order.conversion.status = "converted";
  order.conversion.poNumber = parsed.data.poNumber;
  order.conversion.poDate = poDate;
  order.conversion.poQty = parsed.data.poQty;
  order.conversion.poValueInr = parsed.data.poValueInr;
  order.conversion.remarks = parsed.data.remarks;
  order.conversion.lostReason = undefined;
  order.conversion.decidedAt = new Date();
  await order.save();

  await logActivity(user, {
    kind: "conversion",
    action: "converted",
    message: `${order.code} · ${order.styleNo} converted to bulk: PO ${parsed.data.poNumber}${parsed.data.poQty ? ` for ${parsed.data.poQty.toLocaleString("en-IN")} pcs` : ""}`,
    order: order._id,
    buyer: order.buyer,
  });
  touch();
  return { ok: true, message: "Bulk order recorded" };
}

const lostSchema = z.object({ lostReason: requiredText("Reason", 500, 3) });

export async function markOrderLost(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageConversion");
  if (!isObjectId(id)) return { message: "Order not found" };
  const parsed = lostSchema.safeParse({ lostReason: formData.get("lostReason") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  const order = await Order.findById(id);
  if (!order) return { message: "Order not found" };
  order.conversion.status = "lost";
  order.conversion.lostReason = parsed.data.lostReason;
  order.conversion.decidedAt = new Date();
  await order.save();
  await logActivity(user, { kind: "conversion", action: "lost", message: `${order.code} · ${order.styleNo} marked lost: ${parsed.data.lostReason}`, order: order._id, buyer: order.buyer });
  touch();
  return { ok: true, message: "Marked as not converted" };
}

export async function reopenConversion(id: string) {
  const user = await requirePermission("manageConversion");
  if (!isObjectId(id)) return;
  await connectDB();
  const order = await Order.findById(id);
  if (!order) return;
  order.conversion.status = "open";
  order.conversion.decidedAt = undefined;
  order.conversion.lostReason = undefined;
  order.conversion.poNumber = undefined;
  order.conversion.poDate = undefined;
  order.conversion.poQty = undefined;
  order.conversion.poValueInr = undefined;
  await order.save();
  await logActivity(user, { kind: "conversion", action: "reopen", message: `Reopened bulk conversion for ${order.code}`, order: order._id, buyer: order.buyer });
  touch();
}

const submissionSchema = z.object({ finalSubmittedAt: isoDate("Submission date") });

/** Manual start of the 45-day clock (for samples dispatched before the system was in use). */
export async function setFinalSubmission(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageConversion");
  if (!isObjectId(id)) return { message: "Order not found" };
  const parsed = submissionSchema.safeParse({ finalSubmittedAt: formData.get("finalSubmittedAt") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  await connectDB();
  const order = await Order.findById(id);
  if (!order) return { message: "Order not found" };
  const settings = await getSettings();
  const at = isoToDate(parsed.data.finalSubmittedAt)!;
  order.conversion.finalSubmittedAt = at;
  order.conversion.dueAt = addDays(at, settings.conversionWindowDays);
  await order.save();
  await logActivity(user, { kind: "conversion", action: "clock", message: `Set final submission for ${order.code} to ${parsed.data.finalSubmittedAt}`, order: order._id, buyer: order.buyer });
  touch();
  return { ok: true, message: `${settings.conversionWindowDays}-day window started` };
}
