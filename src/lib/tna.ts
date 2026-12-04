// Time & Action engine for sample stages. Pure and deterministic: the caller
// passes `today` ("YYYY-MM-DD", factory-local), so the same maths runs on the
// server and in Client Components.
import { addWorkingDays, dateToISO, diffDays, nextWorkingDay } from "@/lib/format";
import type { DepartmentKey, StageStatus, Tone } from "@/lib/domain";

export type StageLike = {
  key: string;
  name: string;
  department: DepartmentKey;
  plannedStart: string; // YYYY-MM-DD
  plannedEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  status: StageStatus;
};

export type StageHealth =
  | "upcoming"
  | "ready"
  | "in_progress"
  | "due_today"
  | "overdue"
  | "on_hold"
  | "done_early"
  | "done_on_time"
  | "done_late"
  | "skipped";

export const STAGE_HEALTH_META: Record<StageHealth, { label: string; tone: Tone; done: boolean }> = {
  upcoming: { label: "Upcoming", tone: "slate", done: false },
  ready: { label: "Ready to start", tone: "sky", done: false },
  in_progress: { label: "In progress", tone: "blue", done: false },
  due_today: { label: "Due today", tone: "amber", done: false },
  overdue: { label: "Overdue", tone: "rose", done: false },
  on_hold: { label: "On hold", tone: "orange", done: false },
  done_early: { label: "Done early", tone: "teal", done: true },
  done_on_time: { label: "Done on time", tone: "emerald", done: true },
  done_late: { label: "Done late", tone: "rose", done: true },
  skipped: { label: "Skipped", tone: "slate", done: true },
};

export type StageInsight = {
  health: StageHealth;
  /** Positive = days late (completed late, or overdue now). Negative = early. */
  delayDays: number;
  /** Days until planned end for open stages (negative when overdue). */
  dueInDays: number;
  plannedDays: number;
  actualDays: number | null;
  /** Completed stages: actual duration − planned duration (the department's own slip). */
  overrunDays: number;
};

export function analyzeStage(stage: StageLike, today: string): StageInsight {
  const plannedDays = Math.max(1, diffDays(stage.plannedStart, stage.plannedEnd) + 1);
  const dueInDays = diffDays(today, stage.plannedEnd);

  if (stage.status === "skipped") return { health: "skipped", delayDays: 0, dueInDays, plannedDays, actualDays: null, overrunDays: 0 };

  if (stage.status === "completed") {
    const end = stage.actualEnd ?? stage.plannedEnd;
    const start = stage.actualStart ?? end;
    const delayDays = diffDays(stage.plannedEnd, end);
    const actualDays = Math.max(1, diffDays(start, end) + 1);
    const health: StageHealth = delayDays > 0 ? "done_late" : delayDays < 0 ? "done_early" : "done_on_time";
    return { health, delayDays, dueInDays: 0, plannedDays, actualDays, overrunDays: actualDays - plannedDays };
  }

  const overdue = Math.max(0, -dueInDays);
  const open = { dueInDays, plannedDays, actualDays: null, overrunDays: 0 };
  if (stage.status === "on_hold") return { health: "on_hold", delayDays: overdue, ...open };
  if (overdue > 0) return { health: "overdue", delayDays: overdue, ...open };
  if (dueInDays === 0) return { health: "due_today", delayDays: 0, ...open };
  if (stage.status === "in_progress") return { health: "in_progress", delayDays: 0, ...open };
  const startsIn = diffDays(today, stage.plannedStart);
  return { health: startsIn <= 0 ? "ready" : "upcoming", delayDays: 0, ...open };
}

export function isStageClosed(status: StageStatus): boolean {
  return status === "completed" || status === "skipped";
}

type Projected = { projectedStart: string; projectedEnd: string };

export type SampleInsight<S extends StageLike> = {
  stages: Array<S & StageInsight & Projected>;
  current: (S & StageInsight & Projected) | null;
  currentIndex: number;
  progress: number; // 0..1
  completedCount: number;
  totalCount: number;
  /** Days the current open stage is overdue (0 when on plan). */
  delayDays: number;
  /** Largest lateness among completed stages. */
  worstSlipDays: number;
  onTimeCompleted: number;
  lateCompleted: number;
  plannedDispatch: string | null;
  actualDispatch: string | null;
  /** Expected dispatch if the remaining stages take their planned time from today. */
  projectedDispatch: string | null;
  /** projectedDispatch − plannedDispatch (positive = the sample will reach the buyer late). */
  projectedSlipDays: number;
};

/**
 * Rolls the plan forward from what has actually happened: each open stage starts
 * no earlier than its plan, the day after the previous stage ends, or today, and
 * keeps its planned duration. Completed stages keep their actual dates.
 */
function project<S extends StageLike>(stages: Array<S & StageInsight>, today: string, weeklyOff: number | null): Array<S & StageInsight & Projected> {
  let cursor: string | null = null; // last end date
  return stages.map((s) => {
    if (s.status === "completed") {
      const end = s.actualEnd ?? s.plannedEnd;
      cursor = end;
      return { ...s, projectedStart: s.actualStart ?? end, projectedEnd: end };
    }
    if (s.status === "skipped") return { ...s, projectedStart: cursor ?? s.plannedStart, projectedEnd: cursor ?? s.plannedStart };

    let start = s.status === "in_progress" || s.status === "on_hold" ? (s.actualStart ?? s.plannedStart) : s.plannedStart;
    if (s.status === "pending") {
      const afterPrev: string | null = cursor ? dateToISO(addWorkingDays(cursor, 1, weeklyOff)) : null;
      if (afterPrev && afterPrev > start) start = afterPrev;
      if (today > start) start = dateToISO(nextWorkingDay(today, weeklyOff));
    }
    let end = dateToISO(addWorkingDays(start, Math.max(0, s.plannedDays - 1), weeklyOff));
    if (end < today) end = today; // an open stage cannot finish in the past
    cursor = end;
    return { ...s, projectedStart: start, projectedEnd: end };
  });
}

export function analyzeStages<S extends StageLike>(stages: S[], today: string, weeklyOff: number | null = 0): SampleInsight<S> {
  const enriched = project(
    stages.map((s) => ({ ...s, ...analyzeStage(s, today) })),
    today,
    weeklyOff,
  );
  const currentIndex = enriched.findIndex((s) => !isStageClosed(s.status));
  const current = currentIndex >= 0 ? enriched[currentIndex]! : null;
  const closed = enriched.filter((s) => isStageClosed(s.status));
  const completed = enriched.filter((s) => s.status === "completed");
  const dispatch = enriched.find((s) => s.key === "dispatch");
  return {
    stages: enriched,
    current,
    currentIndex,
    progress: enriched.length ? closed.length / enriched.length : 0,
    completedCount: closed.length,
    totalCount: enriched.length,
    delayDays: current ? Math.max(0, current.delayDays) : 0,
    worstSlipDays: completed.reduce((m, s) => Math.max(m, s.delayDays), 0),
    onTimeCompleted: completed.filter((s) => s.delayDays <= 0).length,
    lateCompleted: completed.filter((s) => s.delayDays > 0).length,
    plannedDispatch: dispatch?.plannedEnd ?? null,
    actualDispatch: dispatch?.status === "completed" ? (dispatch.actualEnd ?? dispatch.plannedEnd) : null,
    projectedDispatch: dispatch?.projectedEnd ?? null,
    projectedSlipDays: dispatch ? diffDays(dispatch.plannedEnd, dispatch.projectedEnd) : 0,
  };
}
