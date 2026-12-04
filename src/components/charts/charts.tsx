"use client";

// Chart kit on Recharts. Rules: one y-axis (never dual), thin marks with 4px
// rounded data ends, 2px lines, recessive grid, hover tooltip on every mark,
// legend for 2+ series, text in ink tokens (never series colours), and a
// table view for every chart (ChartFrame).
import { useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  BarStack,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import { BarChart3, Table2 } from "lucide-react";
import { cn } from "@/lib/format";
import { INK, formatTick, formatValue, type ValueFormat } from "./palette";

export type Series = { key: string; label: string; color: string; format?: ValueFormat };
type Row = Record<string, string | number | null>;

/* --------------------------------------------------------------- frame */

/** Card with title, legend and a chart ⇄ table toggle. */
export function ChartFrame({
  title,
  subtitle,
  legend,
  children,
  table,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  legend?: Array<{ label: string; color: string; dashed?: boolean }>;
  children: ReactNode;
  table?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <section className={cn("glass-card flex flex-col p-5", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold tracking-tight text-ink-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-ink-500">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {table && (
            <div className="flex rounded-lg bg-ink-100 p-0.5" role="group" aria-label="View">
              {(["chart", "table"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  aria-pressed={view === v}
                  title={v === "chart" ? "Chart view" : "Table view"}
                  className={cn(
                    "grid size-7 place-items-center rounded-md transition-all [&_svg]:size-3.5",
                    view === v ? "bg-white text-brand shadow-sm" : "text-ink-500 hover:text-ink-800",
                  )}
                >
                  {v === "chart" ? <BarChart3 /> : <Table2 />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {legend && legend.length > 1 && view === "chart" && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
          {legend.map((l) => (
            <li key={l.label} className="flex items-center gap-1.5 text-xs font-medium text-ink-600">
              <span
                className={cn("h-2.5 w-2.5 rounded-[3px]", l.dashed && "h-0.5 w-3 rounded-none")}
                style={l.dashed ? { borderTop: `2px dashed ${l.color}` } : { background: l.color }}
                aria-hidden
              />
              {l.label}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 min-h-0 flex-1">{view === "chart" || !table ? children : <div className="scroll-thin max-h-[320px] overflow-auto">{table}</div>}</div>
    </section>
  );
}

/** Simple table for the ChartFrame table view. */
export function DataTable({ columns, rows }: { columns: Array<{ key: string; label: string; format?: ValueFormat; align?: "left" | "right" }>; rows: Row[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr>
          {columns.map((c) => (
            <th
              key={c.key}
              className={cn(
                "sticky top-0 border-b border-ink-200 bg-white px-2 py-2 text-[11px] font-bold tracking-wide text-ink-500 uppercase",
                c.align === "right" || c.format ? "text-right" : "text-left",
              )}
            >
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="hover:bg-ink-50">
            {columns.map((c) => (
              <td key={c.key} className={cn("border-b border-ink-100 px-2 py-1.5 text-ink-700", c.format ? "text-right font-mono text-[13px] tabular-nums" : "")}>
                {c.format ? formatValue(r[c.key] as number, c.format) : (r[c.key] ?? "—")}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ------------------------------------------------------------- tooltip */

type TipProps = { active?: boolean; payload?: TooltipContentProps<number, string>["payload"]; label?: unknown; format?: ValueFormat };

function tip(p: TooltipContentProps<number, string>, format?: ValueFormat, hideLabel = false) {
  return <TooltipBox active={p.active} payload={p.payload} label={hideLabel ? undefined : p.label} format={format} />;
}

function TooltipBox({ active, payload, label, format }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[150px] rounded-xl border border-ink-200/80 bg-white/95 px-3 py-2.5 shadow-popover backdrop-blur">
      {label !== undefined && label !== null && label !== "" && <p className="mb-1.5 text-xs font-bold text-ink-900">{String(label)}</p>}
      <ul className="space-y-1">
        {payload.map((p) => {
          const series = (p.payload as { __series?: Record<string, Series> })?.__series?.[String(p.dataKey)];
          return (
            <li key={String(p.dataKey ?? p.name)} className="flex items-center gap-2 text-xs">
              <span className="size-2 shrink-0 rounded-[2px]" style={{ background: (p.color as string) ?? (p.payload as { fill?: string })?.fill }} aria-hidden />
              <span className="text-ink-600">{p.name}</span>
              <span className="ml-auto pl-3 font-mono font-semibold text-ink-900 tabular-nums">{formatValue(p.value as number, series?.format ?? format)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const axisProps = {
  tick: { fill: INK.axis, fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;

/* ---------------------------------------------------------------- bars */

/**
 * Vertical bars (grouped or stacked). Thin bars, 4px rounded top end,
 * one y-axis. `target` draws a dashed reference line.
 */
export function BarChartX({
  data,
  xKey,
  series,
  format = "number",
  stacked = false,
  height = 260,
  target,
  horizontal = false,
  colorByRow,
}: {
  data: Row[];
  xKey: string;
  series: Series[];
  format?: ValueFormat;
  stacked?: boolean;
  height?: number;
  target?: { value: number; label: string };
  horizontal?: boolean;
  /** Single-series charts: colour each bar by this row field (entity colour). */
  colorByRow?: string;
}) {
  const bySeries = Object.fromEntries(series.map((s) => [s.key, s]));
  const rows = data.map((r) => ({ ...r, __series: bySeries }));
  const radius: [number, number, number, number] = horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0];

  const bars = series.map((s, i) => (
    <Bar
      key={s.key}
      dataKey={s.key}
      name={s.label}
      fill={s.color}
      maxBarSize={horizontal ? 18 : 30}
      radius={stacked ? 0 : radius}
      stroke={stacked ? INK.surface : undefined}
      strokeWidth={stacked ? 1 : 0}
      animationDuration={700}
      animationBegin={i * 80}
    >
      {colorByRow && data.map((r, idx) => <Cell key={idx} fill={(r[colorByRow] as string) ?? s.color} />)}
    </Bar>
  ));

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout={horizontal ? "vertical" : "horizontal"} margin={{ top: 8, right: 12, left: horizontal ? 8 : -8, bottom: 0 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid stroke={INK.grid} vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" {...axisProps} tickFormatter={(v: number) => formatTick(v, format)} />
            <YAxis type="category" dataKey={xKey} {...axisProps} width={110} tick={{ fill: INK.label, fontSize: 11.5 }} />
          </>
        ) : (
          <>
            <XAxis dataKey={xKey} {...axisProps} interval="preserveStartEnd" minTickGap={8} />
            <YAxis {...axisProps} tickFormatter={(v: number) => formatTick(v, format)} width={54} />
          </>
        )}
        <Tooltip cursor={{ fill: "rgb(21 94 239 / 0.06)" }} content={(p) => tip(p as TooltipContentProps<number, string>, format)} />
        {target && (
          <ReferenceLine
            {...(horizontal ? { x: target.value } : { y: target.value })}
            stroke={INK.label}
            strokeDasharray="4 4"
            strokeWidth={1.5}
            label={{ value: target.label, position: horizontal ? "top" : "insideTopRight", fill: INK.label, fontSize: 11 }}
          />
        )}
        {stacked ? <BarStack radius={radius}>{bars}</BarStack> : bars}
      </BarChart>
    </ResponsiveContainer>
  );
}

/* --------------------------------------------------------- lines / area */

export function LineChartX({
  data,
  xKey,
  series,
  format = "number",
  height = 260,
  area = false,
  target,
  yDomain,
}: {
  data: Row[];
  xKey: string;
  series: Series[];
  format?: ValueFormat;
  height?: number;
  area?: boolean;
  target?: { value: number; label: string };
  yDomain?: [number | "auto", number | "auto"];
}) {
  const bySeries = Object.fromEntries(series.map((s) => [s.key, s]));
  const rows = data.map((r) => ({ ...r, __series: bySeries }));
  const common = (
    <>
      <defs>
        {series.map((s) => (
          <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
          </linearGradient>
        ))}
      </defs>
      <CartesianGrid stroke={INK.grid} vertical={false} />
      <XAxis dataKey={xKey} {...axisProps} interval="preserveStartEnd" minTickGap={16} />
      <YAxis {...axisProps} tickFormatter={(v: number) => formatTick(v, format)} width={54} domain={yDomain} />
      <Tooltip
        cursor={{ stroke: INK.muted, strokeWidth: 1, strokeDasharray: "3 3" }}
        content={(p) => tip(p as TooltipContentProps<number, string>, format)}
      />
      {target && <ReferenceLine y={target.value} stroke={INK.label} strokeDasharray="4 4" strokeWidth={1.5} label={{ value: target.label, position: "insideTopRight", fill: INK.label, fontSize: 11 }} />}
    </>
  );
  return (
    <ResponsiveContainer width="100%" height={height}>
      {area ? (
        <AreaChart data={rows} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
          {common}
          {series.map((s) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={2}
              fill={`url(#grad-${s.key})`}
              dot={false}
              activeDot={{ r: 4.5, strokeWidth: 2, stroke: INK.surface }}
              animationDuration={900}
            />
          ))}
        </AreaChart>
      ) : (
        <LineChart data={rows} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
          {common}
          {series.map((s) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4.5, strokeWidth: 2, stroke: INK.surface }}
              animationDuration={900}
              connectNulls
            />
          ))}
        </LineChart>
      )}
    </ResponsiveContainer>
  );
}

/* ---------------------------------------------------------------- donut */

export function DonutChart({
  data,
  format = "number",
  height = 220,
  centerLabel,
  centerValue,
}: {
  data: Array<{ label: string; value: number; color: string }>;
  format?: ValueFormat;
  height?: number;
  centerLabel?: string;
  centerValue?: string;
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const rows = data.filter((d) => d.value > 0).map((d) => ({ ...d, name: d.label }));
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Tooltip content={(p) => tip(p as TooltipContentProps<number, string>, format, true)} />
          <Pie
            data={rows}
            dataKey="value"
            nameKey="name"
            innerRadius="66%"
            outerRadius="92%"
            paddingAngle={rows.length > 1 ? 2 : 0}
            cornerRadius={4}
            stroke={INK.surface}
            strokeWidth={2}
            animationDuration={800}
          >
            {rows.map((d) => (
              <Cell key={d.label} fill={d.color} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="font-mono text-2xl font-bold text-ink-900 tabular-nums">{centerValue ?? formatValue(total, format)}</p>
          {centerLabel && <p className="text-[11px] font-semibold text-ink-500">{centerLabel}</p>}
        </div>
      </div>
    </div>
  );
}

/** Legend list with values for donuts (identity never by colour alone). */
export function LegendList({ data, format = "number" }: { data: Array<{ label: string; value: number; color: string; hint?: string }>; format?: ValueFormat }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return (
    <ul className="space-y-2">
      {data.map((d) => (
        <li key={d.label} className="flex items-center gap-2.5 text-sm">
          <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: d.color }} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-ink-700">{d.label}</span>
          <span className="font-mono text-[13px] font-semibold text-ink-900 tabular-nums">{formatValue(d.value, format)}</span>
          <span className="w-10 text-right font-mono text-[11px] text-ink-400 tabular-nums">{Math.round((d.value / total) * 100)}%</span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------- ranking bars */

/** HTML horizontal bar list for rankings (buyers, tailors, departments). */
export function RankBars({
  rows,
  format = "number",
  max,
  emptyLabel = "No data yet",
}: {
  rows: Array<{ label: string; value: number; color: string; hint?: string; href?: string }>;
  format?: ValueFormat;
  max?: number;
  emptyLabel?: string;
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="py-8 text-center text-sm text-ink-400">{emptyLabel}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={`${r.label}-${i}`} className="group">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate font-medium text-ink-700">
              {r.href ? (
                <a href={r.href} className="hover:text-brand hover:underline">
                  {r.label}
                </a>
              ) : (
                r.label
              )}
              {r.hint && <span className="ml-2 text-[11px] font-normal text-ink-400">{r.hint}</span>}
            </span>
            <span className="font-mono text-[13px] font-semibold text-ink-900 tabular-nums">{formatValue(r.value, format)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ink-100" title={`${r.label}: ${formatValue(r.value, format)}`}>
            <div
              className="h-full rounded-full transition-[width] duration-700 ease-out group-hover:brightness-110"
              style={{ width: `${Math.max(2, Math.min(100, (r.value / top) * 100))}%`, background: r.color }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------- sparkline */

export function Sparkline({ values, color, height = 36 }: { values: number[]; color: string; height?: number }) {
  const rows = values.map((v, i) => ({ i, v }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={rows} margin={{ top: 2, right: 0, left: 0, bottom: 2 }}>
        <defs>
          <linearGradient id={`spark-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#spark-${color.replace("#", "")})`} dot={false} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
