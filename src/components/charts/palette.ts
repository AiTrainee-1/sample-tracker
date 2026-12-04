// Chart colour system (validated reference palette from the dataviz method).
// Categorical hues are assigned in this fixed order and follow the entity
// (a buyer keeps buyer.colorIndex everywhere). Never cycle past 8: fold into "Other".
import { formatDecimal, formatMoney, formatMoneyCompact, formatNumber, formatPercent } from "@/lib/format";

export const CATEGORICAL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"] as const;
export const OTHER_COLOR = "#98a2b3";

/** Reserved status colours: never reuse them for an ordinary series. */
export const STATUS = { good: "#0aac23", warning: "#fbb315", serious: "#f18a59", critical: "#dc3c3d", neutral: "#98a2b3" } as const;

/** Single-hue sequential ramp (light → dark) for magnitude. */
export const SEQUENTIAL = ["#dbeafe", "#b3d1f6", "#83b2ee", "#5294e6", "#257de0", "#1c62b3", "#144986"] as const;

export function seriesColor(index: number): string {
  return index >= 0 && index < CATEGORICAL.length ? CATEGORICAL[index]! : OTHER_COLOR;
}

/** Chart surface + ink tokens (text never wears series colours). */
export const INK = { axis: "#667085", grid: "#eef2f8", label: "#344054", muted: "#98a2b3", surface: "#ffffff" } as const;

export type ValueFormat = "number" | "money" | "compact" | "percent" | "decimal" | "days" | "pieces" | "minutes";

export function formatValue(v: number | null | undefined, format: ValueFormat = "number"): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  switch (format) {
    case "money":
      return formatMoney(v);
    case "compact":
      return formatMoneyCompact(v);
    case "percent":
      return formatPercent(v);
    case "decimal":
      return formatDecimal(v);
    case "days":
      return `${formatDecimal(v)} d`;
    case "pieces":
      return `${formatNumber(v)} pcs`;
    case "minutes":
      return `${formatNumber(Math.round(v))} min`;
    default:
      return formatNumber(v);
  }
}

/** Short axis tick labels. */
export function formatTick(v: number, format: ValueFormat = "number"): string {
  switch (format) {
    case "money":
    case "compact":
      return formatMoneyCompact(v);
    case "percent":
      return `${Math.round(v * 100)}%`;
    case "days":
      return `${v}d`;
    default:
      return Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10);
  }
}
