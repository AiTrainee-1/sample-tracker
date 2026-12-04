import "server-only";
import type { HydratedDocument } from "mongoose";
import { connectDB } from "@/lib/db";
import { nextSequence } from "@/lib/models/counter";
import { Sample, type ISample } from "@/lib/models/sample";
import { currentStageOf, deriveSampleStatus } from "@/lib/planning";
import type { CurrentUser } from "@/lib/dal";

/* ------------------------------------------------------------------ codes */

const pad = (n: number, width: number) => String(n).padStart(width, "0");
export async function nextOrderCode() {
  return `ORD-${pad(await nextSequence("order"), 5)}`;
}
export async function nextSampleCode() {
  return `SMP-${pad(await nextSequence("sample"), 5)}`;
}
export async function nextTailorCode() {
  return `TLR-${pad(await nextSequence("tailor"), 3)}`;
}

/* ------------------------------------------------------------ sample state */

/**
 * Recomputes status, currentStage and currentDepartment from the stages and
 * feedback. Call after any change to a sample's stages, then save().
 */
export function refreshSampleState(sample: HydratedDocument<ISample>) {
  const stages = [...sample.stages].sort((a, b) => a.seq - b.seq);
  const status = deriveSampleStatus({
    status: sample.status,
    stages: stages.map((s) => ({ key: s.key, department: s.department, status: s.status })),
    feedbackOutcome: sample.feedback?.outcome ?? null,
  });
  sample.status = status;
  const live = status === "planned" || status === "in_progress" || status === "on_hold";
  const current = currentStageOf(stages);
  sample.currentStage = live ? (current?.key ?? null) : status === "submitted" ? "feedback" : null;
  sample.currentDepartment = live ? (current?.department ?? null) : null;
}

/**
 * Marks a stage as started (pending → in progress, actual start = `date`) when
 * work is first recorded against it, e.g. the first stitched pieces in the
 * daily production log. No-op when the stage is already started or closed.
 */
export async function autoStartStage(sampleId: string, stageKey: string, date: Date, actor: Pick<CurrentUser, "id" | "name">) {
  await connectDB();
  const sample = await Sample.findById(sampleId);
  if (!sample || sample.status === "cancelled") return false;
  const stage = sample.stages.find((s) => s.key === stageKey);
  if (!stage || stage.status !== "pending") return false;
  stage.status = "in_progress";
  stage.actualStart = date;
  stage.updatedBy = actor.id as unknown as typeof stage.updatedBy;
  stage.updatedByName = actor.name;
  stage.updatedAt = new Date();
  refreshSampleState(sample);
  await sample.save();
  return true;
}
