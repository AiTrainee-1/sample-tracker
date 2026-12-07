"use server";

// Bulk conversion on the Order Confirmation stage (opens once the Costing Sheet is done):
//   Done      → converted into a bulk order
//   Cancel    → not converted into a bulk order
//   Pending   → decision not confirmed yet (with the latest update)
// Any of the three can be chosen again later; each leaves a remark on the stage.
import { Types } from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { requirePermission, type CurrentUser } from "@/lib/dal";
import { CONFIRMATION_STAGE } from "@/lib/domain";
import { dateToISO, formatDate, formatNumber, isoToDate } from "@/lib/format";
import { SampleOrder } from "@/lib/models/sample-order";
import { logActivity, touch } from "@/lib/server/core";
import { getToday } from "@/lib/server/data";
import { refreshOrder, type OrderDoc } from "@/lib/server/orders";
import { fieldErrors, formValues, isObjectId, isoDate, optionalNumber, optionalText, requiredText, type FormState } from "@/lib/validations";

/** The order, once its Order Confirmation stage is open (Costing Sheet done). */
async function loadReached(orderId: string): Promise<OrderDoc | string> {
  if (!isObjectId(orderId)) return "Sample order not found";
  await connectDB();
  const doc = await SampleOrder.findById(orderId);
  if (!doc) return "Sample order not found";
  if (doc.cancelled) return "This sample order is cancelled.";
  if (doc.conversion.status === "not_reached") return "Order Confirmation opens once the Costing Sheet stage is done.";
  return doc;
}

/** Decision / update date: today or earlier, not before the order reached confirmation. */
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

/** Updates the Order Confirmation stage alongside the decision and leaves a remark on it. */
function updateConfirmation(doc: OrderDoc, user: CurrentUser, remark: string, closeOn: string | null) {
  const oc = doc.stages.find((s) => s.key === CONFIRMATION_STAGE);
  if (!oc) return;
  const now = new Date();
  if (closeOn) {
    const at = isoToDate(closeOn)!;
    oc.status = "done";
    if (!oc.actualStart) oc.actualStart = doc.conversion.reachedAt ?? at;
    oc.actualEnd = at;
  } else {
    oc.status = "in_progress";
    if (!oc.actualStart) oc.actualStart = doc.conversion.reachedAt ?? now;
    oc.actualEnd = null;
  }
  oc.updatedAt = now;
  oc.updatedByName = user.name;
  oc.remarks.push({ text: remark, at: now, by: new Types.ObjectId(user.id), byName: user.name });
}

/* -------------------------------------------------------------------- done */

const doneSchema = z.object({
  date: isoDate("Bulk order date"),
  poNumber: requiredText("Bulk PO number", 60),
  poQty: optionalNumber("PO quantity", { min: 1, max: 10_000_000, int: true }),
  remarks: optionalText(1000),
});

/** Done: the sample order was converted into a bulk order. */
export async function markConverted(orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageConversion");
  const parsed = doneSchema.safeParse({
    date: formData.get("date"),
    poNumber: formData.get("poNumber"),
    poQty: formData.get("poQty"),
    remarks: formData.get("remarks"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const doc = await loadReached(orderId);
  if (typeof doc === "string") return { message: doc };
  const bad = checkDate(doc, parsed.data.date);
  if (bad) return { errors: { date: [bad] }, values: formValues(formData) };

  const { date, poNumber, poQty, remarks } = parsed.data;
  const c = doc.conversion;
  const at = isoToDate(date);
  c.status = "converted";
  c.decidedAt = at;
  if (!c.respondedAt) c.respondedAt = at;
  c.poNumber = poNumber;
  c.poQty = poQty ?? null;
  c.reason = "";
  c.byName = user.name;
  const po = `PO ${poNumber}${poQty ? ` · ${formatNumber(poQty)} pcs` : ""}`;
  updateConfirmation(doc, user, `Done: converted to bulk (${po})${remarks ? `. ${remarks}` : ""}`, date);
  await save(doc);
  await logActivity(user, { kind: "conversion", action: "converted", message: `${doc.code}: bulk conversion done, ${po}`, order: doc._id, buyer: doc.buyer });
  touch();
  return { ok: true, message: `${doc.code} marked Done: converted to bulk` };
}

/* ------------------------------------------------------------------ cancel */

const cancelSchema = z.object({ date: isoDate("Decision date"), reason: requiredText("Reason", 1000, 2) });

/** Cancel: the sample order was not converted into a bulk order. */
export async function markRejected(orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageConversion");
  const parsed = cancelSchema.safeParse({ date: formData.get("date"), reason: formData.get("reason") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const doc = await loadReached(orderId);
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
  updateConfirmation(doc, user, `Cancelled: not converted to bulk. ${parsed.data.reason}`, parsed.data.date);
  await save(doc);
  await logActivity(user, { kind: "conversion", action: "rejected", message: `${doc.code}: bulk conversion cancelled: ${parsed.data.reason}`, order: doc._id, buyer: doc.buyer });
  touch();
  return { ok: true, message: `${doc.code} marked Cancelled: not converted` };
}

/* ----------------------------------------------------------------- pending */

const pendingSchema = z.object({ date: isoDate("Update date"), note: requiredText("Update", 2000, 2) });

/** Pending: the decision is not confirmed yet. Also moves a Done / Cancelled decision back to pending. */
export async function markPending(orderId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageConversion");
  const parsed = pendingSchema.safeParse({ date: formData.get("date"), note: formData.get("note") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const doc = await loadReached(orderId);
  if (typeof doc === "string") return { message: doc };
  const bad = checkDate(doc, parsed.data.date);
  if (bad) return { errors: { date: [bad] }, values: formValues(formData) };

  const c = doc.conversion;
  const was = c.status === "converted" ? "Done" : c.status === "rejected" ? "Cancelled" : null;
  c.status = "responded";
  c.respondedAt = isoToDate(parsed.data.date);
  c.response = parsed.data.note;
  c.decidedAt = null;
  c.poNumber = "";
  c.poQty = null;
  c.reason = "";
  c.byName = user.name;
  updateConfirmation(doc, user, `Pending${was ? ` (was ${was})` : ""}: ${parsed.data.note}`, null);
  await save(doc);
  await logActivity(user, {
    kind: "conversion",
    action: "pending",
    message: `${doc.code}: bulk conversion pending${was ? ` (was ${was})` : ""}: ${parsed.data.note}`,
    order: doc._id,
    buyer: doc.buyer,
  });
  touch();
  return { ok: true, message: was ? `${doc.code} moved back to Pending` : `${doc.code} marked Pending` };
}
