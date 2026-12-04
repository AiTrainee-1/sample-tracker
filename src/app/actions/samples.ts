"use server";

import { z } from "zod";
import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { requirePermission, requireUser, type CurrentUser } from "@/lib/dal";
import {
  COST_CATEGORY_KEYS,
  FEEDBACK_OUTCOMES,
  GARMENT_SAM,
  SAMPLE_TYPE_KEYS,
  SAMPLE_TYPE_LABEL,
  type SampleTypeKey,
} from "@/lib/domain";
import { addDays, dateToISO, isoToDate, nextWorkingDay, todayISO } from "@/lib/format";
import { Order } from "@/lib/models/order";
import { ProductionLog } from "@/lib/models/production-log";
import { Sample, type ISampleStage } from "@/lib/models/sample";
import { planStages, replanOpenStages } from "@/lib/planning";
import { standardRate } from "@/lib/production";
import { can, canUpdateDepartment } from "@/lib/roles";
import { getSettings, getStageTemplates, logActivity, touch } from "@/lib/server/core";
import { nextSampleCode, refreshSampleState } from "@/lib/server/sample-ops";
import {
  checkbox,
  fieldErrors,
  formValues,
  isObjectId,
  isoDate,
  optionalIsoDate,
  optionalNumber,
  optionalText,
  requiredNumber,
  requiredText,
  sampleSchema,
  type FormState,
} from "@/lib/validations";

const SAMPLE_FIELDS = ["order", "type", "round", "isFinal", "quantity", "sizes", "color", "priority", "requiredBy", "plannedStart", "sam", "stitchRate", "chargesRecovered", "merchandiser", "notes"];
const pick = (formData: FormData, keys: string[]) => Object.fromEntries(keys.map((k) => [k, formData.get(k) ?? undefined]));
const oid = (id: string) => new Types.ObjectId(id);

function sampleLabel(s: { code: string; type: SampleTypeKey; round: number }) {
  return `${s.code} (${SAMPLE_TYPE_LABEL[s.type]}${s.round > 1 ? ` R${s.round}` : ""})`;
}

/** Builds the stage plan from the active templates, the chosen optional stages and per-stage day overrides. */
async function buildPlan(formData: FormData | null, start: string, keepKeys?: Set<string>) {
  const [templates, settings] = await Promise.all([getStageTemplates(), getSettings()]);
  const chosen = new Set((formData?.getAll("stages") ?? []).map(String));
  const list = templates
    .filter((t) => (keepKeys ? keepKeys.has(t.key) || !t.optional : !t.optional || chosen.has(t.key)))
    .map((t) => {
      const raw = formData?.get(`days_${t.key}`);
      const override = raw !== null && raw !== undefined && raw !== "" ? Number(raw) : NaN;
      const days = Number.isFinite(override) && override >= 0 && override <= 60 ? Math.round(override) : t.key === "feedback" ? settings.feedbackDays : t.days;
      return { key: t.key, name: t.name, department: t.department, days };
    });
  return { stages: planStages(list, start, settings.weeklyOff), settings };
}

/* ------------------------------------------------------------- create / edit */

export async function createSample(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageSamples");
  const parsed = sampleSchema.safeParse(pick(formData, SAMPLE_FIELDS));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const d = parsed.data;

  await connectDB();
  const order = await Order.findById(d.order).select("code styleNo buyer garmentType cancelled merchandiser");
  if (!order) return { errors: { order: ["Choose an order"] }, values: formValues(formData) };
  if (order.cancelled) return { message: "This order is dropped. Reopen it before planning samples.", values: formValues(formData) };

  const { stages, settings } = await buildPlan(formData, d.plannedStart);
  if (stages.length === 0) return { message: "No active workflow stages. Ask the admin to check the workflow.", values: formValues(formData) };
  const sam = d.sam ?? GARMENT_SAM[order.garmentType] ?? GARMENT_SAM.other;

  const sample = await Sample.create({
    code: await nextSampleCode(),
    order: order._id,
    buyer: order.buyer,
    type: d.type,
    round: d.round,
    isFinal: d.isFinal,
    quantity: d.quantity,
    sizes: d.sizes,
    color: d.color,
    priority: d.priority,
    requiredBy: d.requiredBy ? isoToDate(d.requiredBy) : undefined,
    plannedStart: stages[0]!.plannedStart,
    stages,
    status: "planned",
    currentStage: stages[0]!.key,
    currentDepartment: stages[0]!.department,
    sam,
    stitchRate: d.stitchRate ?? standardRate(sam, settings.costPerMinute),
    chargesRecovered: d.chargesRecovered ?? 0,
    merchandiser: d.merchandiser ?? order.merchandiser ?? (user.role === "merchandiser" ? user.id : undefined),
    notes: d.notes,
    createdBy: user.id,
  });

  await logActivity(user, {
    kind: "sample",
    action: "create",
    message: `Planned ${sampleLabel(sample)} for ${order.code} · ${order.styleNo}, dispatch due ${dateToISO(stages.find((s) => s.key === "dispatch")?.plannedEnd ?? stages.at(-1)!.plannedEnd)}`,
    sample: sample._id,
    order: order._id,
    buyer: order.buyer,
  });
  touch();
  return { ok: true, message: `${sample.code} planned with ${stages.length} stages`, redirectTo: `/samples/${sample._id}` };
}

