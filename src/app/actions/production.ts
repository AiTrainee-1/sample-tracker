"use server";

import { Types } from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { ATTENDANCE, ATTENDANCE_META } from "@/lib/domain";
import { formatDate, formatNumber, isoToDate, todayISO } from "@/lib/format";
import { Order } from "@/lib/models/order";
import { ProductionLog } from "@/lib/models/production-log";
import { Sample } from "@/lib/models/sample";
import { Tailor } from "@/lib/models/tailor";
import { dayWage } from "@/lib/production";
import { getSettings, logActivity, touch } from "@/lib/server/core";
import { autoStartStage } from "@/lib/server/sample-ops";
import { isoDate, isObjectId, objectId, optionalText, requiredNumber, type FormState } from "@/lib/validations";
import { effectiveSamRate } from "@/components/sample-room/calc";

/* ------------------------------------------------------------------ schemas */

const envelopeSchema = z.object({
  date: isoDate("Date"),
  entries: z.array(z.unknown()).max(500),
});

const headSchema = z.object({ tailorId: z.string(), pending: z.boolean().optional() });

const lineSchema = z.object({
  sampleId: objectId("Sample"),
  pieces: requiredNumber("Pieces", { min: 0, max: 2000, int: true }),
});

const entrySchema = z
  .object({
    tailorId: objectId("Tailor"),
    attendance: z.enum(ATTENDANCE, { error: "Choose attendance" }),
    hours: requiredNumber("Shift hours", { min: 0, max: 14 }),
    overtimeHours: requiredNumber("Overtime", { min: 0, max: 10 }),
    remarks: optionalText(300),
    lines: z.array(lineSchema).max(25, "At most 25 samples per tailor per day"),
  })
  .refine((e) => e.attendance === "absent" || e.hours > 0, { path: ["hours"], error: "Shift hours must be more than 0 for a present tailor" })
  .refine((e) => e.attendance === "absent" || e.hours + e.overtimeHours <= 16, { path: ["overtimeHours"], error: "Shift + overtime cannot exceed 16 hours" });

type Issue = z.ZodError["issues"][number];

function describeIssue(issue: Issue): string {
  const [head, index] = issue.path;
  if (head === "lines" && typeof index === "number") return `Line ${index + 1}: ${issue.message}`;
  return issue.message;
}

async function upsertLog(day: Date, tailorId: string, set: Record<string, unknown>) {
  const filter = { date: day, tailor: new Types.ObjectId(tailorId) };
  try {
    await ProductionLog.updateOne(filter, { $set: set }, { upsert: true, runValidators: true });
  } catch (error) {
    // Two saves raced on the unique {date, tailor} index: the row exists now, so update it.
    if ((error as { code?: number }).code !== 11000) throw error;
    await ProductionLog.updateOne(filter, { $set: set }, { runValidators: true });
  }
}

/* ------------------------------------------------------------------ actions */

/**
 * Saves the daily production sheet. The form posts the whole sheet as JSON
 * (`payload`); `only` (the clicked per-tailor Save button) limits the save to
 * one tailor, otherwise every entry flagged `pending` is saved.
 *
 * Each tailor-day is upserted on {date, tailor} with a wage snapshot
 * (dayWage) and per-line SAM / rate snapshots from the sample. Snapshots that
 * already exist on the day are kept, so re-saving an old day never rewrites
 * history. All entries are validated first: either all are saved or none.
 */
