"use client";

import { Fragment } from "react";
import { AlarmClock, Check, Mail, MessageSquareText } from "lucide-react";
import { TONE } from "@/components/ui/tone";
import { cn, formatDateShort } from "@/lib/format";
import { HEALTH_STYLE, isDoneHealth, isOpenHealth, plural, type TnaColumn, type TnaData, type TnaOrder, type TnaStage } from "./model";

const COL1 = 250;
const COL2 = 176;
const HEAD1 = 34;

/** Multi-line native tooltip for a stage cell. */
function stageTip(st: TnaStage): string {
  const style = HEALTH_STYLE[st.health];
  return [
    `${st.number}. ${st.name} · ${style.label}`,
    `Original plan ${formatDateShort(st.bs)} → ${formatDateShort(st.be)}`,
    st.pe !== st.be ? `Current plan ${formatDateShort(st.ps)} → ${formatDateShort(st.pe)}` : "",
    `Actual ${st.as ? formatDateShort(st.as) : "—"} → ${st.ae ? formatDateShort(st.ae) : "—"}`,
    ...st.delays.map((d) => `Delay +${d.days}d: ${d.reason} (${d.byName})`),
    st.shiftDays > 0 ? `Pushed ${st.shiftDays}d by earlier delays` : "",
    ...st.remarks.slice(-3).map((r) => `Remark: ${r.text} (${r.byName})`),
    st.queries.length ? `${plural(st.queries.length, "question")} from MD` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function StageCell({ st, onClick }: { st: TnaStage | undefined; onClick: () => void }) {
  if (!st) return <td className="hatch border-r border-b border-ink-100 bg-ink-50/40 px-2 py-2 text-center text-[11px] text-ink-300">—</td>;
  const style = HEALTH_STYLE[st.health];
  const done = isDoneHealth(st.health);
  const open = isOpenHealth(st.health);
  const lastRemark = st.remarks.at(-1);
  const lastDelay = st.delays.at(-1);

  return (
    <td className={cn("cursor-pointer border-r border-b border-ink-100 px-2 py-1.5 align-top", style.cell)} title={stageTip(st)} onClick={onClick}>
      {done ? (
        <>
          <p className={cn("flex items-center gap-1 text-[11.5px] font-bold", style.text)}>
            <Check className="size-3" aria-hidden />
            {st.ae ? formatDateShort(st.ae) : "Done"}
          </p>
          <p className="text-[10.5px] text-ink-500">Plan {formatDateShort(st.be)}</p>
        </>
      ) : open ? (
        <>
          <p className={cn("text-[11.5px] font-bold", style.text)}>
            {style.label}
            {st.health === "overdue" && st.dueIn < 0 ? ` ${-st.dueIn}d` : ""}
          </p>
          <p className="text-[10.5px] text-ink-500">
            due {formatDateShort(st.pe)}
            {st.pe !== st.be && <span className="text-ink-400"> (was {formatDateShort(st.be)})</span>}
          </p>
        </>
      ) : (
        <>
          <p className="text-[11px] font-semibold text-ink-500">{style.label}</p>
          <p className="text-[10.5px] text-ink-500">
            {formatDateShort(st.ps)} → {formatDateShort(st.pe)}
          </p>
        </>
      )}
      {lastDelay && (
        <p className="mt-0.5 flex items-start gap-1 text-[10.5px] leading-snug text-rose-700">
          <span className="shrink-0 rounded bg-rose-100 px-1 font-mono font-bold">+{st.delayDays}d</span>
          <span className="line-clamp-2">{lastDelay.reason}</span>
        </p>
      )}
      {lastRemark && (
        <p className="mt-0.5 flex items-start gap-1 text-[10.5px] leading-snug text-ink-600 italic">
          <MessageSquareText className="mt-px size-3 shrink-0 text-ink-400" aria-label="Remark" />
          <span className="line-clamp-2">{lastRemark.text}</span>
        </p>
      )}
      {(st.shiftDays > 0 || st.queries.length > 0) && (
        <p className="mt-0.5 flex items-center gap-2 text-[10px] text-ink-500">
          {st.shiftDays > 0 && !done && <span title="Pushed by delays in earlier stages">↦ +{st.shiftDays}d</span>}
          {st.queries.length > 0 && (
            <span className="inline-flex items-center gap-0.5 text-violet-700" title="Questions from the MD">
              <Mail className="size-3" aria-hidden />
              {st.queries.length}
            </span>
          )}
        </p>
      )}
    </td>
  );
}

export function TnaSheet({ data, onSelect }: { data: TnaData; onSelect: (o: TnaOrder, stageKey?: string) => void }) {
  const { columns, orders } = data;
  const groups: Array<{ buyer: TnaOrder["buyer"]; rows: TnaOrder[] }> = [];
  for (const o of orders) {
    const g = groups[groups.length - 1];
    if (g && g.buyer.id === o.buyer.id) g.rows.push(o);
    else groups.push({ buyer: o.buyer, rows: [o] });
  }
  const tops = columns.filter((c) => !c.parent);
  const kidsOf = (key: string) => columns.filter((c) => c.parent === key);
  const colCount = 2 + columns.length + 2;
  const head = "border-r border-b border-ink-200 bg-ink-50 px-2 py-1.5 align-bottom";
  const label = (c: TnaColumn) => (
    <span className="block text-[11px] leading-tight font-bold text-ink-800">
      {c.number && <span className="mr-1 font-mono text-[10px] text-ink-400">{c.number}</span>}
      {c.name}
    </span>
  );

  return (
    <div className="glass-card overflow-hidden">
      <div className="scroll-thin max-h-[72vh] overflow-auto">
        <table className="border-separate border-spacing-0 text-left">
          <thead>
            <tr>
              <th
                rowSpan={2}
                className="sticky top-0 left-0 z-30 border-r border-b border-ink-200 bg-ink-50 px-3 py-2.5 align-bottom text-[10.5px] font-bold tracking-wider text-ink-500 uppercase"
                style={{ minWidth: COL1, width: COL1 }}
              >
                Sample order
              </th>
              <th
                rowSpan={2}
                className="sticky top-0 z-30 border-r border-b border-ink-200 bg-ink-50 px-3 py-2.5 align-bottom text-[10.5px] font-bold tracking-wider text-ink-500 uppercase"
                style={{ left: COL1, minWidth: COL2, width: COL2 }}
              >
                Progress · now
              </th>
              {tops.map((c) => {
                const kids = kidsOf(c.key);
                return kids.length ? (
                  <th key={c.key} colSpan={kids.length + 1} className={cn(head, "sticky top-0 z-20 text-center")} style={{ height: HEAD1 }}>
                    {label(c)}
                  </th>
                ) : (
                  <th key={c.key} rowSpan={2} className={cn(head, "sticky top-0 z-20")} style={{ minWidth: 150 }}>
                    {label(c)}
                  </th>
                );
              })}
              <th rowSpan={2} className={cn(head, "sticky top-0 z-20 text-[11px] font-bold text-ink-800")} style={{ minWidth: 140 }}>
                Sampling finish
              </th>
              <th rowSpan={2} className="sticky top-0 z-20 border-b border-ink-200 bg-ink-50 px-2 py-1.5 align-bottom text-[11px] font-bold text-ink-800" style={{ minWidth: 150 }}>
                Bulk conversion
              </th>
            </tr>
            <tr>
              {tops.flatMap((c) => {
                const kids = kidsOf(c.key);
                if (!kids.length) return [];
                return [
                  <th key={`${c.key}-all`} className={cn(head, "sticky z-20 bg-ink-100/80")} style={{ top: HEAD1, minWidth: 140 }}>
                    <span className="block text-[10.5px] font-bold text-ink-600">Overall</span>
                  </th>,
                  ...kids.map((k) => (
                    <th key={k.key} className={cn(head, "sticky z-20")} style={{ top: HEAD1, minWidth: 140 }}>
                      {label(k)}
                    </th>
                  )),
                ];
              })}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.buyer.id}>
                <tr>
                  <td colSpan={colCount} className="border-b border-ink-200 bg-ink-100/70 p-0">
                    <span className="sticky left-0 inline-flex items-center gap-2 px-3 py-1.5 text-[12px] font-bold text-ink-900">
                      <span className="size-2.5 rounded-full" style={{ background: g.buyer.color }} aria-hidden />
                      {g.buyer.name}
                      <span className="font-normal text-ink-500">· {plural(g.rows.length, "sample order")}</span>
                    </span>
                  </td>
                </tr>
                {g.rows.map((o) => {
                  const byKey = new Map(o.stages.map((st) => [st.key, st]));
                  const late = o.overdue > 0 || o.slip > 0;
                  const decided = o.state === "converted" || o.state === "rejected";
                  return (
                    <tr key={o.id} className="group/row">
                      <td
                        className="sticky left-0 z-10 cursor-pointer border-r border-b border-ink-200 bg-white px-3 py-2 align-top group-hover/row:bg-[#f5f8ff]"
                        style={{ minWidth: COL1, width: COL1 }}
                        onClick={() => onSelect(o)}
                      >
                        <div style={{ width: COL1 - 24 }}>
                          <p className="flex items-center gap-1.5">
                            <span className="font-mono text-[12px] font-bold text-ink-900">{o.code}</span>
                            <span className="rounded bg-ink-100 px-1 text-[9.5px] font-bold text-ink-600">{o.categoryLabel}</span>
                            {o.ioNumber && <span className="truncate text-[10.5px] text-ink-400">IO {o.ioNumber}</span>}
                          </p>
                          <p className="truncate text-[11.5px] font-semibold text-ink-800">{o.name}</p>
                          <p className="truncate text-[10.5px] text-ink-500">{[o.style, o.color, `${o.quantity} pcs`, o.merchandiser].filter(Boolean).join(" · ")}</p>
                        </div>
                      </td>
                      <td
                        className="sticky z-10 cursor-pointer border-r border-b border-ink-200 bg-white px-3 py-2 align-top group-hover/row:bg-[#f5f8ff]"
                        style={{ left: COL1, minWidth: COL2, width: COL2 }}
                        onClick={() => onSelect(o)}
                      >
                        <div style={{ width: COL2 - 24 }}>
                          <div className="flex items-center gap-2">
                            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100">
                              <span
                                className="block h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-600"
                                style={{
                                  width: `${Math.round(o.progress * 100)}%`,
                                }}
                              />
                            </span>
                            <span className="font-mono text-[10.5px] font-bold text-ink-700">{Math.round(o.progress * 100)}%</span>
                          </div>
                          <p className={cn("mt-1 inline-flex rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset", TONE[o.stateTone].badge)}>{o.stateLabel}</p>
                          <p className="mt-0.5 truncate text-[10.5px] text-ink-600" title={o.location}>
                            {o.location}
                          </p>
                          {o.overdue > 0 && (
                            <p className="flex items-center gap-1 text-[10.5px] font-bold text-rose-600">
                              <AlarmClock className="size-3" aria-hidden /> {plural(o.overdue, "stage")} overdue
                            </p>
                          )}
                        </div>
                      </td>
                      {tops.flatMap((c) => {
                        const kids = kidsOf(c.key);
                        return [c, ...kids].map((col) => <StageCell key={col.key} st={byKey.get(col.key)} onClick={() => onSelect(o, col.key)} />);
                      })}
                      <td className={cn("border-r border-b border-ink-100 px-2 py-1.5 align-top", late && !decided ? "bg-rose-50" : "bg-white")}>
                        <p className="text-[10.5px] text-ink-500">Plan {o.baselineFinish ? formatDateShort(o.baselineFinish) : "—"}</p>
                        <p className={cn("text-[11.5px] font-bold", o.slip > 0 ? "text-rose-700" : "text-ink-800")}>
                          {o.plannedFinish ? `Now ${formatDateShort(o.plannedFinish)}` : "—"}
                          {o.slip > 0 && <span className="ml-1 font-mono">+{o.slip}d</span>}
                        </p>
                        {o.deliveryDate && <p className="text-[10.5px] text-ink-400">Delivery {formatDateShort(o.deliveryDate)}</p>}
                      </td>
                      <td className="border-b border-ink-100 bg-white px-2 py-1.5 align-top">
                        <span className={cn("inline-flex rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset", TONE[o.conversion.tone].badge)}>
                          {o.conversion.label}
                        </span>
                        {o.conversion.daysLeft !== null && (
                          <p className={cn("mt-0.5 font-mono text-[10.5px] font-bold", o.conversion.daysLeft < 0 ? "text-rose-600" : "text-ink-600")}>
                            {o.conversion.daysLeft < 0 ? `${-o.conversion.daysLeft}d past window` : `${o.conversion.daysLeft}d left`}
                          </p>
                        )}
                        {o.conversion.poNumber && <p className="text-[10.5px] text-ink-500">PO {o.conversion.poNumber}</p>}
                        {o.conversion.reason && <p className="line-clamp-2 text-[10.5px] text-ink-500 italic">{o.conversion.reason}</p>}
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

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
        st ? HEALTH_STYLE[st.health].label : "Not in this order",
        st ? st.delayDays : "",
        st ? st.delays.map((d) => `+${d.days}d ${d.reason}`).join(" | ") : "",
        st ? st.remarks.map((r) => `${r.text} (${r.byName})`).join(" | ") : "",
      );
    }
    lines.push(row.map(esc).join(","));
  }
  return lines.join("\r\n");
}