const EDIT_FIELDS = SAMPLE_FIELDS.filter((f) => f !== "order" && f !== "plannedStart");

export async function updateSample(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageSamples");
  if (!isObjectId(id)) return { message: "Sample not found" };
  const parsed = sampleSchema.omit({ order: true, plannedStart: true }).safeParse(pick(formData, EDIT_FIELDS));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const d = parsed.data;

  await connectDB();
  const sample = await Sample.findById(id);
  if (!sample) return { message: "Sample not found" };
  sample.set({
    type: d.type,
    round: d.round,
    isFinal: d.isFinal,
    quantity: d.quantity,
    sizes: d.sizes,
    color: d.color,
    priority: d.priority,
    requiredBy: d.requiredBy ? isoToDate(d.requiredBy) : null,
    sam: d.sam ?? sample.sam,
    stitchRate: d.stitchRate ?? sample.stitchRate,
    chargesRecovered: d.chargesRecovered ?? 0,
    merchandiser: d.merchandiser ?? undefined,
    notes: d.notes,
  });
  await sample.save();
  await logActivity(user, { kind: "sample", action: "update", message: `Updated details of ${sampleLabel(sample)}`, sample: sample._id, order: sample.order, buyer: sample.buyer });
  touch();
  return { ok: true, message: "Sample saved", redirectTo: `/samples/${sample._id}` };
}

/* ------------------------------------------------------------------ stages */

export type StageOp = "start" | "complete" | "hold" | "resume" | "skip" | "reopen";

const stageFormSchema = z.object({
  date: optionalIsoDate("Date"),
  remarks: optionalText(1000),
  holdReason: optionalText(300),
});

const OP_LABEL: Record<StageOp, string> = {
  start: "started",
  complete: "completed",
  hold: "put on hold",
  resume: "resumed",
  skip: "skipped",
  reopen: "reopened",
};

function stamp(stage: ISampleStage, user: CurrentUser) {
  stage.updatedBy = oid(user.id);
  stage.updatedByName = user.name;
  stage.updatedAt = new Date();
}

