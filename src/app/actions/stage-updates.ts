"use server";

// Merchandiser stage updates on a sample order: Done (and forward to the next
// stage), Delay (only once a stage is overdue), Remarks, Reopen and the
// Costing Sheet documents. Every change re-plans the order (refreshOrder).
import { Types } from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { requirePermission, type CurrentUser } from "@/lib/dal";
import { CONFIRMATION_STAGE, COSTING_STAGE } from "@/lib/domain";
import { addDaysISO, dateToISO, diffDays, formatDate, isoToDate } from "@/lib/format";
import { SampleOrder, type IOrderStage } from "@/lib/models/sample-order";
import { canMarkDone, canRecordDelay, isLeaf } from "@/lib/stages";
import { logActivity, touch } from "@/lib/server/core";
import { getToday } from "@/lib/server/data";
import { claimFiles, deleteFiles, storedToRef } from "@/lib/server/files";
import { refreshOrder, type OrderDoc } from "@/lib/server/orders";
import { fieldErrors, formValues, isObjectId, isoDate, optionalIsoDate, optionalText, requiredNumber, requiredText, type FormState } from "@/lib/validations";

/* ------------------------------------------------------------------ helpers */

type Loaded = { doc: OrderDoc; stage: IOrderStage & { _id?: unknown } };

async function load(orderId: string, stageKey: string): Promise<Loaded | { error: string }> {
  if (!isObjectId(orderId)) return { error: "Sample order not found" };
  await connectDB();
  const doc = await SampleOrder.findById(orderId);
  if (!doc) return { error: "Sample order not found" };
  const stage = doc.stages.find((s) => s.key === stageKey);
  if (!stage) return { error: "Stage not found on this sample order" };
  return { doc, stage };
}

const isClosed = (doc: OrderDoc) => doc.cancelled || doc.conversion.status === "converted" || doc.conversion.status === "rejected";

function healthInput(stage: IOrderStage) {
  return {
    status: stage.status,
    plannedStart: dateToISO(stage.plannedStart),
    plannedEnd: dateToISO(stage.plannedEnd),
    delayDays: (stage.delays ?? []).reduce((n, d) => n + d.days, 0),
  };
}

function stamp(stage: IOrderStage, user: CurrentUser, now: Date) {
  stage.updatedAt = now;
  stage.updatedByName = user.name;
}

async function save(doc: OrderDoc, now: Date) {
  doc.lastActivityAt = now;
  refreshOrder(doc);
  doc.markModified("stages");
  doc.markModified("conversion");
  await doc.save();
}

