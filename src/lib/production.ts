// Sample-room productivity and cost maths. Pure: shared by dashboards,
// reports and the daily entry screen.
//
//   available minutes = (hours present + overtime) × 60
//   earned minutes    = Σ pieces × SAM            (standard minutes earned)
//   efficiency        = earned ÷ available
//   output value      = Σ pieces × stitch rate    (rate = SAM × ₹/min unless overridden)
//   day wage          = daily wage × attendance factor + overtime hours × hourly rate
//   cost per piece    = day wage ÷ pieces
//   gain / loss       = output value − day wage   (does the output justify the wage?)
import type { Tone } from "@/lib/domain";

export type ProductionLine = { pieces: number; sam: number; rate: number };

export type DayMetrics = {
  pieces: number;
  earnedMinutes: number;
  availableMinutes: number;
  efficiency: number; // 0..n
  outputValue: number;
  wage: number;
  costPerPiece: number;
  gain: number; // outputValue - wage
  /** outputValue ÷ wage: ≥ 1 means the output pays for the wage. */
  coverage: number;
  verdict: Verdict;
};

export type Verdict = "profit" | "breakeven" | "loss" | "idle";

/** Coverage bands (output value ÷ wage). */
export const COVERAGE_GOOD = 1.0;
export const COVERAGE_WARN = 0.85;

export const VERDICT_META: Record<Verdict, { label: string; short: string; tone: Tone }> = {
  profit: { label: "Output justifies wage", short: "Profitable", tone: "emerald" },
  breakeven: { label: "Marginal: close to wage", short: "Marginal", tone: "amber" },
  loss: { label: "Output below wage", short: "Loss", tone: "rose" },
  idle: { label: "No output recorded", short: "Idle", tone: "slate" },
};

export function verdictFor(outputValue: number, wage: number, pieces: number): Verdict {
  if (wage <= 0 && pieces <= 0) return "idle";
  if (wage <= 0) return "profit";
  const coverage = outputValue / wage;
  if (pieces <= 0) return "loss";
  if (coverage >= COVERAGE_GOOD) return "profit";
  if (coverage >= COVERAGE_WARN) return "breakeven";
  return "loss";
}

export function standardRate(sam: number, costPerMinute: number): number {
  return Math.round(sam * costPerMinute * 100) / 100;
}

export function dayWage(dailyWage: number, attendanceFactor: number, overtimeHours: number, workdayHours: number): number {
  const hourly = workdayHours > 0 ? dailyWage / workdayHours : 0;
  return Math.round((dailyWage * attendanceFactor + overtimeHours * hourly) * 100) / 100;
}

export function computeDay(input: { wage: number; hours: number; overtimeHours?: number; lines: ProductionLine[] }): DayMetrics {
  const pieces = input.lines.reduce((s, l) => s + l.pieces, 0);
  const earnedMinutes = input.lines.reduce((s, l) => s + l.pieces * l.sam, 0);
  const outputValue = input.lines.reduce((s, l) => s + l.pieces * l.rate, 0);
  const availableMinutes = Math.max(0, (input.hours + (input.overtimeHours ?? 0)) * 60);
  const wage = input.wage;
  return {
    pieces,
    earnedMinutes,
    availableMinutes,
    efficiency: availableMinutes > 0 ? earnedMinutes / availableMinutes : 0,
    outputValue,
    wage,
    costPerPiece: pieces > 0 ? wage / pieces : 0,
    gain: outputValue - wage,
    coverage: wage > 0 ? outputValue / wage : 0,
    verdict: verdictFor(outputValue, wage, pieces),
  };
}

/** Adds up several days / tailors and recomputes the ratios. */
export function sumDays(days: DayMetrics[]): DayMetrics {
  const pieces = days.reduce((s, d) => s + d.pieces, 0);
  const earnedMinutes = days.reduce((s, d) => s + d.earnedMinutes, 0);
  const availableMinutes = days.reduce((s, d) => s + d.availableMinutes, 0);
  const outputValue = days.reduce((s, d) => s + d.outputValue, 0);
  const wage = days.reduce((s, d) => s + d.wage, 0);
  return {
    pieces,
    earnedMinutes,
    availableMinutes,
    efficiency: availableMinutes > 0 ? earnedMinutes / availableMinutes : 0,
    outputValue,
    wage,
    costPerPiece: pieces > 0 ? wage / pieces : 0,
    gain: outputValue - wage,
    coverage: wage > 0 ? outputValue / wage : 0,
    verdict: verdictFor(outputValue, wage, pieces),
  };
}

/**
 * Splits a tailor's day wage across the samples they worked on, in proportion
 * to standard minutes earned on each (pieces when SAM is missing). The result
 * is the stitching labour cost charged to each sample.
 */
export function allocateWage(wage: number, lines: Array<ProductionLine & { sampleId: string }>): Map<string, number> {
  const out = new Map<string, number>();
  const totalMin = lines.reduce((s, l) => s + l.pieces * l.sam, 0);
  const totalPcs = lines.reduce((s, l) => s + l.pieces, 0);
  for (const l of lines) {
    const share = totalMin > 0 ? (l.pieces * l.sam) / totalMin : totalPcs > 0 ? l.pieces / totalPcs : 0;
    out.set(l.sampleId, (out.get(l.sampleId) ?? 0) + wage * share);
  }
  return out;
}

export function efficiencyTone(efficiency: number): Tone {
  if (efficiency >= 0.9) return "emerald";
  if (efficiency >= 0.7) return "amber";
  return "rose";
}