export async function updateStage(sampleId: string, stageId: string, op: StageOp, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!isObjectId(sampleId) || !isObjectId(stageId)) return { message: "Stage not found" };
  const parsed = stageFormSchema.safeParse(pick(formData, ["date", "remarks", "holdReason"]));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  const sample = await Sample.findById(sampleId);
  if (!sample) return { message: "Sample not found" };
  const stage = sample.stages.find((s) => String(s._id) === stageId);
  if (!stage) return { message: "Stage not found" };

  const override = op === "skip" || op === "reopen";
  if (override ? !can(user.role, "updateAnyStage") : !canUpdateDepartment(user.role, stage.department)) {
    return { message: "You are not allowed to update this stage." };
  }
  if (sample.status === "cancelled") return { message: "This sample is cancelled." };
  if (op === "complete" && (stage.key === "dispatch" || stage.key === "feedback")) {
    return { message: stage.key === "dispatch" ? "Use the dispatch form to record courier details." : "Use the feedback form to record the buyer's decision." };
  }
  if (op === "skip" && (stage.key === "dispatch" || stage.key === "feedback" || stage.key === "stitching")) {
    return { message: "This stage cannot be skipped." };
  }

  const today = todayISO();
  const dateISO = parsed.data.date ?? today;
  if (dateISO > today) return { errors: { date: ["Date cannot be in the future"] }, values: formValues(formData) };
  const date = isoToDate(dateISO)!;

  switch (op) {
    case "start":
      if (stage.status !== "pending") return { message: "This stage has already started." };
      stage.status = "in_progress";
      stage.actualStart = date;
      break;
    case "complete":
      if (stage.status === "completed" || stage.status === "skipped") return { message: "This stage is already closed." };
      if (stage.actualStart && date < stage.actualStart) return { errors: { date: ["Completion cannot be before the start date"] }, values: formValues(formData) };
      stage.actualStart = stage.actualStart ?? date;
      stage.actualEnd = date;
      stage.status = "completed";
      stage.holdReason = undefined;
      break;
    case "hold":
      if (stage.status === "completed" || stage.status === "skipped") return { message: "A closed stage cannot be put on hold." };
      if (!parsed.data.holdReason) return { errors: { holdReason: ["Say why the stage is on hold"] }, values: formValues(formData) };
      stage.status = "on_hold";
      stage.holdReason = parsed.data.holdReason;
      break;
    case "resume":
      if (stage.status !== "on_hold") return { message: "This stage is not on hold." };
      stage.status = stage.actualStart ? "in_progress" : "pending";
      stage.holdReason = undefined;
      break;
    case "skip":
      if (stage.status === "completed") return { message: "A completed stage cannot be skipped." };
      stage.status = "skipped";
      stage.actualStart = null;
      stage.actualEnd = null;
      break;
    case "reopen":
      if (stage.status !== "completed" && stage.status !== "skipped") return { message: "Only closed stages can be reopened." };
      if (stage.key === "dispatch" || stage.key === "feedback") return { message: "Dispatch and feedback cannot be reopened here." };
      stage.status = stage.actualStart ? "in_progress" : "pending";
      stage.actualEnd = null;
      break;
  }
  if (parsed.data.remarks) stage.remarks = parsed.data.remarks;
  stamp(stage, user);
  refreshSampleState(sample);
  await sample.save();

  await logActivity(user, {
    kind: "stage",
    action: op,
    message: `${stage.name} ${OP_LABEL[op]} on ${sampleLabel(sample)}${op === "hold" ? `: ${parsed.data.holdReason}` : ""}${parsed.data.remarks ? ` · ${parsed.data.remarks}` : ""}`,
    sample: sample._id,
    order: sample.order,
    buyer: sample.buyer,
    meta: { stage: stage.key, date: dateISO },
  });
  touch();
  return { ok: true, message: `${stage.name} ${OP_LABEL[op]}` };
}

const stageDatesSchema = z.object({
  plannedStart: isoDate("Planned start"),
  plannedEnd: isoDate("Planned end"),
  actualStart: optionalIsoDate("Actual start"),
  actualEnd: optionalIsoDate("Actual end"),
});

/** Correction of a stage's dates (admin / merchandiser). */
export async function editStageDates(sampleId: string, stageId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("updateAnyStage");
  if (!isObjectId(sampleId) || !isObjectId(stageId)) return { message: "Stage not found" };
  const parsed = stageDatesSchema.safeParse(pick(formData, ["plannedStart", "plannedEnd", "actualStart", "actualEnd"]));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const d = parsed.data;
  if (d.plannedEnd < d.plannedStart) return { errors: { plannedEnd: ["Planned end is before planned start"] }, values: formValues(formData) };
  if (d.actualStart && d.actualEnd && d.actualEnd < d.actualStart) return { errors: { actualEnd: ["Actual end is before actual start"] }, values: formValues(formData) };
  const today = todayISO();
  if ((d.actualStart && d.actualStart > today) || (d.actualEnd && d.actualEnd > today)) return { message: "Actual dates cannot be in the future", values: formValues(formData) };

  await connectDB();
  const sample = await Sample.findById(sampleId);
  const stage = sample?.stages.find((s) => String(s._id) === stageId);
  if (!sample || !stage) return { message: "Stage not found" };
  stage.plannedStart = isoToDate(d.plannedStart)!;
  stage.plannedEnd = isoToDate(d.plannedEnd)!;
  if (stage.status !== "skipped") {
    stage.actualStart = d.actualStart ? isoToDate(d.actualStart) : null;
    if (stage.status === "completed") stage.actualEnd = d.actualEnd ? isoToDate(d.actualEnd) : stage.actualEnd;
  }
  stamp(stage, user);
  refreshSampleState(sample);
  await sample.save();
  await logActivity(user, { kind: "stage", action: "edit-dates", message: `Corrected dates of ${stage.name} on ${sampleLabel(sample)}`, sample: sample._id, order: sample.order, buyer: sample.buyer });
  touch();
  return { ok: true, message: "Stage dates updated" };
}

