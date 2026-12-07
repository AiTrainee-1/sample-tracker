// TNA export: one row per sample order; per stage the plans, actuals, delays, status and remarks.
import { STAGE_HEALTH_META } from "@/lib/domain";
import type { TnaData } from "./model";

/** The TNA sheet as CSV: one row per sample order; per stage the plans, actuals, delays, status and remarks. */
export function tnaCsv(data: TnaData): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = [
    "Buyer",
    "Sample order",
    "Order name",
    "IO number",
    "Style",
    "Colour",
    "Category",
    "Qty",
    "Merchandiser",
    "Status",
    "Progress %",
    "Now at",
    "Overdue stages",
    "Delay days recorded",
    "Original finish",
    "Current finish",
    "Bulk conversion",
  ];
  for (const c of data.columns)
    head.push(
      `${c.name} original end`,
      `${c.name} current end`,
      `${c.name} actual start`,
      `${c.name} actual end`,
      `${c.name} status`,
      `${c.name} delay days`,
      `${c.name} delay reasons`,
      `${c.name} remarks`,
    );
  const lines = [head.map(esc).join(",")];
  for (const o of data.orders) {
    const byKey = new Map(o.stages.map((st) => [st.key, st]));
    const row: Array<string | number | null> = [
      o.buyer.name,
      o.code,
      o.name,
      o.ioNumber,
      o.style,
      o.color,
      o.categoryLabel,
      o.quantity,
      o.merchandiser,
      o.stateLabel,
      Math.round(o.progress * 100),
      o.location,
      o.overdue,
      o.delayDays,
      o.baselineFinish,
      o.plannedFinish,
      o.conversion.label,
    ];
    for (const c of data.columns) {
      const st = byKey.get(c.key);
      row.push(
        st?.be ?? "",
        st?.pe ?? "",
        st?.as ?? "",
        st?.ae ?? "",
        st ? STAGE_HEALTH_META[st.health].label : "Not in this order",
        st ? st.delayDays : "",
        st ? st.delays.map((d) => `+${d.days}d ${d.reason}`).join(" | ") : "",
        st ? st.remarks.map((r) => `${r.text} (${r.byName})`).join(" | ") : "",
      );
    }
    lines.push(row.map(esc).join(","));
  }
  return lines.join("\r\n");
}
