"use server";

// Bulk conversion after a sample order reaches Order Confirmation:
// buyer response → converted (bulk PO) or rejected.
import { Types } from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { CONFIRMATION_STAGE } from "@/lib/domain";
import { dateToISO, formatDate, isoToDate } from "@/lib/format";
import { SampleOrder } from "@/lib/models/sample-order";
import { logActivity, touch } from "@/lib/server/core";
import { getToday } from "@/lib/server/data";
import { refreshOrder, type OrderDoc } from "@/lib/server/orders";
import { fieldErrors, formValues, isObjectId, isoDate, optionalNumber, optionalText, requiredText, type FormState } from "@/lib/validations";

async function loadOpen(orderId: string): Promise<OrderDoc | string> {
  if (!isObjectId(orderId)) return "Sample order not found";
  await connectDB();
  const doc = await SampleOrder.findById(orderId);
  if (!doc) return "Sample order not found";
  if (doc.cancelled) return "This sample order is cancelled.";
  const s = doc.conversion.status;
  if (s === "not_reached") return "This sample order has not reached Order Confirmation yet.";
  if (s === "converted" || s === "rejected") return "A bulk decision is already recorded. Reopen it to change it.";
  return doc;
}

/** Decision / response date: today or earlier, not before the order reached confirmation. */
function checkDate(doc: OrderDoc, date: string): string | null {
  if (date > getToday()) return "The date cannot be in the future";
  const reached = doc.conversion.reachedAt ? dateToISO(doc.conversion.reachedAt) : dateToISO(doc.orderDate);
  if (date < reached) return `Must be on or after ${formatDate(reached)} (when it reached Order Confirmation)`;
  return null;
}

async function save(doc: OrderDoc) {
  doc.lastActivityAt = new Date();
  refreshOrder(doc);
  doc.markModified("stages");
  doc.markModified("conversion");
  await doc.save();
}

/** Closes (or reopens) the Order Confirmation stage alongside the decision. */
function closeConfirmation(doc: OrderDoc, date: string, user: { id: string; name: string }, remark?: string) {
  const oc = doc.stages.find((s) => s.key === CONFIRMATION_STAGE);
  if (!oc) return;
  const at = isoToDate(date)!;
  oc.status = "done";
  if (!oc.actualStart) oc.actualStart = doc.conversion.reachedAt ?? at;
  oc.actualEnd = at;
  oc.updatedAt = new Date();
  oc.updatedByName = user.name;
  if (remark) oc.remarks.push({ text: remark, at: new Date(), by: new Types.ObjectId(user.id), byName: user.name });
}

/* ---------------------------------------------------------------- response */

const responseSchema = z.object({ date: isoDate("Response date"), response: requiredText("Buyer response", 2000, 2) });