export async function saveProduction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageProduction");

  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { message: "The production sheet could not be read. Reload the page and try again." };
  }
  const envelope = envelopeSchema.safeParse(raw);
  if (!envelope.success) return { message: "The production sheet could not be read. Reload the page and try again." };

  const { date } = envelope.data;
  const day = isoToDate(date);
  if (!day) return { message: "Choose a valid date" };
  if (date > todayISO()) return { message: "Production cannot be logged for a future date" };

  const only = formData.get("only");
  const picked = envelope.data.entries.filter((e) => {
    const head = headSchema.safeParse(e);
    if (!head.success) return false;
    return typeof only === "string" && only ? head.data.tailorId === only : !!head.data.pending;
  });
  if (!picked.length) return { ok: true, message: "Everything on this sheet is already saved" };

  /* 1 · shape */
  const errors: Record<string, string[]> = {};
  const entries: Array<z.infer<typeof entrySchema>> = [];
  for (const item of picked) {
    const id = headSchema.parse(item).tailorId;
    const parsed = entrySchema.safeParse(item);
    if (parsed.success) entries.push(parsed.data);
    else errors[id] = [...new Set(parsed.error.issues.map(describeIssue))];
  }

  await connectDB();
  const tailorIds = entries.map((e) => e.tailorId);
  const [tailors, existingLogs, settings] = await Promise.all([
    Tailor.find({ _id: { $in: tailorIds } }).select("code name dailyWage active").lean(),
    ProductionLog.find({ date: day, tailor: { $in: tailorIds } }).lean(),
    getSettings(),
  ]);
  const tailorMap = new Map(tailors.map((t) => [String(t._id), t]));
  const existingMap = new Map(existingLogs.map((l) => [String(l.tailor), l]));

  // Merge repeated samples and drop zero-piece lines.
  const sheet = entries.map((e) => {
    const merged = new Map<string, number>();
    for (const l of e.lines) if (l.pieces > 0) merged.set(l.sampleId, (merged.get(l.sampleId) ?? 0) + l.pieces);
    return { ...e, merged };
  });

  const sampleIds = [...new Set(sheet.flatMap((e) => [...e.merged.keys()]))].filter(isObjectId);
  const samples = sampleIds.length ? await Sample.find({ _id: { $in: sampleIds } }).select("code sam stitchRate status order").lean() : [];
  const orders = samples.length ? await Order.find({ _id: { $in: samples.map((s) => s.order) } }).select("garmentType").lean() : [];
  const sampleMap = new Map(samples.map((s) => [String(s._id), s]));
  const garmentMap = new Map(orders.map((o) => [String(o._id), o.garmentType]));

  /* 2 · business rules */
  for (const e of sheet) {
    const problems: string[] = [];
    const tailor = tailorMap.get(e.tailorId);
    const existing = existingMap.get(e.tailorId);
    if (!tailor) problems.push("This tailor no longer exists");
    else if (!tailor.active && !existing) problems.push(`${tailor.name} is inactive. Reactivate the tailor to log production.`);
    if (e.attendance === "absent" && e.merged.size) problems.push("Marked absent, so no pieces can be logged. Remove the lines or change attendance.");
    const before = new Set(existing?.lines.map((l) => String(l.sample)) ?? []);
    for (const id of e.merged.keys()) {
      const s = sampleMap.get(id);
      if (!s) problems.push("A selected sample no longer exists");
      else if (s.status === "cancelled" && !before.has(id)) problems.push(`${s.code} is cancelled`);
    }
    if (problems.length) errors[e.tailorId] = [...(errors[e.tailorId] ?? []), ...problems];
  }

  const failed = Object.keys(errors).length;
  if (failed) {
    return {
      message: failed === 1 && picked.length === 1 ? "Please fix this entry. Nothing was saved." : `Please fix ${failed} highlighted ${failed === 1 ? "entry" : "entries"}. Nothing was saved.`,
      errors,
    };
  }

  /* 3 · save */
  const firstSeen = new Set<string>();
  let totalPieces = 0;
  for (const e of sheet) {
    const tailor = tailorMap.get(e.tailorId)!;
    const existing = existingMap.get(e.tailorId);
    const absent = e.attendance === "absent";
    const overtimeHours = absent ? 0 : e.overtimeHours;
    const keepWage = existing && existing.attendance === e.attendance && (existing.overtimeHours ?? 0) === overtimeHours;
    const wage = absent ? 0 : keepWage ? existing.wage : dayWage(tailor.dailyWage, ATTENDANCE_META[e.attendance].factor, overtimeHours, settings.workdayHours);

    const previous = new Map(existing?.lines.map((l) => [String(l.sample), l]) ?? []);
    const lines = [...e.merged].map(([sampleId, pieces]) => {
      const prev = previous.get(sampleId);
      if (!prev) firstSeen.add(sampleId);
      const s = sampleMap.get(sampleId)!;
      const snap = prev ? { sam: prev.sam, rate: prev.rate } : effectiveSamRate(s, garmentMap.get(String(s.order)), settings.costPerMinute);
      totalPieces += pieces;
      return { sample: new Types.ObjectId(sampleId), pieces, sam: snap.sam, rate: snap.rate };
    });

    await upsertLog(day, e.tailorId, {
      attendance: e.attendance,
      hours: absent ? 0 : e.hours,
      overtimeHours,
      wage,
      lines,
      remarks: e.remarks ?? "",
      enteredBy: new Types.ObjectId(user.id),
      enteredByName: user.name,
    });
  }

  // The first pieces logged against a sample start its stitching stage (no-op when already started).
  for (const sampleId of firstSeen) {
    const started = await autoStartStage(sampleId, "stitching", day, user);
    if (started) {
      const code = sampleMap.get(sampleId)?.code ?? "sample";
      await logActivity(user, {
        kind: "stage",
        action: "auto_start",
        message: `Stitching started on ${code}: first pieces logged in the sample room on ${formatDate(day)}`,
        sample: sampleId,
      });
    }
  }

  const names = sheet.map((e) => tailorMap.get(e.tailorId)!.name);
  await logActivity(user, {
    kind: "production",
    action: "log",
    message:
      sheet.length === 1
        ? `Logged ${names[0]}'s production for ${formatDate(day)}: ${formatNumber(totalPieces)} pcs`
        : `Logged production for ${sheet.length} tailors on ${formatDate(day)}: ${formatNumber(totalPieces)} pcs`,
    meta: { date, tailors: tailorIds, pieces: totalPieces },
  });
  touch();

  return {
    ok: true,
    message: sheet.length === 1 ? `${names[0]} saved · ${formatNumber(totalPieces)} pcs` : `${sheet.length} tailors saved · ${formatNumber(totalPieces)} pcs`,
    values: { saved: tailorIds.join(",") },
  };
}

/** Removes one tailor-day entry (e.g. logged for the wrong tailor). */
export async function removeProductionLog(date: string, tailorId: string): Promise<FormState> {
  const user = await requirePermission("manageProduction");
  const day = isoToDate(date);
  if (!day || !isObjectId(tailorId)) return { message: "Entry not found" };
  await connectDB();
  const [log, tailor] = await Promise.all([
    ProductionLog.findOneAndDelete({ date: day, tailor: new Types.ObjectId(tailorId) }),
    Tailor.findById(tailorId).select("name code").lean(),
  ]);
  if (!log) return { message: "This entry was already removed" };
  const pieces = log.lines.reduce((s, l) => s + l.pieces, 0);
  await logActivity(user, {
    kind: "production",
    action: "remove",
    message: `Removed ${tailor?.name ?? "a tailor"}'s production entry for ${formatDate(day)} (${formatNumber(pieces)} pcs)`,
    meta: { date, tailor: tailorId },
  });
  touch();
  return { ok: true, message: `Entry for ${tailor?.name ?? "tailor"} removed` };
}