function parseIds(raw: FormDataEntryValue | null): string[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

async function attachCosting(stage: IOrderStage, ids: string[], user: CurrentUser) {
  const have = new Set((stage.files ?? []).map((f) => String(f.fileId)));
  const fresh = ids.filter((id) => !have.has(id));
  if (!fresh.length) return 0;
  const files = await claimFiles(fresh, user.id, ["costing"]);
  for (const f of files) stage.files.push(storedToRef(f));
  return files.length;
}

/* --------------------------------------------------------------------- done */

const doneSchema = z.object({
  startedOn: optionalIsoDate("Start date"),
  completedOn: isoDate("Completion date"),
  remark: optionalText(2000),
  mode: z.enum(["done", "forward"]).catch("done"),
  forwardTo: optionalText(80),
});

/** Marks a stage done; with mode=forward the chosen next stage starts the same day. */
export async function markStageDone(orderId: string, stageKey: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("updateStages");
  const parsed = doneSchema.safeParse({
    startedOn: formData.get("startedOn"),
    completedOn: formData.get("completedOn"),
    remark: formData.get("remark"),
    mode: formData.get("mode"),
    forwardTo: formData.get("forwardTo"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const input = parsed.data;

  const loaded = await load(orderId, stageKey);
  if ("error" in loaded) return { message: loaded.error };
  const { doc, stage } = loaded;
  if (isClosed(doc)) return { message: "This sample order is closed, so its stages cannot change." };
  if (stage.key === CONFIRMATION_STAGE) return { message: "Mark Order Confirmation as Done, Cancel or Pending instead." };
  if (!isLeaf(doc.stages, stage)) return { message: `${stage.name} finishes on its own when its sub-stages are done.` };
  if (stage.status === "done") return { message: `${stage.name} is already done.` };

  const today = getToday();
  if (!canMarkDone(healthInput(stage), today)) return { message: "This stage is overdue: record the delay first." };

  const orderDate = dateToISO(doc.orderDate);
  const completed = input.completedOn;
  const started = stage.actualStart ? dateToISO(stage.actualStart) : (input.startedOn ?? completed);
  const errors: Record<string, string[]> = {};
  if (completed > today) errors.completedOn = ["The completion date cannot be in the future"];
  if (!stage.actualStart && started > today) errors.startedOn = ["The start date cannot be in the future"];
  if (started < orderDate) errors[stage.actualStart ? "completedOn" : "startedOn"] = [`Must be on or after the order date (${formatDate(orderDate)})`];
  if (completed < started) errors.completedOn = [`Must be on or after the start date (${formatDate(started)})`];
  if (Object.keys(errors).length) return { errors, values: formValues(formData) };

  const now = new Date();
  if (!stage.actualStart) stage.actualStart = isoToDate(started);
  stage.actualEnd = isoToDate(completed);
  stage.status = "done";
  if (input.remark) stage.remarks.push({ text: input.remark, at: now, by: new Types.ObjectId(user.id), byName: user.name });
  stamp(stage, user, now);

  let attached = 0;
  if (stage.role === "costing" || stage.key === COSTING_STAGE) attached = await attachCosting(stage, parseIds(formData.get("costingFiles")), user);

  let forwarded: IOrderStage | null = null;
  if (input.mode === "forward" && input.forwardTo) {
    const target = doc.stages.find((s) => s.key === input.forwardTo);
    if (!target || target.key === stage.key || target.status === "done" || !isLeaf(doc.stages, target)) {
      return { message: "Choose an open stage to forward to.", values: formValues(formData) };
    }
    if (target.status === "pending") {
      target.status = "in_progress";
      target.actualStart = isoToDate(completed);
    }
    stamp(target, user, now);
    forwarded = target;
  }

  await save(doc, now);
  const msg = `${stage.name} done${forwarded ? ` · forwarded to ${forwarded.name}` : ""}`;
  await logActivity(user, {
    kind: "stage",
    action: forwarded ? "forward" : "complete",
    message: `${doc.code}: ${msg}${attached ? ` (${attached} costing file${attached === 1 ? "" : "s"})` : ""}`,
    order: doc._id,
    stageKey: stage.key,
    buyer: doc.buyer,
  });
  touch();
  return { ok: true, message: msg };
}

/* -------------------------------------------------------------------- delay */

const delaySchema = z.object({
  days: requiredNumber("Additional days", { min: 1, max: 90, int: true }),
  reason: requiredText("Reason for the delay", 1000, 3),
});

/** Records why an overdue stage is late and how many more days it needs; later stages move with it. */
export async function recordDelay(orderId: string, stageKey: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("updateStages");
  const parsed = delaySchema.safeParse({ days: formData.get("days"), reason: formData.get("reason") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  const loaded = await load(orderId, stageKey);
  if ("error" in loaded) return { message: loaded.error };
  const { doc, stage } = loaded;
  if (isClosed(doc)) return { message: "This sample order is closed, so its stages cannot change." };
  if (!isLeaf(doc.stages, stage)) return { message: `Record the delay on the ${stage.name} sub-stage that is late.` };

  const today = getToday();
  const h = healthInput(stage);
  if (!canRecordDelay(h, today)) return { message: "A delay can only be recorded once the stage is overdue." };
  const overdueBy = diffDays(h.plannedEnd, today);
  if (parsed.data.days < overdueBy) {
    return {
      errors: { days: [`The stage is already ${overdueBy} day${overdueBy === 1 ? "" : "s"} late: ask for at least ${overdueBy} so the new deadline is today or later`] },
      values: formValues(formData),
    };
  }

  const now = new Date();
  stage.delays.push({ days: parsed.data.days, reason: parsed.data.reason, at: now, by: new Types.ObjectId(user.id), byName: user.name });
  stamp(stage, user, now);
  await save(doc, now);

  const newEnd = addDaysISO(h.plannedEnd, parsed.data.days);
  await logActivity(user, {
    kind: "stage",
    action: "delay",
    message: `${doc.code}: ${stage.name} delayed +${parsed.data.days}d (new deadline ${formatDate(newEnd)}): ${parsed.data.reason}`,
    order: doc._id,
    stageKey: stage.key,
    buyer: doc.buyer,
    meta: { days: parsed.data.days },
  });
  touch();
  return { ok: true, message: `Delay recorded: ${stage.name} now due ${formatDate(newEnd)}` };
}

/* ------------------------------------------------------------------ remarks */

const remarkSchema = z.object({ text: requiredText("Remark", 2000, 2) });

export async function addRemark(orderId: string, stageKey: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("updateStages");
  const parsed = remarkSchema.safeParse({ text: formData.get("text") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  const loaded = await load(orderId, stageKey);
  if ("error" in loaded) return { message: loaded.error };
  const { doc, stage } = loaded;

  const now = new Date();
  stage.remarks.push({ text: parsed.data.text, at: now, by: new Types.ObjectId(user.id), byName: user.name });
  stamp(stage, user, now);
  await save(doc, now);
  await logActivity(user, {
    kind: "stage",
    action: "remark",
    message: `${doc.code} · ${stage.name}: ${parsed.data.text}`,
    order: doc._id,
    stageKey: stage.key,
    buyer: doc.buyer,
  });
  touch();
  return { ok: true, message: "Remark added" };
}

/* ------------------------------------------------------------------- reopen */

/** Corrects a stage marked done by mistake: back to in progress. */
export async function reopenStage(orderId: string, stageKey: string): Promise<FormState> {
  const user = await requirePermission("updateStages");
  const loaded = await load(orderId, stageKey);
  if ("error" in loaded) return { message: loaded.error };
  const { doc, stage } = loaded;
  if (isClosed(doc)) return { message: "This sample order is closed. Set Order Confirmation back to Pending first." };
  if (stage.key === CONFIRMATION_STAGE) return { message: "Mark Order Confirmation as Done, Cancel or Pending instead." };
  if (!isLeaf(doc.stages, stage)) return { message: `Reopen the ${stage.name} sub-stage instead.` };
  if (stage.status !== "done") return { message: `${stage.name} is not done.` };

  // If the order already reached Order Confirmation because of this stage, step it back.
  const c = doc.conversion;
  if (c.status === "responded") return { message: "Order Confirmation already has a Pending update. Add a remark instead." };
  if (c.status === "awaiting") {
    const oc = doc.stages.find((s) => s.key === CONFIRMATION_STAGE);
    const isCosting = stage.role === "costing" || stage.key === COSTING_STAGE;
    const feedsOc = isCosting || !oc || !oc.after.length || oc.after.includes(stage.key) || oc.after.includes(stage.parent ?? "");
    if (feedsOc) {
      c.status = "not_reached";
      c.reachedAt = null;
      if (oc && oc.status === "in_progress") {
        oc.status = "pending";
        oc.actualStart = null;
      }
    }
  }

  const now = new Date();
  stage.status = "in_progress";
  stage.actualEnd = null;
  stamp(stage, user, now);
  await save(doc, now);
  await logActivity(user, { kind: "stage", action: "reopen", message: `${doc.code}: reopened ${stage.name}`, order: doc._id, stageKey: stage.key, buyer: doc.buyer });
  touch();
  return { ok: true, message: `${stage.name} reopened` };
}

/* -------------------------------------------------------------- costing files */

export async function attachStageFiles(orderId: string, stageKey: string, fileIds: string[]): Promise<FormState> {
  const user = await requirePermission("updateStages");
  const loaded = await load(orderId, stageKey);
  if ("error" in loaded) return { message: loaded.error };
  const { doc, stage } = loaded;
  if (stage.role !== "costing" && stage.key !== COSTING_STAGE) return { message: "Files can be attached to the Costing Sheet stage." };
  const ids = Array.isArray(fileIds) ? fileIds.filter((x) => typeof x === "string").slice(0, 20) : [];
  if (!ids.length) return { message: "Choose at least one file." };

  const now = new Date();
  const attached = await attachCosting(stage, ids, user);
  if (!attached) return { message: "No new files to attach." };
  stamp(stage, user, now);
  await save(doc, now);
  await logActivity(user, {
    kind: "stage",
    action: "files",
    message: `${doc.code}: attached ${attached} costing file${attached === 1 ? "" : "s"}`,
    order: doc._id,
    stageKey: stage.key,
    buyer: doc.buyer,
  });
  touch();
  return { ok: true, message: `${attached} file${attached === 1 ? "" : "s"} attached` };
}

export async function removeStageFile(orderId: string, stageKey: string, fileId: string): Promise<FormState> {
  const user = await requirePermission("updateStages");
  const loaded = await load(orderId, stageKey);
  if ("error" in loaded) return { message: loaded.error };
  const { doc, stage } = loaded;
  const file = (stage.files ?? []).find((f) => String(f.fileId) === fileId);
  if (!file) return { message: "File not found" };

  const now = new Date();
  stage.files = stage.files.filter((f) => String(f.fileId) !== fileId);
  stamp(stage, user, now);
  await save(doc, now);
  await deleteFiles([fileId]);
  await logActivity(user, {
    kind: "stage",
    action: "files",
    message: `${doc.code}: removed ${file.name} from ${stage.name}`,
    order: doc._id,
    stageKey: stage.key,
    buyer: doc.buyer,
  });
  touch();
  return { ok: true, message: `${file.name} removed` };
}