export async function recordResponse(orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageConversion");
  const parsed = responseSchema.safeParse({ date: formData.get("date"), response: formData.get("response") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const doc = await loadOpen(orderId);
  if (typeof doc === "string") return { message: doc };
  const bad = checkDate(doc, parsed.data.date);
  if (bad) return { errors: { date: [bad] }, values: formValues(formData) };

  doc.conversion.status = "responded";
  doc.conversion.respondedAt = isoToDate(parsed.data.date);
  doc.conversion.response = parsed.data.response;
  doc.conversion.byName = user.name;
  await save(doc);
  await logActivity(user, { kind: "conversion", action: "response", message: `${doc.code}: buyer responded: ${parsed.data.response}`, order: doc._id, buyer: doc.buyer });
  touch();
  return { ok: true, message: "Buyer response recorded" };
}

/* --------------------------------------------------------------- converted */

const convertedSchema = z.object({
  date: isoDate("Bulk order date"),
  poNumber: requiredText("Bulk PO number", 60),
  poQty: optionalNumber("PO quantity", { min: 1, max: 10_000_000, int: true }),
  remarks: optionalText(1000),
});

export async function markConverted(orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageConversion");
  const parsed = convertedSchema.safeParse({
    date: formData.get("date"),
    poNumber: formData.get("poNumber"),
    poQty: formData.get("poQty"),
    remarks: formData.get("remarks"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const doc = await loadOpen(orderId);
  if (typeof doc === "string") return { message: doc };
  const bad = checkDate(doc, parsed.data.date);
  if (bad) return { errors: { date: [bad] }, values: formValues(formData) };

  const c = doc.conversion;
  const at = isoToDate(parsed.data.date);
  c.status = "converted";
  c.decidedAt = at;
  if (!c.respondedAt) c.respondedAt = at;
  c.poNumber = parsed.data.poNumber;
  c.poQty = parsed.data.poQty ?? null;
  c.reason = "";
  c.byName = user.name;
  closeConfirmation(doc, parsed.data.date, user, parsed.data.remarks ? `Converted (PO ${parsed.data.poNumber}): ${parsed.data.remarks}` : undefined);
  await save(doc);
  await logActivity(user, {
    kind: "conversion",
    action: "converted",
    message: `${doc.code}: converted to bulk, PO ${parsed.data.poNumber}${parsed.data.poQty ? ` · ${parsed.data.poQty} pcs` : ""}`,
    order: doc._id,
    buyer: doc.buyer,
  });
  touch();
  return { ok: true, message: `${doc.code} converted to bulk` };
}

/* ---------------------------------------------------------------- rejected */

const rejectedSchema = z.object({ date: isoDate("Decision date"), reason: requiredText("Reason", 1000, 2) });

export async function markRejected(orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageConversion");
  const parsed = rejectedSchema.safeParse({ date: formData.get("date"), reason: formData.get("reason") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const doc = await loadOpen(orderId);
  if (typeof doc === "string") return { message: doc };
  const bad = checkDate(doc, parsed.data.date);
  if (bad) return { errors: { date: [bad] }, values: formValues(formData) };

  const c = doc.conversion;
  const at = isoToDate(parsed.data.date);
  c.status = "rejected";
  c.decidedAt = at;
  if (!c.respondedAt) c.respondedAt = at;
  c.reason = parsed.data.reason;
  c.poNumber = "";
  c.poQty = null;
  c.byName = user.name;
  closeConfirmation(doc, parsed.data.date, user);
  await save(doc);
  await logActivity(user, { kind: "conversion", action: "rejected", message: `${doc.code}: buyer rejected: ${parsed.data.reason}`, order: doc._id, buyer: doc.buyer });
  touch();
  return { ok: true, message: `${doc.code} marked as rejected` };
}

/* ------------------------------------------------------------------ reopen */

/** Undoes a converted / rejected decision (back to awaiting, or responded if a response is on file). */
export async function reopenConversion(orderId: string): Promise<FormState> {
  const user = await requirePermission("manageConversion");
  if (!isObjectId(orderId)) return { message: "Sample order not found" };
  await connectDB();
  const doc = await SampleOrder.findById(orderId);
  if (!doc) return { message: "Sample order not found" };
  const c = doc.conversion;
  if (c.status !== "converted" && c.status !== "rejected") return { message: "There is no bulk decision to reopen." };

  const was = c.status;
  c.status = c.response ? "responded" : "awaiting";
  if (!c.response) c.respondedAt = null;
  c.decidedAt = null;
  c.poNumber = "";
  c.poQty = null;
  c.reason = "";
  c.byName = user.name;
  const oc = doc.stages.find((s) => s.key === CONFIRMATION_STAGE);
  if (oc) {
    oc.status = "in_progress";
    oc.actualEnd = null;
    oc.updatedAt = new Date();
    oc.updatedByName = user.name;
    oc.remarks.push({ text: `Bulk decision (${was}) reopened`, at: new Date(), by: new Types.ObjectId(user.id), byName: user.name });
  }
  await save(doc);
  await logActivity(user, { kind: "conversion", action: "reopen", message: `${doc.code}: reopened the bulk decision (was ${was})`, order: doc._id, buyer: doc.buyer });
  touch();
  return { ok: true, message: "Bulk decision reopened" };
}