const replanSchema = z.object({ from: isoDate("Start date") });

/** Re-plans every stage that has not started, from the given date (keeps durations). */
export async function replanSample(sampleId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageSamples");
  if (!isObjectId(sampleId)) return { message: "Sample not found" };
  const parsed = replanSchema.safeParse({ from: formData.get("from") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  const [sample, settings] = await Promise.all([Sample.findById(sampleId), getSettings()]);
  if (!sample) return { message: "Sample not found" };
  const ordered = [...sample.stages].sort((a, b) => a.seq - b.seq);
  const replanned = replanOpenStages(
    ordered.map((s) => ({ id: String(s._id), status: s.status, plannedStart: s.plannedStart, plannedEnd: s.plannedEnd })),
    parsed.data.from,
    settings.weeklyOff,
  );
  for (const r of replanned) {
    const st = sample.stages.find((s) => String(s._id) === r.id)!;
    st.plannedStart = r.plannedStart;
    st.plannedEnd = r.plannedEnd;
  }
  refreshSampleState(sample);
  await sample.save();
  await logActivity(user, { kind: "sample", action: "replan", message: `Re-planned open stages of ${sampleLabel(sample)} from ${parsed.data.from}`, sample: sample._id, order: sample.order, buyer: sample.buyer });
  touch();
  return { ok: true, message: "Open stages re-planned" };
}

/* ------------------------------------------------------- dispatch & feedback */

const dispatchSchema = z.object({
  date: isoDate("Dispatch date"),
  courier: requiredText("Courier", 60),
  awb: optionalText(60),
  pieces: optionalNumber("Pieces", { min: 1, max: 100000, int: true }),
  remarks: optionalText(500),
});

export async function dispatchSample(sampleId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!canUpdateDepartment(user.role, "dispatch")) return { message: "You are not allowed to dispatch samples." };
  if (!isObjectId(sampleId)) return { message: "Sample not found" };
  const parsed = dispatchSchema.safeParse(pick(formData, ["date", "courier", "awb", "pieces", "remarks"]));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const d = parsed.data;
  if (d.date > todayISO()) return { errors: { date: ["Dispatch date cannot be in the future"] }, values: formValues(formData) };

  await connectDB();
  const sample = await Sample.findById(sampleId);
  if (!sample) return { message: "Sample not found" };
  if (sample.status === "cancelled") return { message: "This sample is cancelled." };
  const ordered = [...sample.stages].sort((a, b) => a.seq - b.seq);
  const dIdx = ordered.findIndex((s) => s.key === "dispatch");
  const dispatch = ordered[dIdx];
  if (!dispatch) return { message: "This sample has no dispatch stage." };
  if (dispatch.status === "completed") return { message: "Already dispatched." };
  const open = ordered.slice(0, dIdx).filter((s) => s.status !== "completed" && s.status !== "skipped");
  if (open.length) return { message: `Complete or skip first: ${open.map((s) => s.name).join(", ")}`, values: formValues(formData) };

  const date = isoToDate(d.date)!;
  dispatch.actualStart = dispatch.actualStart ?? date;
  dispatch.actualEnd = date;
  dispatch.status = "completed";
  if (d.remarks) dispatch.remarks = d.remarks;
  stamp(dispatch, user);

  // Buyer feedback wait starts now: re-baseline it from the real dispatch date.
  const settings = await getSettings();
  const feedback = ordered.find((s) => s.key === "feedback");
  if (feedback && feedback.status === "pending") {
    feedback.status = "in_progress";
    feedback.actualStart = date;
    feedback.plannedStart = date;
    feedback.plannedEnd = addDays(date, settings.feedbackDays);
  }
  sample.dispatch = { date, courier: d.courier, awb: d.awb, pieces: d.pieces ?? sample.quantity };
  refreshSampleState(sample);
  await sample.save();

  let clock = "";
  if (sample.isFinal) {
    const order = await Order.findById(sample.order);
    if (order && order.conversion.status === "open") {
      order.conversion.finalSubmittedAt = date;
      order.conversion.finalSample = sample._id;
      order.conversion.dueAt = addDays(date, settings.conversionWindowDays);
      await order.save();
      clock = ` · ${settings.conversionWindowDays}-day bulk conversion clock started`;
    }
  }

  await logActivity(user, {
    kind: "dispatch",
    action: "dispatch",
    message: `Dispatched ${sampleLabel(sample)} by ${d.courier}${d.awb ? ` (AWB ${d.awb})` : ""}${clock}`,
    sample: sample._id,
    order: sample.order,
    buyer: sample.buyer,
  });
  touch();
  return { ok: true, message: `Dispatched${clock}` };
}

const feedbackSchema = z.object({
  outcome: z.enum(FEEDBACK_OUTCOMES, { error: "Choose the buyer's decision" }),
  date: isoDate("Feedback date"),
  comments: optionalText(2000),
  createNext: checkbox,
  nextType: z.preprocess((v) => (v === "" ? undefined : v), z.enum(SAMPLE_TYPE_KEYS).optional()),
});

export async function recordFeedback(sampleId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("recordFeedback");
  if (!isObjectId(sampleId)) return { message: "Sample not found" };
  const parsed = feedbackSchema.safeParse(pick(formData, ["outcome", "date", "comments", "createNext", "nextType"]));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const d = parsed.data;
  if (d.date > todayISO()) return { errors: { date: ["Date cannot be in the future"] }, values: formValues(formData) };

  await connectDB();
  const sample = await Sample.findById(sampleId);
  if (!sample) return { message: "Sample not found" };
  if (sample.status !== "submitted") return { message: "Feedback can be recorded once the sample is dispatched." };
  const date = isoToDate(d.date)!;
  if (sample.dispatch?.date && date < sample.dispatch.date) return { errors: { date: ["Feedback cannot be before the dispatch date"] }, values: formValues(formData) };

  const feedback = sample.stages.find((s) => s.key === "feedback");
  if (feedback) {
    feedback.actualStart = feedback.actualStart ?? sample.dispatch?.date ?? date;
    feedback.actualEnd = date;
    feedback.status = "completed";
    if (d.comments) feedback.remarks = d.comments;
    stamp(feedback, user);
  }
  sample.feedback = { outcome: d.outcome, date, comments: d.comments, byName: user.name };
  refreshSampleState(sample);
  await sample.save();

  const verdict = d.outcome === "approved" ? "approved" : d.outcome === "revision" ? "sent back for revision" : "rejected";
  await logActivity(user, {
    kind: "feedback",
    action: d.outcome,
    message: `Buyer ${verdict} ${sampleLabel(sample)}${d.comments ? `: ${d.comments.slice(0, 160)}` : ""}`,
    sample: sample._id,
    order: sample.order,
    buyer: sample.buyer,
  });

  // Plan the next round / next sample straight away if asked.
  if (d.createNext && d.outcome !== "rejected") {
    const type = d.nextType ?? sample.type;
    const keep = new Set(sample.stages.filter((s) => s.status !== "skipped").map((s) => s.key));
    const settings = await getSettings();
    const start = dateToISO(nextWorkingDay(isoToDate(todayISO()), settings.weeklyOff));
    const { stages } = await buildPlan(null, start, keep);
    const sameType = type === sample.type;
    const round = sameType ? sample.round + 1 : (await Sample.countDocuments({ order: sample.order, type })) + 1;
    const next = await Sample.create({
      code: await nextSampleCode(),
      order: sample.order,
      buyer: sample.buyer,
      type,
      round,
      isFinal: sameType ? sample.isFinal : ["pp", "salesman", "photo"].includes(type),
      quantity: sample.quantity,
      sizes: sample.sizes,
      color: sample.color,
      priority: sample.priority,
      plannedStart: stages[0]!.plannedStart,
      stages,
      status: "planned",
      currentStage: stages[0]!.key,
      currentDepartment: stages[0]!.department,
      sam: sample.sam,
      stitchRate: sample.stitchRate,
      merchandiser: sample.merchandiser,
      notes: d.outcome === "revision" && d.comments ? `Buyer comments on ${sample.code}: ${d.comments}` : undefined,
      createdBy: user.id,
    });
    await logActivity(user, {
      kind: "sample",
      action: "create",
      message: `Planned ${sampleLabel(next)} after buyer feedback on ${sample.code}`,
      sample: next._id,
      order: sample.order,
      buyer: sample.buyer,
    });
    touch();
    return { ok: true, message: `Feedback saved · ${next.code} planned`, redirectTo: `/samples/${next._id}` };
  }

  touch();
  return { ok: true, message: "Buyer feedback saved" };
}

/* ------------------------------------------------------------------- costs */

const costSchema = z.object({
  category: z.enum(COST_CATEGORY_KEYS, { error: "Choose a category" }),
  amount: requiredNumber("Amount", { min: 0.01, max: 10_000_000 }),
  date: isoDate("Date"),
  note: optionalText(200),
});

export async function addCost(sampleId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("editCosts");
  if (!isObjectId(sampleId)) return { message: "Sample not found" };
  const parsed = costSchema.safeParse(pick(formData, ["category", "amount", "date", "note"]));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  const sample = await Sample.findById(sampleId);
  if (!sample) return { message: "Sample not found" };
  sample.costs.push({ ...parsed.data, date: isoToDate(parsed.data.date)!, by: oid(user.id), byName: user.name });
  await sample.save();
  await logActivity(user, {
    kind: "cost",
    action: "add",
    message: `Added ₹${parsed.data.amount.toLocaleString("en-IN")} ${parsed.data.category} cost to ${sample.code}`,
    sample: sample._id,
    order: sample.order,
    buyer: sample.buyer,
  });
  touch();
  return { ok: true, message: "Cost added" };
}

export async function removeCost(sampleId: string, costId: string) {
  const user = await requirePermission("editCosts");
  if (!isObjectId(sampleId) || !isObjectId(costId)) return;
  await connectDB();
  const sample = await Sample.findById(sampleId);
  if (!sample) return;
  const cost = sample.costs.find((c) => String(c._id) === costId);
  if (!cost) return;
  sample.costs = sample.costs.filter((c) => String(c._id) !== costId);
  await sample.save();
  await logActivity(user, { kind: "cost", action: "remove", message: `Removed ₹${cost.amount.toLocaleString("en-IN")} ${cost.category} cost from ${sample.code}`, sample: sample._id, order: sample.order, buyer: sample.buyer });
  touch();
}

/* ------------------------------------------------------- cancel / delete */

export async function setSampleCancelled(sampleId: string, cancelled: boolean) {
  const user = await requirePermission("manageSamples");
  if (!isObjectId(sampleId)) return;
  await connectDB();
  const sample = await Sample.findById(sampleId);
  if (!sample) return;
  sample.status = cancelled ? "cancelled" : "planned";
  refreshSampleState(sample);
  await sample.save();
  await logActivity(user, { kind: "sample", action: cancelled ? "cancel" : "restore", message: `${cancelled ? "Cancelled" : "Restored"} ${sampleLabel(sample)}`, sample: sample._id, order: sample.order, buyer: sample.buyer });
  touch();
}

export async function deleteSample(sampleId: string): Promise<FormState> {
  const user = await requirePermission("manageSamples");
  if (!isObjectId(sampleId)) return { message: "Sample not found" };
  await connectDB();
  if (await ProductionLog.exists({ "lines.sample": oid(sampleId) })) return { message: "Stitching output is logged against this sample. Cancel it instead." };
  const sample = await Sample.findByIdAndDelete(sampleId);
  if (!sample) return { message: "Sample not found" };
  await Order.updateOne({ _id: sample.order, "conversion.finalSample": sample._id }, { $unset: { "conversion.finalSample": 1 } });
  await logActivity(user, { kind: "sample", action: "delete", message: `Deleted ${sampleLabel(sample)}`, order: sample.order, buyer: sample.buyer });
  touch();
  return { ok: true, message: "Sample deleted", redirectTo: `/orders/${sample.order}` };
}

/** One-click stage change (today's date, no remarks), for buttons outside a form. */
export async function quickStage(sampleId: string, stageId: string, op: StageOp): Promise<FormState> {
  return updateStage(sampleId, stageId, op, {}, new FormData());
}
