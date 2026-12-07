"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Crosshair, Flag, Minus, Plus } from "lucide-react";
import { STATUS } from "@/components/charts/palette";
import { addDaysISO, cn, diffDays, formatDateShort, isoToDate } from "@/lib/format";
import { HEALTH_STYLE, isDoneHealth, isPlanOnly, plural, type TnaData, type TnaOrder, type TnaStage } from "./model";

const ZOOMS = [10, 16, 24, 34, 48] as const;
const LABEL_W = 300;
const HEAD_H = 52;
const GROUP_H = 38;
const ORDER_H = 58;
const STAGE_H = 32;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const CONVERSION_COLOR = "#6a4ce2";

type Hover = { order: TnaOrder; stage: TnaStage; x: number; y: number };

const maxIso = (v: Array<string | null | undefined>) => (v.filter(Boolean) as string[]).reduce((a, b) => (b > a ? b : a));
const minIso = (v: Array<string | null | undefined>) => (v.filter(Boolean) as string[]).reduce((a, b) => (b < a ? b : a));

/**
 * How a stage is drawn on its own lane: a solid bar where it really ran (start →
 * finish, or start → today while open) and a dashed bar where it is still
 * expected to run (the current plan).
 */
function stageBars(st: TnaStage, today: string): { solid: [string, string] | null; dashed: [string, string] | null } {
  if (st.ae) return { solid: [st.as ?? st.ps, st.ae], dashed: null };
  if (st.as) {
    const solidTo = st.as > today ? st.as : today;
    return { solid: [st.as, solidTo], dashed: st.pe > solidTo ? [addDaysISO(solidTo, 1), st.pe] : null };
  }
  return { solid: null, dashed: [st.ps, st.pe] };
}

/** Where a stage's milestone sits on the order's summary lane. */
const milestone = (st: TnaStage) => st.ae ?? st.pe;

