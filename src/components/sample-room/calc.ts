// Sample-room helpers shared by Server Components, Server Actions and the
// daily-entry Client Component. Pure: no server-only imports.
import { CATEGORICAL, OTHER_COLOR, STATUS } from "@/components/charts/palette";
import { ATTENDANCE_META, GARMENT_SAM, type Attendance, type GarmentTypeKey, type SkillGrade } from "@/lib/domain";
import { computeDay, dayWage, standardRate, type DayMetrics, type ProductionLine, type Verdict } from "@/lib/production";

/* ------------------------------------------------------------------ colours */

/**
 * Stable tailor colour: position in the tailor list sorted by code, in the
 * fixed categorical order. Beyond 8 tailors the colour folds into "Other".
 */
export function tailorColorMap(tailors: Array<{ id: string; code: string }>): Map<string, string> {
  const sorted = [...tailors].sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  return new Map(sorted.map((t, i) => [t.id, i < CATEGORICAL.length ? CATEGORICAL[i]! : OTHER_COLOR]));
}

/** Verdicts carry status meaning: profit = good, marginal = warning, loss = critical. */
export const VERDICT_COLOR: Record<Verdict, string> = {
  profit: STATUS.good,
  breakeven: STATUS.warning,
  loss: STATUS.critical,
  idle: STATUS.neutral,
};

/* ---------------------------------------------------------------- SAM/rate */

/**
 * The SAM and ₹ rate a sample's pieces are valued at. SAM falls back to the
 * garment-type standard when the sample has none; the rate falls back to
 * SAM × ₹/min (settings.costPerMinute) when no stitch rate was set.
 */
export function effectiveSamRate(
  sample: { sam?: number | null; stitchRate?: number | null },
  garmentType: GarmentTypeKey | null | undefined,
  costPerMinute: number,
): { sam: number; rate: number; samEstimated: boolean } {
  const samEstimated = !(sample.sam && sample.sam > 0);
  const sam = samEstimated ? (GARMENT_SAM[garmentType ?? "other"] ?? GARMENT_SAM.other) : (sample.sam as number);
  const rate = sample.stitchRate && sample.stitchRate > 0 ? sample.stitchRate : standardRate(sam, costPerMinute);
  return { sam, rate, samEstimated };
}

/* ------------------------------------------------------------- day maths */

/**
 * Metrics for one tailor-day exactly as the reports compute them
 * (loadProductionLogs): a half day makes half the shift hours available,
 * an absent day earns no wage and has no output.
 */
export function entryMetrics(input: {
  attendance: Attendance;
  hours: number;
  overtimeHours: number;
  dailyWage: number;
  workdayHours: number;
  lines: ProductionLine[];
  /** Wage snapshot to keep (an already-saved day whose attendance / OT did not change). */
  wageOverride?: number | null;
}): DayMetrics {
  const absent = input.attendance === "absent";
  const factor = ATTENDANCE_META[input.attendance].factor;
  const ot = absent ? 0 : Math.max(0, input.overtimeHours || 0);
  const wage = absent ? 0 : (input.wageOverride ?? dayWage(input.dailyWage, factor, ot, input.workdayHours));
  return computeDay({
    wage,
    hours: absent ? 0 : Math.max(0, input.hours || 0) * factor,
    overtimeHours: ot,
    lines: absent ? [] : input.lines,
  });
}

/* ------------------------------------------------------- entry view models */

export type EntrySampleOption = {
  id: string;
  code: string;
  styleNo: string;
  styleName: string;
  buyerName: string;
  buyerColor: string;
  quantity: number;
  sam: number;
  rate: number;
  samEstimated: boolean;
  /** stitching = at the stitching stage now; open = other open samples; logged = closed but already on this day's sheet. */
  group: "stitching" | "open" | "logged";
};

export type EntryLine = { sampleId: string; pieces: number; sam: number; rate: number };

export type EntryLog = {
  attendance: Attendance;
  hours: number;
  overtimeHours: number;
  wage: number;
  remarks: string;
  lines: EntryLine[];
  enteredByName: string;
};

export type EntryTailor = {
  id: string;
  code: string;
  name: string;
  grade: SkillGrade;
  skill: string;
  dailyWage: number;
  active: boolean;
  color: string;
  log: EntryLog | null;
};

/** Payload the entry screen posts (as JSON) to the saveProduction Server Action. */
export type EntryPayload = {
  date: string;
  entries: Array<{
    tailorId: string;
    pending: boolean;
    attendance: Attendance;
    hours: string;
    overtimeHours: string;
    remarks: string;
    lines: Array<{ sampleId: string; pieces: string }>;
  }>;
};
