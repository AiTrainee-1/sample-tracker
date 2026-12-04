// Colour assignments for the MD portal charts. Pure data (server + client safe).
// Status colours carry meaning (good / warning / serious / critical); neutral
// working states use the categorical hues in their fixed order.
import { CATEGORICAL, SEQUENTIAL, STATUS } from "@/components/charts/palette";
import { SAMPLE_STATUS_META, SAMPLE_STATUSES, type SampleStatus } from "@/lib/domain";

const LIGHT_NEUTRAL = "#cbd5e1";

export const SAMPLE_STATUS_COLOR: Record<SampleStatus, string> = {
  planned: STATUS.neutral,
  in_progress: CATEGORICAL[0],
  on_hold: STATUS.warning,
  submitted: CATEGORICAL[6],
  approved: STATUS.good,
  revision: STATUS.serious,
  rejected: STATUS.critical,
  cancelled: LIGHT_NEUTRAL,
};

/** Donut / legend rows for every sample status (zero rows kept out of the donut by the kit). */
export function statusSlices(counts: Record<SampleStatus, number>) {
  return SAMPLE_STATUSES.map((s) => ({ key: s, label: SAMPLE_STATUS_META[s].label, value: counts[s] ?? 0, color: SAMPLE_STATUS_COLOR[s] }));
}

export type StatusGroupKey = "in_work" | "with_buyer" | "approved" | "revision" | "rejected" | "cancelled";

/** Coarser status groups for stacked comparisons. */
export const STATUS_GROUPS: Array<{ key: StatusGroupKey; label: string; statuses: SampleStatus[]; color: string }> = [
  { key: "in_work", label: "In work", statuses: ["planned", "in_progress", "on_hold"], color: CATEGORICAL[0] },
  { key: "with_buyer", label: "Awaiting feedback", statuses: ["submitted"], color: CATEGORICAL[6] },
  { key: "approved", label: "Approved", statuses: ["approved"], color: STATUS.good },
  { key: "revision", label: "Revision asked", statuses: ["revision"], color: STATUS.serious },
  { key: "rejected", label: "Rejected", statuses: ["rejected"], color: STATUS.critical },
  { key: "cancelled", label: "Cancelled", statuses: ["cancelled"], color: LIGHT_NEUTRAL },
];

export function groupCounts(counts: Record<SampleStatus, number>): Record<StatusGroupKey, number> {
  return Object.fromEntries(STATUS_GROUPS.map((g) => [g.key, g.statuses.reduce((n, s) => n + (counts[s] ?? 0), 0)])) as Record<StatusGroupKey, number>;
}

/** Sequential-blue cell shade for a heat table: 0 → none, max → darkest. */
export function heatShade(value: number, max: number): { background: string; color: string } | undefined {
  if (value <= 0 || max <= 0) return undefined;
  const steps = SEQUENTIAL.length - 1; // index 0 is reserved for the lightest non-zero tint
  const idx = Math.min(steps, Math.max(1, Math.ceil((value / max) * steps)));
  return { background: SEQUENTIAL[idx]!, color: idx >= 4 ? "#ffffff" : "#101828" };
}

/** Severity colour for a "days over plan" figure. */
export function overrunColor(days: number): string {
  if (days > 1) return STATUS.critical;
  if (days > 0) return STATUS.serious;
  return STATUS.good;
}
