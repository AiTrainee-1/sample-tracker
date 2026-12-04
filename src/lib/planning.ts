// Sample planning and state rules. Pure: used by Server Actions, the demo
// seeder and (for previews) Client Components.
import {
  CONVERSION_BUCKET_META,
  DEPARTMENTS,
  type ConversionBucket,
  type ConversionStatus,
  type DepartmentKey,
  type FeedbackOutcome,
  type SampleStatus,
  type StageStatus,
  type Tone,
} from "@/lib/domain";
import { addWorkingDays, dateToISO, diffDays, isoToDate, nextWorkingDay } from "@/lib/format";

export type PlanTemplate = { key: string; name: string; department: DepartmentKey; days: number };
export type PlannedStage = {
  key: string;
  name: string;
  department: DepartmentKey;
  seq: number;
  plannedStart: Date;
  plannedEnd: Date;
  status: StageStatus;
};

/**
 * Lays the chosen stages end to end on working days, starting at `start`.
 * A stage of N days starts on a working day and ends N-1 working days later;
 * the next stage starts the following working day. 0-day stages share the day.
 */
export function planStages(templates: PlanTemplate[], start: string | Date, weeklyOff: number): PlannedStage[] {
  let cursor = nextWorkingDay(typeof start === "string" ? isoToDate(start) : start, weeklyOff);
  return templates.map((t, i) => {
    const days = Math.max(0, Math.round(t.days));
    const plannedStart = cursor;
    const plannedEnd = days <= 1 ? plannedStart : addWorkingDays(plannedStart, days - 1, weeklyOff);
    cursor = days === 0 ? plannedStart : addWorkingDays(plannedEnd, 1, weeklyOff);
    return { key: t.key, name: t.name, department: t.department, seq: i + 1, plannedStart, plannedEnd, status: "pending" };
  });
}

/** Re-plans only the stages that have not started, from the given date (used by "Re-plan"). */
export function replanOpenStages<T extends { status: StageStatus; plannedStart: Date; plannedEnd: Date }>(
  stages: T[],
  from: string | Date,
  weeklyOff: number,
): T[] {
  let cursor = nextWorkingDay(typeof from === "string" ? isoToDate(from) : from, weeklyOff);
  return stages.map((s) => {
    if (s.status !== "pending") return s;
    const days = Math.max(1, diffDays(s.plannedStart, s.plannedEnd) + 1);
    const plannedStart = cursor;
    const plannedEnd = addWorkingDays(plannedStart, days - 1, weeklyOff);
    cursor = addWorkingDays(plannedEnd, 1, weeklyOff);
    return { ...s, plannedStart, plannedEnd };
  });
}

type StageState = { key: string; department: DepartmentKey; status: StageStatus };

/** Status of a sample from its stages and buyer feedback (cancelled is sticky). */
export function deriveSampleStatus(input: {
  status: SampleStatus;
  stages: StageState[];
  feedbackOutcome?: FeedbackOutcome | null;
}): SampleStatus {
  if (input.status === "cancelled") return "cancelled";
  if (input.feedbackOutcome) return input.feedbackOutcome;
  const dispatch = input.stages.find((s) => s.key === "dispatch");
  if (dispatch?.status === "completed") return "submitted";
  const current = input.stages.find((s) => s.status !== "completed" && s.status !== "skipped");
  if (current?.status === "on_hold") return "on_hold";
  if (input.stages.some((s) => s.status === "completed" || s.status === "in_progress")) return "in_progress";
  return "planned";
}

/** First stage that is neither completed nor skipped. */
export function currentStageOf<T extends StageState>(stages: T[]): T | null {
  return stages.find((s) => s.status !== "completed" && s.status !== "skipped") ?? null;
}

/** Where the sample physically is, for the locator board and cards. */
export function sampleLocation(
  status: SampleStatus,
  department: DepartmentKey | null | undefined,
  stageName?: string | null,
): { label: string; detail: string; tone: Tone; icon: string } {
  switch (status) {
    case "submitted":
      return { label: "With Buyer", detail: "Dispatched, awaiting feedback", tone: "violet", icon: "Plane" };
    case "approved":
      return { label: "Approved", detail: "Buyer approved this sample", tone: "emerald", icon: "BadgeCheck" };
    case "revision":
      return { label: "Revision", detail: "Buyer asked for changes", tone: "orange", icon: "RotateCcw" };
    case "rejected":
      return { label: "Rejected", detail: "Closed by buyer", tone: "rose", icon: "XCircle" };
    case "cancelled":
      return { label: "Cancelled", detail: "Development stopped", tone: "slate", icon: "Ban" };
    default: {
      const d = department ? DEPARTMENTS[department] : DEPARTMENTS.merchandising;
      return { label: d.label, detail: stageName ?? d.location, tone: d.tone, icon: d.icon };
    }
  }
}

/* ------------------------------------------------------------- conversion */

export type ConversionLike = {
  status: ConversionStatus;
  finalSubmittedAt?: string | null; // YYYY-MM-DD
  dueAt?: string | null;
  poDate?: string | null;
};

export type ConversionInsight = {
  bucket: ConversionBucket;
  label: string;
  tone: Tone;
  /** Days since final submission (open) or submission → PO (converted). */
  elapsedDays: number | null;
  /** Days left in the window (negative when overdue); null when not running. */
  daysLeft: number | null;
};

export function analyzeConversion(c: ConversionLike, today: string, windowDays: number): ConversionInsight {
  const meta = (bucket: ConversionBucket) => ({ bucket, label: CONVERSION_BUCKET_META[bucket].label, tone: CONVERSION_BUCKET_META[bucket].tone });
  const submitted = c.finalSubmittedAt ?? null;
  const due = c.dueAt ?? (submitted ? dateToISO(addWorkingDays(submitted, windowDays, null)) : null);

  if (c.status === "converted") {
    const elapsed = submitted && c.poDate ? diffDays(submitted, c.poDate) : null;
    const late = elapsed !== null && elapsed > windowDays;
    return { ...meta(late ? "converted_late" : "converted_on_time"), elapsedDays: elapsed, daysLeft: null };
  }
  if (c.status === "lost") return { ...meta("lost"), elapsedDays: submitted ? diffDays(submitted, today) : null, daysLeft: null };
  if (!submitted || !due) return { ...meta("not_submitted"), elapsedDays: null, daysLeft: null };
  const daysLeft = diffDays(today, due);
  return { ...meta(daysLeft < 0 ? "overdue" : "in_window"), elapsedDays: diffDays(submitted, today), daysLeft };
}