export function TnaTimeline({ data, onSelect }: { data: TnaData; onSelect: (o: TnaOrder, stageKey?: string) => void }) {
  const { today, orders } = data;
  const scroller = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(2);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<Hover | null>(null);
  const dayW = ZOOMS[zoom]!;

  const { lo, days } = useMemo(() => {
    const starts: Array<string | null> = [today];
    const ends: Array<string | null> = [today];
    for (const o of orders) {
      starts.push(o.orderDate);
      ends.push(o.plannedFinish, o.baselineFinish, o.conversion.dueAt);
      for (const st of o.stages) {
        starts.push(st.ps, st.bs, st.as);
        ends.push(st.pe, st.be, st.ae);
      }
    }
    let from = addDaysISO(minIso(starts), -3);
    const to = addDaysISO(maxIso(ends), 7);
    if (diffDays(from, to) > 420) from = addDaysISO(to, -420);
    return { lo: from, days: diffDays(from, to) + 1 };
  }, [orders, today]);

  const x = (iso: string) => diffDays(lo, iso) * dayW;
  const w = (from: string, to: string) => Math.max(dayW * 0.5, (diffDays(from, to) + 1) * dayW);
  const width = days * dayW;
  const inRange = (iso: string | null): iso is string => !!iso && iso >= lo;

  const groups = useMemo(() => {
    const out: Array<{ buyer: TnaOrder["buyer"]; orders: TnaOrder[]; late: number }> = [];
    for (const o of orders) {
      let g = out[out.length - 1];
      if (!g || g.buyer.id !== o.buyer.id) out.push((g = { buyer: o.buyer, orders: [], late: 0 }));
      g.orders.push(o);
      if (o.overdue > 0 || o.slip > 0) g.late++;
    }
    return out;
  }, [orders]);

  const dayList = useMemo(() => Array.from({ length: days }, (_, i) => addDaysISO(lo, i)), [lo, days]);

  // Bring today into view whenever the zoom (or the data window) changes.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = Math.max(0, diffDays(lo, today) * dayW - (el.clientWidth - LABEL_W) * 0.35);
  }, [dayW, lo, today]);

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const hoverAt = (e: MouseEvent, order: TnaOrder, stage: TnaStage) => setHover({ order, stage, x: e.clientX, y: e.clientY });

  return (
    <div className="glass-card overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
        <div className="flex items-center rounded-xl bg-ink-100/70 p-0.5">
          <button type="button" aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom((z) => Math.max(0, z - 1))} className="grid size-7 place-items-center rounded-lg text-ink-600 hover:bg-white disabled:opacity-40">
            <Minus className="size-3.5" />
          </button>
          <span className="w-12 text-center font-mono text-[11px] font-bold text-ink-600">{Math.round((dayW / ZOOMS[2]) * 100)}%</span>
          <button type="button" aria-label="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} className="grid size-7 place-items-center rounded-lg text-ink-600 hover:bg-white disabled:opacity-40">
            <Plus className="size-3.5" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            const el = scroller.current;
            if (el) el.scrollTo({ left: Math.max(0, diffDays(lo, today) * dayW - (el.clientWidth - LABEL_W) * 0.35), behavior: "smooth" });
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-ink-600 hover:bg-ink-100"
        >
          <Crosshair className="size-3.5 text-rose-500" /> Today
        </button>
        <button
          type="button"
          onClick={() => setOpen(open.size ? new Set() : new Set(orders.map((o) => o.id)))}
          className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-ink-600 hover:bg-ink-100"
        >
          {open.size ? <ChevronsDownUp className="size-3.5" /> : <ChevronsUpDown className="size-3.5" />}
          {open.size ? "Collapse all" : "Show all stages"}
        </button>
        <p className="ml-auto hidden text-[11px] text-ink-500 lg:block">
          Dots: each stage&apos;s finish (actual, or due). Grey line: original plan · blue line: current plan. Open an order for stage bars.
        </p>
      </div>

      <div ref={scroller} className="scroll-thin relative max-h-[72vh] overflow-auto" onMouseLeave={() => setHover(null)}>
        <div className="relative" style={{ width: LABEL_W + width }}>
          {/* Header */}
          <div className="sticky top-0 z-30 flex border-b border-ink-200 bg-white/95 backdrop-blur">
            <div className="sticky left-0 z-40 flex shrink-0 items-end border-r border-ink-200 bg-white px-4 pb-2 text-[11px] font-bold tracking-wider text-ink-500 uppercase" style={{ width: LABEL_W, height: HEAD_H }}>
              Buyer · sample order
            </div>
            <div className="relative" style={{ width, height: HEAD_H }}>
              {dayList.map((d, i) => {
                const dt = isoToDate(d)!;
                const first = dt.getUTCDate() === 1 || i === 0;
                return first ? (
                  <span key={`m${d}`} className="absolute top-1.5 border-l border-ink-200 pl-1.5 text-[11px] font-bold whitespace-nowrap text-ink-700" style={{ left: i * dayW }}>
                    {MONTHS[dt.getUTCMonth()]} {dt.getUTCFullYear()}
                  </span>
                ) : null;
              })}
              {dayList.map((d, i) => {
                const dt = isoToDate(d)!;
                const show = dayW >= 16 || dt.getUTCDay() === 1;
                return show ? (
                  <span
                    key={d}
                    className={cn("absolute bottom-1.5 text-center font-mono text-[10px] tabular-nums", d === today ? "rounded bg-rose-500 font-bold text-white" : "text-ink-500")}
                    style={{ left: i * dayW, width: Math.max(dayW, 18) }}
                  >
                    {dt.getUTCDate()}
                  </span>
                ) : null;
              })}
            </div>
          </div>

          {/* Body */}
          <div className="relative">
            {/* month starts + today, behind every row */}
            <div aria-hidden className="pointer-events-none absolute inset-y-0" style={{ left: LABEL_W, width }}>
              {dayList.map((d, i) => (isoToDate(d)!.getUTCDate() === 1 ? <div key={d} className="absolute inset-y-0 w-px bg-ink-100" style={{ left: i * dayW }} /> : null))}
              <div className="absolute inset-y-0 z-10 w-0.5 bg-rose-500/70" style={{ left: x(today) + dayW / 2 }} />
            </div>

            {orders.length === 0 && <p className="px-4 py-10 text-center text-sm text-ink-500">No sample orders match these filters.</p>}

            {groups.map((g) => (
              <div key={g.buyer.id}>
                <div className="sticky z-20 flex border-b border-ink-200 bg-ink-50/95" style={{ top: HEAD_H, height: GROUP_H }}>
                  <div className="sticky left-0 flex shrink-0 items-center gap-2 border-r border-ink-200 bg-ink-50 px-4" style={{ width: LABEL_W }}>
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: g.buyer.color }} aria-hidden />
                    <span className="truncate text-[13px] font-bold text-ink-900">{g.buyer.name}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-ink-500">
                      {plural(g.orders.length, "order")}
                      {g.late > 0 && <b className="ml-1.5 text-rose-600">{g.late} late</b>}
                    </span>
                  </div>
                </div>

                {g.orders.map((o) => {
                  const expanded = open.has(o.id);
                  const leaves = o.stages.filter((st) => st.isLeaf);
                  return (
                    <div key={o.id}>
                      <div className="group/row flex border-b border-ink-100 hover:bg-brand/[0.025]" style={{ height: ORDER_H }}>
                        <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1.5 border-r border-ink-200 bg-white pr-3 pl-2 group-hover/row:bg-[#f7f9fe]" style={{ width: LABEL_W }}>
                          <button
                            type="button"
                            onClick={() => toggle(o.id)}
                            aria-label={expanded ? "Hide stages" : "Show stages"}
                            aria-expanded={expanded}
                            className="grid size-6 shrink-0 place-items-center rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                          >
                            <ChevronRight className={cn("size-4 transition-transform", expanded && "rotate-90")} />
                          </button>
                          <button type="button" onClick={() => onSelect(o)} className="min-w-0 flex-1 text-left">
                            <span className="flex items-center gap-1.5">
                              <span className="font-mono text-[12px] font-bold text-ink-900">{o.code}</span>
                              <span className="shrink-0 rounded bg-ink-100 px-1 text-[9.5px] font-bold text-ink-600">{o.categoryLabel}</span>
                              {o.overdue > 0 && <span className="shrink-0 rounded-md bg-rose-50 px-1.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-200">{o.overdue} overdue</span>}
                              {o.slip > 0 && <span className="ml-auto shrink-0 rounded-md bg-orange-50 px-1.5 font-mono text-[10.5px] font-bold text-orange-700 ring-1 ring-orange-200">+{o.slip}d</span>}
                            </span>
                            <span className="block truncate text-[11.5px] text-ink-600">
                              {o.name}
                              {o.style ? ` · ${o.style}` : ""}
                            </span>
                            <span className="mt-1 flex items-center gap-2">
                              <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-ink-100">
                                <span className="block h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-600" style={{ width: `${Math.round(o.progress * 100)}%` }} />
                              </span>
                              <span className="truncate text-[10.5px] text-ink-500">
                                {o.done}/{o.total} · {o.location}
                              </span>
                            </span>
                          </button>
                        </div>
                        <div className="relative cursor-pointer" style={{ width }} onClick={() => onSelect(o)}>
                          {/* current plan */}
                          {o.plannedFinish && (
                            <div
                              className="absolute rounded-full"
                              style={{ left: x(o.orderDate), width: w(o.orderDate, o.plannedFinish), top: 17, height: 4, background: "#257de0", opacity: 0.35 }}
                              title={`Current plan: ${formatDateShort(o.orderDate)} → ${formatDateShort(o.plannedFinish)}`}
                            />
                          )}
                          {/* original plan */}
                          {o.baselineFinish && (
                            <div
                              className="absolute rounded-full bg-ink-200"
                              style={{ left: x(o.orderDate), width: w(o.orderDate, o.baselineFinish), top: 38, height: 4 }}
                              title={`Original plan: ${formatDateShort(o.orderDate)} → ${formatDateShort(o.baselineFinish)}`}
                            />
                          )}
                          {/* stage milestones */}
                          {leaves.map((st) => {
                            const at = milestone(st);
                            if (!inRange(at)) return null;
                            const plan = isPlanOnly(st);
                            const style = HEALTH_STYLE[st.health];
                            return (
                              <span
                                key={st.key}
                                onMouseMove={(e) => hoverAt(e, o, st)}
                                className="absolute size-[11px] -translate-x-1/2 rounded-full ring-2 ring-white"
                                style={{
                                  left: x(at) + dayW / 2,
                                  top: 13.5,
                                  background: plan ? "#fff" : style.bar,
                                  boxShadow: plan ? `inset 0 0 0 1.5px ${STATUS.neutral}` : undefined,
                                }}
                              />
                            );
                          })}
                          {inRange(o.baselineFinish) && (
                            <Flag className="absolute size-3 -translate-x-1/2 fill-ink-400 text-ink-400" style={{ left: x(o.baselineFinish) + dayW / 2, top: 43 }} aria-label="Original planned finish" />
                          )}
                          {inRange(o.plannedFinish) && (
                            <Flag
                              className={cn("absolute size-3 -translate-x-1/2", o.slip > 0 ? "fill-rose-500 text-rose-500" : "fill-sky-500 text-sky-500")}
                              style={{ left: x(o.plannedFinish) + dayW / 2, top: 0 }}
                              aria-label="Current planned finish"
                            />
                          )}
                          {inRange(o.conversion.dueAt) && (o.state === "awaiting" || o.state === "responded" || o.state === "development") && (
                            <span
                              className="absolute top-1 -translate-x-1/2 rounded px-1 text-[9px] font-bold text-white"
                              style={{ left: x(o.conversion.dueAt) + dayW / 2, background: CONVERSION_COLOR }}
                              title={`Bulk conversion window ends ${formatDateShort(o.conversion.dueAt)}`}
                            >
                              Bulk
                            </span>
                          )}
                        </div>
                      </div>

                      {expanded &&
                        o.stages.map((st) => {
                          const style = HEALTH_STYLE[st.health];
                          const plan = isPlanOnly(st);
                          const bars = stageBars(st, today);
                          const end = bars.dashed?.[1] ?? bars.solid?.[1] ?? st.pe;
                          const status = st.delayDays > 0 ? `${isDoneHealth(st.health) ? "Done" : style.label} · +${st.delayDays}d` : style.label;
                          return (
                            <div key={st.key} className="group/stage flex cursor-pointer border-b border-ink-100/70 bg-white/40" style={{ height: STAGE_H }} onClick={() => onSelect(o, st.key)}>
                              <div
                                className={cn("sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r border-ink-200 bg-[#fbfcfe] pr-3 group-hover/stage:bg-[#f3f6fd]", st.parent ? "pl-14" : "pl-10")}
                                style={{ width: LABEL_W }}
                              >
                                <span className="size-2 shrink-0 rounded-full" style={{ background: plan ? "#fff" : style.bar, boxShadow: plan ? `inset 0 0 0 1.5px ${STATUS.neutral}` : undefined }} aria-hidden />
                                <span className={cn("min-w-0 flex-1 truncate text-[12px]", st.isLeaf ? "text-ink-700" : "font-semibold text-ink-900")}>
                                  {st.number && <span className="mr-1 font-mono text-[10.5px] text-ink-400">{st.number}</span>}
                                  {st.name}
                                </span>
                                <span className={cn("shrink-0 text-[10.5px] font-semibold", style.text)}>{status}</span>
                              </div>
                              <div className="relative" style={{ width }}>
                                {/* original plan */}
                                <div className="absolute rounded-[3px] border border-ink-300 bg-ink-100" style={{ left: x(st.bs), width: w(st.bs, st.be), top: 5, height: 6 }} onMouseMove={(e) => hoverAt(e, o, st)} />
                                {bars.solid && (
                                  <div
                                    className="absolute rounded-[4px]"
                                    style={{ left: x(bars.solid[0]), width: w(bars.solid[0], bars.solid[1]), top: 15, height: 11, background: style.bar }}
                                    onMouseMove={(e) => hoverAt(e, o, st)}
                                  />
                                )}
                                {bars.dashed && (
                                  <div
                                    className="absolute rounded-[4px]"
                                    style={{
                                      left: x(bars.dashed[0]),
                                      width: w(bars.dashed[0], bars.dashed[1]),
                                      top: 15,
                                      height: 11,
                                      border: `1.5px dashed ${plan ? STATUS.neutral : style.bar}`,
                                      background: "rgba(255,255,255,0.7)",
                                    }}
                                    onMouseMove={(e) => hoverAt(e, o, st)}
                                  />
                                )}
                                {st.delayDays > 0 && (
                                  <span className="absolute font-mono text-[10px] font-bold text-rose-600" style={{ left: x(end) + dayW + 4, top: 14 }}>
                                    +{st.delayDays}d
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {hover && <StageTip hover={hover} today={today} />}
    </div>
  );
}

function StageTip({ hover, today }: { hover: Hover; today: string }) {
  const { stage: st, order: o } = hover;
  const style = HEALTH_STYLE[st.health];
  const left = typeof window !== "undefined" ? Math.min(hover.x + 14, window.innerWidth - 310) : hover.x;
  const top = typeof window !== "undefined" ? Math.min(hover.y + 14, window.innerHeight - 280) : hover.y;
  const moved = st.ps !== st.bs || st.pe !== st.be;
  const row = (k: string, v: string) => (
    <div className="flex justify-between gap-4">
      <span className="text-ink-500">{k}</span>
      <span className="font-mono text-ink-800 tabular-nums">{v}</span>
    </div>
  );
  const lastRemark = st.remarks.at(-1);
  return (
    <div className="pointer-events-none fixed z-[70] w-[290px] rounded-2xl border border-ink-200 bg-white/97 p-3 text-[11.5px] shadow-popover" style={{ left, top }}>
      <p className="text-[10.5px] font-semibold text-ink-500">
        {o.code} · {o.buyer.name}
      </p>
      <p className="text-[13px] font-bold text-ink-900">
        {st.number && <span className="mr-1 font-mono text-[11px] text-ink-400">{st.number}</span>}
        {st.name}
      </p>
      {st.afterNames.length > 0 && <p className="mb-1 text-[10.5px] text-ink-500">After {st.afterNames.join(", ")}</p>}
      <span className={cn("mb-2 inline-flex rounded-md px-1.5 py-0.5 text-[10.5px] font-bold", style.cell, style.text)}>
        {style.label}
        {st.health === "overdue" && st.dueIn < 0 ? ` · ${-st.dueIn}d late` : ""}
      </span>
      <div className="space-y-0.5">
        {row("Original plan", `${formatDateShort(st.bs)} → ${formatDateShort(st.be)}`)}
        {moved && row("Current plan", `${formatDateShort(st.ps)} → ${formatDateShort(st.pe)}`)}
        {row("Started", st.as ? formatDateShort(st.as) : "—")}
        {row(st.ae ? "Completed" : "Due", st.ae ? formatDateShort(st.ae) : st.pe < today ? `${formatDateShort(st.pe)} (passed)` : formatDateShort(st.pe))}
      </div>
      {st.delays.length > 0 && (
        <div className="mt-2 space-y-1 rounded-lg bg-rose-50 px-2 py-1.5">
          {st.delays.slice(-3).map((d, i) => (
            <p key={i} className="text-[11px] leading-snug text-rose-800">
              <b className="font-mono">+{d.days}d</b> · {d.reason}
              <span className="block text-[10px] text-rose-600/80">
                {d.byName} · {formatDateShort(d.at)}
              </span>
            </p>
          ))}
        </div>
      )}
      {st.shiftDays > 0 && !st.ae && <p className="mt-1.5 text-[10.5px] text-ink-500">Pushed {st.shiftDays}d by delays in earlier stages.</p>}
      {lastRemark && (
        <p className="mt-2 rounded-lg bg-ink-50 px-2 py-1.5 text-[11px] text-ink-700 italic">
          “{lastRemark.text}” <span className="not-italic text-ink-400">— {lastRemark.byName}</span>
        </p>
      )}
      {st.queries.length > 0 && <p className="mt-1.5 text-[10.5px] font-semibold text-violet-700">{plural(st.queries.length, "question")} sent by the MD</p>}
      {st.by && <p className="mt-1.5 text-[10.5px] text-ink-400">Updated by {st.by}</p>}
    </div>
  );
}
