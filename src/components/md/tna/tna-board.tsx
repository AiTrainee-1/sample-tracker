"use client";

// The TNA board: every sample order as a row; open it to see its stages as cards,
// grouped into status lanes and placed on the calendar where each stage starts.
// Late stages (and late orders) expand to show the delay reasons and remarks.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import Link from "next/link";
import {
  AlarmClock,
  ArrowUpRight,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Crosshair,
  Download,
  Info,
  Layers,
  Mail,
  Map as MapIcon,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Minus,
  MoveHorizontal,
  Play,
  Plus,
  Search,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { AskMerchandiserButton } from "@/components/mail/ask-merchandiser";
import type { StageHealth } from "@/lib/domain";
import { addDaysISO, cn, diffDays, formatDateShort, isoToDate } from "@/lib/format";
import { tnaCsv } from "./csv";
import { TNA_SCOPES, plural, type TnaData, type TnaOrder, type TnaScope, type TnaStage } from "./model";

/* ------------------------------------------------------------------ geometry */

const BASE_DAY = 56; // px per day at 100%
const MIN_PCT = 10;
const MAX_PCT = 250;
const CARD_W = 304;
const CARD_H = 106; // until a card has been measured
const GAP_X = 18;
const GAP_Y = 16;
const LANE_PAD = 18;
const LANE_MIN = 76;
const MONTH_H = 30;
const DAY_H = 36;
const HEAD_H = MONTH_H + DAY_H;
const ORDER_H = 62;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_COLORS = ["#0891b2", "#4f46e5", "#0d9488", "#16a34a", "#65a30d", "#ca8a04", "#d97706", "#c026d3", "#ea580c", "#db2777", "#7c3aed", "#2563eb"];

function alpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* --------------------------------------------------------------------- lanes */

type Lane = { key: string; label: string; hint: string; color: string; tint: string; healths: StageHealth[] };

const lane = (key: string, label: string, hint: string, color: string, healths: StageHealth[], tint = 0.06): Lane => ({
  key,
  label,
  hint,
  color,
  tint: alpha(color, tint),
  healths,
});

/** Lanes top to bottom: what is finished, what is late now, what comes next. */
const LANES: Lane[] = [
  lane("done", "Completed on time", "Finished on or before its planned date", "#0d9488", ["done_on_time"]),
  lane("done_late", "Completed late", "Finished after a recorded delay", "#e11d48", ["done_delayed"], 0.05),
  lane("overdue", "Overdue / Critical", "Past its planned date and still open", "#dc2626", ["overdue"], 0.08),
  lane("soon", "Due soon", "Due today or in the next 2 days", "#d97706", ["due_today", "due_soon"]),
  lane("running", "In progress", "Running now, or should have started", "#2563eb", ["in_progress", "not_started"], 0.05),
  lane("upcoming", "Upcoming", "Not started; starts later", "#64748b", ["upcoming"], 0.05),
];
const LANE_OF = Object.fromEntries(LANES.flatMap((l) => l.healths.map((h) => [h, l]))) as Record<StageHealth, Lane>;

const startOf = (st: TnaStage) => st.as ?? st.ps;
const endOf = (st: TnaStage) => st.ae ?? st.pe;
const leavesOf = (o: TnaOrder) => o.stages.filter((s) => s.isLeaf);

/** A stage that ran (or is running) late: these cards open to show why. */
const isLateish = (st: TnaStage) => st.health === "overdue" || st.health === "done_delayed" || st.delayDays > 0 || (st.shiftDays > 0 && !st.ae);

function chipText(st: TnaStage): string {
  switch (st.health) {
    case "done_on_time": {
      const early = st.ae ? diffDays(st.ae, st.pe) : 0;
      return early > 0 ? `Early ${early}d` : "On time";
    }
    case "done_delayed": {
      const late = st.ae ? diffDays(st.be, st.ae) : 0;
      return late > 0 ? `Late ${late}d` : `Delayed +${st.delayDays}d`;
    }
    case "overdue":
      return `Overdue ${-st.dueIn}d`;
    case "due_today":
      return "Due today";
    case "due_soon":
      return `Due in ${st.dueIn}d`;
    case "in_progress":
      return `${st.dueIn}d left`;
    case "not_started":
      return "Not started";
    case "upcoming":
      return `Starts ${formatDateShort(st.ps)}`;
  }
}

/* -------------------------------------------------------------------- layout */

type CardBox = { st: TnaStage; lane: Lane; x: number; y: number; h: number };
type LaneBox = { lane: Lane; top: number; height: number; count: number };
type Dir = "up" | "down" | "left" | "right";
type LinkPath = { key: string; d: string; tip: [number, number]; dir: Dir; color: string; dashed: boolean };
type OrderLayout = { lanes: LaneBox[]; cards: CardBox[]; links: LinkPath[]; height: number };

/** An elbow line from a stage card to the card of the stage timed after it. */
function route(p: CardBox, t: CardBox): Omit<LinkPath, "key" | "color" | "dashed"> {
  const pMid = p.y + p.h / 2;
  if (t.y === p.y) {
    // same row: side by side
    if (t.x >= p.x + CARD_W) return { d: `M${p.x + CARD_W},${pMid} H${t.x}`, tip: [t.x, pMid], dir: "right" };
    return { d: `M${p.x},${pMid} H${t.x + CARD_W}`, tip: [t.x + CARD_W, pMid], dir: "left" };
  }
  const below = t.y > p.y;
  const ty = below ? t.y : t.y + t.h;
  const dir: Dir = below ? "down" : "up";
  const lineX = t.x + 22;
  if (lineX >= p.x + 14 && lineX <= p.x + CARD_W - 14) return { d: `M${lineX},${below ? p.y + p.h : p.y} V${ty}`, tip: [lineX, ty], dir };
  const px = lineX > p.x + CARD_W - 14 ? p.x + CARD_W : p.x;
  return { d: `M${px},${pMid} H${lineX} V${ty}`, tip: [lineX, ty], dir };
}

function arrow([x, y]: [number, number], dir: Dir) {
  const a = 4.5;
  const b = 7;
  switch (dir) {
    case "down":
      return `${x - a},${y - b} ${x + a},${y - b} ${x},${y}`;
    case "up":
      return `${x - a},${y + b} ${x + a},${y + b} ${x},${y}`;
    case "right":
      return `${x - b},${y - a} ${x - b},${y + a} ${x},${y}`;
    case "left":
      return `${x + b},${y - a} ${x + b},${y + a} ${x},${y}`;
  }
}

function layoutOrder(o: TnaOrder, dayX: (iso: string) => number, heightOf: (key: string) => number): OrderLayout {
  const leaves = leavesOf(o);
  const lanes: LaneBox[] = [];
  const cards: CardBox[] = [];
  const byKey = new Map<string, CardBox>();
  let top = 0;

  for (const ln of LANES) {
    const list = leaves
      .filter((s) => LANE_OF[s.health] === ln)
      .sort((a, b) => startOf(a).localeCompare(startOf(b)) || a.number.localeCompare(b.number, undefined, { numeric: true }));
    if (!list.length) continue;
    // First fit: a card goes on the first row of its lane where it does not overlap.
    const rows: Array<{ right: number; h: number; items: CardBox[] }> = [];
    for (const st of list) {
      const x = Math.max(2, dayX(startOf(st)) + 3);
      let row = rows.find((r) => r.right + GAP_X <= x);
      if (!row) rows.push((row = { right: -Infinity, h: 0, items: [] }));
      const box: CardBox = { st, lane: ln, x, y: 0, h: heightOf(`${o.id}:${st.key}`) };
      row.items.push(box);
      row.right = x + CARD_W;
      row.h = Math.max(row.h, box.h);
    }
    let y = top + LANE_PAD;
    for (const r of rows) {
      for (const b of r.items) {
        b.y = y;
        cards.push(b);
        byKey.set(b.st.key, b);
      }
      y += r.h + GAP_Y;
    }
    const height = Math.max(LANE_MIN, y - GAP_Y + LANE_PAD - top);
    lanes.push({ lane: ln, top, height, count: list.length });
    top += height;
  }

  // Dependencies: a stage timed after a group follows the group's last sub-stage.
  const kids = new Map<string, TnaStage[]>();
  for (const s of leaves) if (s.parent) kids.set(s.parent, [...(kids.get(s.parent) ?? []), s]);
  const links: LinkPath[] = [];
  for (const t of cards) {
    const preds = new Set<string>();
    for (const k of t.st.after) {
      if (byKey.has(k)) preds.add(k);
      else {
        const ks = kids.get(k);
        if (ks?.length) preds.add(ks.reduce((a, b) => (endOf(b) > endOf(a) ? b : a)).key);
      }
    }
    for (const pk of preds) {
      const p = byKey.get(pk);
      if (!p || p === t) continue;
      links.push({ key: `${pk}>${t.st.key}`, ...route(p, t), color: t.lane.color, dashed: !t.st.as && !t.st.ae });
    }
  }
  return { lanes, cards, links, height: top };
}

/* --------------------------------------------------------------------- board */

type Option = { id: string; name: string };
type Initial = { scope: TnaScope | null; buyer: string; merch: string; q: string };

export function TnaBoard({ data, buyers, merchandisers, initial }: { data: TnaData; buyers: Option[]; merchandisers: Option[]; initial: Initial }) {
  const { today } = data;

  /* filters */
  const [q, setQ] = useState(initial.q);
  const [buyer, setBuyer] = useState(initial.buyer);
  const [merch, setMerch] = useState(initial.merch);
  const [scope, setScope] = useState<TnaScope>(() => initial.scope ?? (data.orders.some((o) => o.scopes.includes("development")) ? "development" : "all"));

  const base = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.orders.filter(
      (o) =>
        (!buyer || o.buyer.id === buyer) &&
        (!merch || o.merchandiserId === merch) &&
        (!needle ||
          [o.code, o.name, o.style, o.ioNumber, o.color, o.season, o.buyer.name, o.buyer.code, o.location, o.merchandiser, ...o.stages.map((s) => s.name)]
            .join(" ")
            .toLowerCase()
            .includes(needle)),
    );
  }, [data.orders, buyer, merch, q]);
  const counts = useMemo(() => Object.fromEntries(TNA_SCOPES.map((t) => [t.value, base.filter((o) => o.scopes.includes(t.value)).length])) as Record<TnaScope, number>, [base]);
  const orders = useMemo(() => base.filter((o) => o.scopes.includes(scope)), [base, scope]);
  const stageCount = orders.reduce((n, o) => n + leavesOf(o).length, 0);

  // Keep the address bar in step, so a filtered board can be bookmarked or shared.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const put = (k: string, v: string) => (v ? p.set(k, v) : p.delete(k));
    put("scope", scope);
    put("buyer", buyer);
    put("merch", merch);
    put("q", q.trim());
    p.delete("view");
    const qs = p.toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, "", next);
  }, [scope, buyer, merch, q]);

  /* geometry */
  const scroller = useRef<HTMLDivElement>(null);
  const [pct, setPct] = useState(100);
  const [viewW, setViewW] = useState(0);
  const dayW = (BASE_DAY * pct) / 100;
  const leftW = !viewW ? 320 : viewW < 480 ? 156 : viewW < 720 ? 196 : 320;

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const span = useMemo(() => {
    let lo = today;
    let hi = today;
    for (const o of orders) {
      if (o.orderDate < lo) lo = o.orderDate;
      for (const st of o.stages) {
        for (const d of [st.ps, st.bs, st.as]) if (d && d < lo) lo = d;
        for (const d of [st.pe, st.be, st.ae]) if (d && d > hi) hi = d;
      }
    }
    lo = addDaysISO(lo, -3);
    if (diffDays(lo, hi) > 540) lo = addDaysISO(hi, -540);
    return { lo, hi };
  }, [orders, today]);

  const days = Math.max(diffDays(span.lo, span.hi) + 1 + Math.ceil((CARD_W + 48) / dayW), Math.ceil((viewW - leftW) / dayW) + 1);
  const timelineW = days * dayW;
  const dayX = useCallback((iso: string) => diffDays(span.lo, iso) * dayW, [span.lo, dayW]);

  /* card heights (cards grow when opened) */
  const [heights, setHeights] = useState<Record<string, number>>({});
  const ro = useRef<ResizeObserver | null>(null);
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    ro.current ??= new ResizeObserver((entries) =>
      setHeights((prev) => {
        let next = prev;
        for (const e of entries) {
          const node = e.target as HTMLElement;
          const k = node.dataset.card;
          const h = node.offsetHeight;
          if (!k || !h || prev[k] === h) continue;
          if (next === prev) next = { ...prev };
          next[k] = h;
        }
        return next;
      }),
    );
    const obs = ro.current;
    obs.observe(el);
    return () => obs.unobserve(el);
  }, []);
  useEffect(() => () => ro.current?.disconnect(), []);

  /* open / closed */
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [openCards, setOpenCards] = useState<Set<string>>(() => new Set());
  const [openNotes, setOpenNotes] = useState<Set<string>>(() => new Set());
  const allCollapsed = orders.length > 0 && orders.every((o) => collapsed.has(o.id));

  const layouts = useMemo(
    () => new Map(orders.filter((o) => !collapsed.has(o.id)).map((o) => [o.id, layoutOrder(o, dayX, (k) => heights[k] ?? CARD_H)])),
    [orders, collapsed, dayX, heights],
  );

  /* scrolling & zoom */
  const pending = useRef<((dayW: number, el: HTMLDivElement) => number) | null>(null);
  const zoomTo = (next: number) => {
    const el = scroller.current;
    if (el) {
      const centerDay = (el.scrollLeft + (el.clientWidth - leftW) / 2) / dayW;
      pending.current = (w, s) => centerDay * w - (s.clientWidth - leftW) / 2;
    }
    setPct(clamp(Math.round(next), MIN_PCT, MAX_PCT));
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && pending.current) {
      el.scrollLeft = Math.max(0, pending.current(dayW, el));
      pending.current = null;
    }
  }, [dayW, leftW]);

  const scrollToDay = useCallback(
    (iso: string, behavior: ScrollBehavior = "smooth") => {
      const el = scroller.current;
      if (el) el.scrollTo({ left: Math.max(0, diffDays(span.lo, iso) * dayW - (el.clientWidth - leftW) * 0.3), behavior });
    },
    [span.lo, dayW, leftW],
  );
  // Open where the work of the top order is: its earliest open stage, else today.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !viewW) return;
    opened.current = true;
    const first = orders[0];
    const open = first
      ? leavesOf(first)
          .filter((st) => !st.ae)
          .map(startOf)
      : [];
    const at = open.length ? open.reduce((a, b) => (b < a ? b : a)) : today;
    scrollToDay(at < today ? addDaysISO(at, -2) : today, "auto");
  }, [viewW, scrollToDay, today, orders]);

  const fit = () => {
    const el = scroller.current;
    if (!el) return;
    const want = (el.clientWidth - leftW - 32) / (diffDays(span.lo, span.hi) + 1 + CARD_W / BASE_DAY);
    pending.current = () => 0;
    setPct(clamp(Math.floor((want / BASE_DAY) * 100), MIN_PCT, MAX_PCT));
  };

  /* full screen: the board covers the app; the browser goes full screen too when it allows it */
  const [full, setFull] = useState(false);
  const browserFull = useRef(false);
  const toggleFull = () => {
    if (full) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      setFull(false);
      return;
    }
    setFull(true);
    document.documentElement.requestFullscreen?.().then(
      () => {
        browserFull.current = true;
      },
      () => {},
    );
  };
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement && browserFull.current) {
        browserFull.current = false;
        setFull(false);
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[role="dialog"][aria-modal="true"]')) setFull(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [full]);

  const [showMap, setShowMap] = useState(true);
  const [legend, setLegend] = useState(false);

  const download = () => {
    const blob = new Blob([`﻿${tnaCsv({ ...data, orders })}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `TNA-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearFilters = () => {
    setQ("");
    setBuyer("");
    setMerch("");
    setScope("all");
  };

  return (
    <div
      className={cn(
        "relative flex flex-col overflow-hidden bg-white/80 backdrop-blur-xl",
        full
          ? "fixed inset-0 z-50"
          : "h-[calc(100dvh-3.5rem-1.5rem)] min-h-[540px] rounded-[22px] border border-white/80 shadow-[0_20px_50px_-24px_rgb(16_24_40/0.35)] ring-1 ring-ink-900/5 md:h-[calc(100dvh-3.5rem-2.5rem)]",
      )}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-100/80 bg-white/70 px-3 py-2.5 md:px-4">
        <div className="flex items-center gap-2.5 pr-1">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 text-white shadow-[0_8px_16px_-8px_rgb(13_148_136/0.9)]">
            <CalendarClock className="size-[18px]" aria-hidden />
          </span>
          <h1 className="text-[17px] font-extrabold tracking-tight text-ink-900">TNA</h1>
        </div>
        <label className="relative min-w-[180px] flex-1 sm:max-w-[300px]">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search orders, styles, stages…"
            className="h-10 w-full rounded-xl border border-ink-200 bg-white/90 pr-8 pl-9 text-[13.5px] text-ink-900 shadow-sm transition placeholder:text-ink-400 hover:border-ink-300 focus:border-brand focus:ring-4 focus:ring-brand/10 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-700"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          )}
        </label>
        <Picker
          icon={Building2}
          label="Buyer"
          half
          value={buyer}
          onChange={setBuyer}
          options={[{ value: "", label: "All buyers" }, ...buyers.map((b) => ({ value: b.id, label: b.name }))]}
        />
        <Picker
          icon={UserRound}
          label="Merchandiser"
          half
          value={merch}
          onChange={setMerch}
          options={[{ value: "", label: "All merchandisers" }, ...merchandisers.map((m) => ({ value: m.id, label: m.name }))]}
        />
        <Picker
          icon={Layers}
          label="Orders"
          value={scope}
          onChange={(v) => setScope(v as TnaScope)}
          options={TNA_SCOPES.map((t) => ({ value: t.value, label: `${t.label} (${counts[t.value]})` }))}
        />
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-[13px] whitespace-nowrap text-ink-500 lg:inline">
            {plural(stageCount, "stage")} · {plural(orders.length, "order")}
          </span>
          <button
            type="button"
            onClick={download}
            disabled={!orders.length}
            title="Export to Excel (CSV)"
            aria-label="Export to Excel (CSV)"
            className="grid size-10 place-items-center rounded-xl border border-ink-200 bg-white/90 text-ink-600 shadow-sm transition hover:-translate-y-px hover:border-brand/40 hover:text-brand disabled:opacity-50"
          >
            <Download className="size-4" />
          </button>
        </div>
      </div>

      {/* Calendar */}
      <div ref={scroller} className="scroll-thin relative min-h-0 flex-1 overflow-auto overscroll-contain">
        <div className="relative flex min-h-full flex-col" style={{ width: leftW + timelineW }}>
          <CalendarHeader lo={span.lo} days={days} dayW={dayW} leftW={leftW} today={today} />

          <div data-tna-body className="relative flex flex-1 flex-col">
            <GridLayer lo={span.lo} dayW={dayW} leftW={leftW} width={timelineW} todayX={dayX(today)} />

            {orders.map((o) => (
              <OrderBlock
                key={o.id}
                o={o}
                layout={layouts.get(o.id) ?? null}
                leftW={leftW}
                width={timelineW}
                dayX={dayX}
                dayW={dayW}
                onToggle={() => flip(setCollapsed, o.id)}
                notesOpen={openNotes.has(o.id)}
                onToggleNotes={() => flip(setOpenNotes, o.id)}
                openCards={openCards}
                onToggleCard={(k) => flip(setOpenCards, k)}
                measure={measure}
              />
            ))}

            {orders.length === 0 && (
              <div className="flex">
                <div className="sticky left-0 z-20 shrink-0 border-r border-ink-200 bg-white" style={{ width: leftW }} />
                <div className="sticky z-[2] flex flex-col items-center px-6 py-16 text-center" style={{ left: leftW, width: Math.max(260, viewW - leftW) }}>
                  <span className="grid size-14 place-items-center rounded-2xl bg-teal-50 text-teal-600 ring-1 ring-teal-100">
                    <CalendarClock className="size-7" aria-hidden />
                  </span>
                  <p className="mt-3 text-base font-bold text-ink-900">No sample orders here</p>
                  <p className="mt-1 max-w-sm text-sm text-ink-500">
                    {data.orders.length ? "Nothing matches these filters." : "When merchandisers create sample orders, their TNA appears here automatically."}
                  </p>
                  {data.orders.length > 0 && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-dark"
                    >
                      Show all orders
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* the left column runs to the bottom; room for the floating controls */}
            <div className="flex flex-1">
              <div className="sticky left-0 z-20 shrink-0 border-r border-ink-200 bg-white" style={{ width: leftW, minHeight: 96 }} />
            </div>
          </div>
        </div>
      </div>

      {/* Floating controls */}
      <div className="absolute bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-0.5 rounded-2xl border border-white/80 bg-white/85 p-1.5 text-[13px] font-semibold text-ink-700 shadow-[0_16px_40px_-16px_rgb(16_24_40/0.45)] ring-1 ring-ink-900/5 backdrop-blur-xl">
        <ToolButton label="Zoom out" onClick={() => zoomTo(pct / 1.2)} disabled={pct <= MIN_PCT} icon={Minus} iconOnly />
        <span className="w-12 text-center tabular-nums" aria-live="polite">
          {pct}%
        </span>
        <ToolButton label="Zoom in" onClick={() => zoomTo(pct * 1.2)} disabled={pct >= MAX_PCT} icon={Plus} iconOnly />
        <span className="mx-1 h-6 w-px bg-ink-200" aria-hidden />
        <ToolButton label="Fit" onClick={fit} icon={MoveHorizontal} />
        <ToolButton label="Today" onClick={() => scrollToDay(today)} icon={Crosshair} />
        <ToolButton label="Map" onClick={() => setShowMap((v) => !v)} active={showMap} icon={MapIcon} className="max-sm:hidden" />
        <ToolButton
          label={allCollapsed ? "Expand all" : "Collapse all"}
          onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(orders.map((o) => o.id)))}
          icon={allCollapsed ? ChevronsUpDown : ChevronsDownUp}
        />
        <ToolButton label={full ? "Exit full screen" : "Full screen"} onClick={toggleFull} active={full} icon={full ? Minimize2 : Maximize2} />
        <ToolButton label="Legend" onClick={() => setLegend((v) => !v)} active={legend} icon={Info} iconOnly className="sm:hidden" />
      </div>

      <div className="absolute bottom-4 left-4 z-40 max-sm:right-4">
        {legend && <Legend onClose={() => setLegend(false)} />}
        <button
          type="button"
          onClick={() => setLegend((v) => !v)}
          aria-expanded={legend}
          className="hidden rounded-xl border border-white/80 bg-white/85 px-3.5 py-2 text-[13px] font-semibold text-ink-700 shadow-[0_12px_30px_-14px_rgb(16_24_40/0.45)] ring-1 ring-ink-900/5 backdrop-blur-xl transition hover:-translate-y-px hover:text-ink-900 sm:block"
        >
          Legend
        </button>
      </div>

      {showMap && orders.length > 0 && <Minimap scroller={scroller} orders={orders} layouts={layouts} leftW={leftW} width={timelineW} dayX={dayX} dayW={dayW} />}
    </div>
  );
}

function flip(set: Dispatch<SetStateAction<Set<string>>>, id: string) {
  set((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
}

/* ------------------------------------------------------------------ toolbar */

function Picker({
  icon: Icon,
  label,
  value,
  onChange,
  options,
  half,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
  /** On phones: half the toolbar row (buyer and merchandiser sit side by side); otherwise fills what is left. */
  half?: boolean;
}) {
  return (
    <label className={cn("relative max-sm:min-w-0", half ? "max-sm:grow max-sm:basis-[calc(50%-4px)]" : "max-sm:flex-1")}>
      <span className="sr-only">{label}</span>
      <Icon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 cursor-pointer appearance-none truncate max-sm:w-full sm:max-w-[230px] rounded-xl border border-ink-200 bg-white/90 pr-9 pl-9 text-[13.5px] font-medium text-ink-800 shadow-sm transition hover:border-ink-300 focus:border-brand focus:ring-4 focus:ring-brand/10 focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
    </label>
  );
}

function ToolButton({
  label,
  icon: Icon,
  onClick,
  disabled,
  active,
  iconOnly,
  className,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  iconOnly?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 whitespace-nowrap transition-all duration-150 active:scale-95 disabled:opacity-40",
        active ? "bg-brand/10 text-brand" : "hover:bg-ink-100 hover:text-ink-900",
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {!iconOnly && <span className="max-md:hidden">{label}</span>}
    </button>
  );
}

function Legend({ onClose }: { onClose: () => void }) {
  return (
    <div className="mb-2 w-[300px] max-w-[calc(100vw-2rem)] rounded-2xl border border-white/80 bg-white/95 p-4 text-[12px] text-ink-600 shadow-[0_24px_48px_-16px_rgb(16_24_40/0.4)] ring-1 ring-ink-900/5 backdrop-blur-xl">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[13px] font-bold text-ink-900">Legend</p>
        <button type="button" onClick={onClose} className="grid size-6 place-items-center rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label="Close legend">
          <X className="size-3.5" />
        </button>
      </div>
      <ul className="space-y-1.5">
        {LANES.map((l) => (
          <li key={l.key} className="flex items-start gap-2">
            <span className="mt-0.5 h-3.5 w-1.5 shrink-0 rounded-full" style={{ background: l.color }} aria-hidden />
            <span>
              <b className="font-semibold" style={{ color: l.color }}>
                {l.label}
              </b>{" "}
              · {l.hint}
            </span>
          </li>
        ))}
      </ul>
      <ul className="mt-3 space-y-1.5 border-t border-ink-100 pt-3">
        <li className="flex items-center gap-2">
          <svg width="26" height="10" aria-hidden>
            <path d="M1,5 H20" stroke="#0d9488" strokeWidth="1.75" />
            <polygon points="18,1 18,9 25,5" fill="#0d9488" />
          </svg>
          Stage timed after another
        </li>
        <li className="flex items-center gap-2">
          <svg width="26" height="10" aria-hidden>
            <path d="M1,5 H20" stroke="#64748b" strokeWidth="1.75" strokeDasharray="4 3" />
            <polygon points="18,1 18,9 25,5" fill="#64748b" />
          </svg>
          Next stage not started yet
        </li>
        <li className="flex items-center gap-2">
          <span className="ml-3 h-3.5 w-0.5 bg-rose-500" aria-hidden />
          <span className="ml-2.5">Today</span>
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3.5 w-[26px] rounded-sm bg-ink-100" aria-hidden />
          Weekend
        </li>
        <li className="flex items-center gap-2">
          <span className="w-[26px] text-center text-[11px] font-semibold text-rose-600">Why</span>
          Open a late card for delay reasons &amp; remarks
        </li>
      </ul>
    </div>
  );
}

/* ----------------------------------------------------------------- calendar */

function CalendarHeader({ lo, days, dayW, leftW, today }: { lo: string; days: number; dayW: number; leftW: number; today: string }) {
  const { months, list } = useMemo(() => {
    const list = Array.from({ length: days }, (_, i) => isoToDate(addDaysISO(lo, i))!);
    const months: Array<{ i: number; n: number; m: number; y: number }> = [];
    list.forEach((d, i) => {
      const last = months[months.length - 1];
      if (last && last.m === d.getUTCMonth() && last.y === d.getUTCFullYear()) last.n++;
      else months.push({ i, n: 1, m: d.getUTCMonth(), y: d.getUTCFullYear() });
    });
    return { months, list };
  }, [lo, days]);
  const small = dayW < 22;

  return (
    <div className="sticky top-0 z-30 flex shrink-0" style={{ height: HEAD_H }}>
      <div className="sticky left-0 z-40 flex shrink-0 items-center bg-[#1e293b] px-5 text-[13px] font-extrabold tracking-wide text-white uppercase" style={{ width: leftW }}>
        Order / Status
      </div>
      <div className="relative bg-white" style={{ width: days * dayW }}>
        {months.map((m) => {
          const w = m.n * dayW;
          return (
            <div
              key={`${m.y}-${m.m}`}
              className="absolute top-0 flex items-center overflow-clip border-r border-white/30 text-[12.5px] font-bold text-white"
              style={{ left: m.i * dayW, width: w, height: MONTH_H, background: MONTH_COLORS[m.m] }}
            >
              <span className="sticky truncate px-3" style={{ left: leftW }}>
                {w < 110 ? MONTHS[m.m]!.slice(0, 3) : `${MONTHS[m.m]} ${m.y}`}
              </span>
            </div>
          );
        })}
        <div className="absolute inset-x-0 border-b border-ink-200" style={{ top: MONTH_H, height: DAY_H }}>
          {list.map((d, i) => {
            const wd = d.getUTCDay();
            const weekend = wd === 0 || wd === 6;
            const isToday = addDaysISO(lo, i) === today;
            const show = dayW >= 15 || wd === 1;
            return (
              <div
                key={i}
                className={cn(
                  "absolute inset-y-0 grid place-items-center tabular-nums",
                  small ? "text-[10px]" : "text-[12px]",
                  weekend ? "bg-ink-50 text-ink-400" : "text-ink-700",
                )}
                style={{ left: i * dayW, width: dayW }}
              >
                {isToday ? (
                  <span
                    className="relative z-10 grid size-6 place-items-center rounded-full bg-rose-600 text-[11px] font-bold text-white shadow-[0_4px_10px_-3px_rgb(225_29_72/0.7)]"
                    title="Today"
                  >
                    {d.getUTCDate()}
                  </span>
                ) : show ? (
                  d.getUTCDate()
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Day lines, weekend shading and the today line behind every row. */
function GridLayer({ lo, dayW, leftW, width, todayX }: { lo: string; dayW: number; leftW: number; width: number; todayX: number }) {
  const satOffset = ((6 - isoToDate(lo)!.getUTCDay() + 7) % 7) * dayW;
  const lines = dayW >= 12;
  const images = [`linear-gradient(to right, rgba(100,116,139,0.07) ${2 * dayW}px, transparent ${2 * dayW}px)`];
  const sizes = [`${7 * dayW}px 100%`];
  const positions = [`${satOffset}px 0`];
  if (lines) {
    images.push("linear-gradient(to right, rgba(148,163,184,0.2) 1px, transparent 1px)");
    sizes.push(`${dayW}px 100%`);
    positions.push("0 0");
  }
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-y-0 z-[1]"
      style={{ left: leftW, width, backgroundImage: images.join(","), backgroundSize: sizes.join(","), backgroundPosition: positions.join(",") }}
    >
      <div className="absolute inset-y-0 w-0.5 bg-rose-500/80" style={{ left: todayX + dayW / 2 - 1 }} />
    </div>
  );
}

/* -------------------------------------------------------------------- order */

function OrderBlock({
  o,
  layout,
  leftW,
  width,
  dayX,
  dayW,
  onToggle,
  notesOpen,
  onToggleNotes,
  openCards,
  onToggleCard,
  measure,
}: {
  o: TnaOrder;
  layout: OrderLayout | null;
  leftW: number;
  width: number;
  dayX: (iso: string) => number;
  dayW: number;
  onToggle: () => void;
  notesOpen: boolean;
  onToggleNotes: () => void;
  openCards: Set<string>;
  onToggleCard: (key: string) => void;
  measure: (el: HTMLDivElement | null) => (() => void) | undefined;
}) {
  const expanded = !!layout;
  const leaves = leavesOf(o);
  const late = leaves.filter((s) => s.health === "overdue" || s.health === "done_delayed").length;
  const warn = leaves.filter((s) => s.health === "due_soon" || s.health === "due_today").length;
  const lastEnd = leaves.reduce<string | null>((a, s) => (!a || endOf(s) > a ? endOf(s) : a), null);

  return (
    <section data-order={o.id} className="border-b-2 border-ink-200/80">
      {/* Order row */}
      <div className="flex bg-ink-50/50" style={{ minHeight: ORDER_H }}>
        <div className="@container sticky left-0 z-20 shrink-0 border-r border-ink-200 bg-[#f6f8fc] px-3 py-2.5" style={{ width: leftW }}>
          <div className="flex items-start gap-1.5">
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={expanded}
              aria-label={expanded ? `Hide stages of ${o.code}` : `Show stages of ${o.code}`}
              className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md text-ink-700 transition hover:bg-ink-200/70"
            >
              <Play className={cn("size-3 fill-current transition-transform duration-200", expanded && "rotate-90")} />
            </button>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={onToggle}
                className="block w-full truncate text-left text-[14px] font-bold text-ink-900 hover:text-brand"
                title={`${o.code} · ${o.name}`}
              >
                <span className="font-mono">{o.code}</span>
                <span className="hidden @min-[250px]:inline"> · {o.style || o.name}</span>
              </button>
              <p className="truncate text-[11.5px] text-ink-500">
                {o.quantity} pcs · {o.buyer.name} · {o.done}/{o.total} done
                {late > 0 && <b className="font-semibold text-rose-600"> · {late} late</b>}
                {warn > 0 && <b className="font-semibold text-amber-600"> · {plural(warn, "warning")}</b>}
              </p>
            </div>
          </div>
          {expanded && <OrderSummary o={o} late={late} notesOpen={notesOpen} onToggleNotes={onToggleNotes} />}
        </div>
        <div className="relative z-[2]" style={{ width }}>
          {leaves.map((st) => {
            const s = startOf(st);
            const e = endOf(st);
            return (
              <span
                key={st.key}
                className="absolute h-2.5 rounded-[3px] ring-1 ring-white"
                style={{ left: dayX(s), width: Math.max(dayW * 0.6, (diffDays(s, e) + 1) * dayW), top: 26, background: LANE_OF[st.health].color }}
                title={`${st.number} ${st.name} · ${chipText(st)}`}
              />
            );
          })}
          {o.slip > 0 && lastEnd && (
            <span className="absolute font-mono text-[11px] font-bold text-rose-600" style={{ left: dayX(lastEnd) + dayW + 6, top: 22 }}>
              +{o.slip}d
            </span>
          )}
        </div>
      </div>

      {/* Status lanes with the stage cards */}
      {layout && (
        <div className="relative" style={{ height: layout.height }}>
          {layout.lanes.map((l) => (
            <div key={l.lane.key} className="absolute inset-x-0 flex" style={{ top: l.top, height: l.height }}>
              <div
                className="sticky left-0 z-20 shrink-0 border-t border-r border-ink-200/70 pr-3 pl-5"
                style={{ width: leftW, backgroundColor: "#fff", backgroundImage: `linear-gradient(${l.lane.tint}, ${l.lane.tint})`, boxShadow: `inset 4px 0 0 ${l.lane.color}` }}
                title={l.lane.hint}
              >
                <div className="sticky flex items-center gap-2.5 py-[25px]" style={{ top: HEAD_H }}>
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: l.lane.color }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold" style={{ color: l.lane.color }}>
                    {l.lane.label}
                  </span>
                  <span className="grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[11.5px] font-bold text-white" style={{ background: l.lane.color }}>
                    {l.count}
                  </span>
                </div>
              </div>
              <div className="border-t border-ink-200/60" style={{ width, background: l.lane.tint }} />
            </div>
          ))}
          <div className="pointer-events-none absolute top-0 z-10" style={{ left: leftW, width, height: layout.height }}>
            <svg className="absolute inset-0 overflow-visible" width={width} height={layout.height} aria-hidden>
              {layout.links.map((ln) => (
                <g key={ln.key} opacity={0.75}>
                  <path d={ln.d} fill="none" stroke={ln.color} strokeWidth={1.75} strokeDasharray={ln.dashed ? "5 4" : undefined} />
                  <polygon points={arrow(ln.tip, ln.dir)} fill={ln.color} />
                </g>
              ))}
            </svg>
            {layout.cards.map((c) => {
              const k = `${o.id}:${c.st.key}`;
              return <StageCard key={k} id={k} o={o} c={c} open={openCards.has(k)} onToggle={() => onToggleCard(k)} measure={measure} />;
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function Fact({ label, children, tone }: { label: string; children: ReactNode; tone?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-medium text-ink-400">{label}</dt>
      <dd className={cn("font-mono text-[11px] leading-snug", tone ?? "text-ink-800")}>{children}</dd>
    </div>
  );
}

function OrderSummary({ o, late, notesOpen, onToggleNotes }: { o: TnaOrder; late: number; notesOpen: boolean; onToggleNotes: () => void }) {
  const leaves = leavesOf(o);
  const delays = leaves.flatMap((st) => st.delays.map((d) => ({ st, d })));
  const remarks = leaves.flatMap((st) => st.remarks.map((r) => ({ st, r })));
  const delayed = late > 0 || o.slip > 0 || o.delayDays > 0;
  const notes = delays.length + remarks.length;

  return (
    <div className="mt-2 space-y-2 text-[11.5px] @min-[250px]:pl-[30px]">
      <p className="truncate text-ink-600" title={o.name}>
        {o.name} · <span className="font-semibold text-ink-800">{o.merchandiser || "No merchandiser"}</span>
      </p>
      <dl className="grid grid-cols-1 gap-1.5 @min-[250px]:grid-cols-2">
        <Fact label="Original finish">{o.baselineFinish ? formatDateShort(o.baselineFinish) : "—"}</Fact>
        <Fact label="Current finish" tone={o.slip > 0 ? "font-bold text-rose-600" : undefined}>
          {o.plannedFinish ? formatDateShort(o.plannedFinish) : "—"}
          {o.slip > 0 && ` (+${o.slip}d)`}
        </Fact>
      </dl>
      {(delayed || notes > 0) && (
        <button
          type="button"
          onClick={onToggleNotes}
          aria-expanded={notesOpen}
          className={cn(
            "flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left font-semibold ring-1 transition-colors",
            delayed ? "bg-rose-50 text-rose-700 ring-rose-100 hover:bg-rose-100/70" : "bg-white text-ink-700 ring-ink-200 hover:bg-ink-50",
          )}
        >
          {delayed ? <AlarmClock className="size-3.5 shrink-0" aria-hidden /> : <MessageSquareText className="size-3.5 shrink-0" aria-hidden />}
          <span className="min-w-0 flex-1 truncate">
            {delayed ? (
              <>
                Delays<span className="hidden @min-[250px]:inline"> &amp; remarks</span>
              </>
            ) : (
              "Remarks"
            )}
          </span>
          {notes > 0 && <span className="rounded-full bg-white px-1.5 font-mono text-[10.5px] ring-1 ring-current/20">{notes}</span>}
          <ChevronDown className={cn("size-3.5 shrink-0 transition-transform duration-200", notesOpen && "rotate-180")} aria-hidden />
        </button>
      )}
      {notesOpen && (
        <div className="space-y-1.5">
          {delays.length === 0 && delayed && (
            <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-amber-800 ring-1 ring-amber-100">No delay reason recorded yet. Ask the merchandiser.</p>
          )}
          {delays.map(({ st, d }, i) => (
            <div key={`d${i}`} className="rounded-lg bg-rose-50 px-2 py-1.5 text-rose-900 ring-1 ring-rose-100">
              <p className="font-semibold">
                <span className="font-mono">+{d.days}d</span> · {st.name}
              </p>
              <p className="leading-snug break-words">{d.reason}</p>
              <p className="text-[10.5px] text-rose-700/70">
                {d.byName} · {formatDateShort(d.at)}
              </p>
            </div>
          ))}
          {remarks.map(({ st, r }, i) => (
            <div key={`r${i}`} className="rounded-lg bg-white px-2 py-1.5 text-ink-700 ring-1 ring-ink-200/70">
              <p className="text-[10.5px] font-semibold text-ink-500">{st.name}</p>
              <p className="leading-snug break-words italic">“{r.text}”</p>
              <p className="text-[10.5px] text-ink-400">
                {r.byName} · {formatDateShort(r.at)}
              </p>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
        <AskMerchandiserButton orderId={o.id} orderCode={o.code} orderName={o.name} merchandiserName={o.merchandiser || null} label="Ask" size="xs" variant="secondary" />
        <Link
          href={`/sample-orders/${o.id}`}
          className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[12px] font-semibold text-brand transition-colors hover:bg-brand/10"
        >
          Open order <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- cards */

function StageCard({
  id,
  o,
  c,
  open,
  onToggle,
  measure,
}: {
  id: string;
  o: TnaOrder;
  c: CardBox;
  open: boolean;
  onToggle: () => void;
  measure: (el: HTMLDivElement | null) => (() => void) | undefined;
}) {
  const { st, lane: ln } = c;
  const start = startOf(st);
  const end = endOf(st);
  const lateish = isLateish(st);
  const notes = st.delays.length + st.remarks.length + st.queries.length;
  const expandable = lateish || notes > 0;

  return (
    <div
      ref={measure}
      data-card={id}
      className={cn(
        "pointer-events-auto absolute rounded-[14px] bg-white transition-shadow duration-200 hover:z-[1] hover:shadow-[0_18px_36px_-14px_rgb(16_24_40/0.4)]",
        open ? "z-[2] shadow-[0_22px_44px_-16px_rgb(16_24_40/0.45)]" : "shadow-[0_8px_20px_-12px_rgb(16_24_40/0.35)]",
      )}
      style={{ left: c.x, top: c.y, width: CARD_W, border: `1.5px solid ${ln.color}`, borderBottomWidth: 3.5 }}
    >
      <div className="flex items-start gap-2.5 px-3.5 pt-3">
        <span className="grid h-7 min-w-7 shrink-0 place-items-center rounded-lg px-1.5 text-[12.5px] font-bold text-white" style={{ background: ln.color }}>
          {st.number || "•"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14.5px] leading-5 font-bold text-ink-900" title={st.name}>
            {st.name}
          </p>
          <p className="truncate text-[12px] leading-5 text-ink-500">
            {formatDateShort(start)} → {formatDateShort(end)} · {Math.max(1, diffDays(start, end) + 1)}d
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 px-3.5 pt-2.5 pb-3">
        <span
          className="inline-flex min-w-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap"
          style={{ color: ln.color, borderColor: alpha(ln.color, 0.35), background: ln.tint }}
        >
          <span className="size-1.5 shrink-0 rounded-full" style={{ background: ln.color }} aria-hidden />
          <span className="truncate">{chipText(st)}</span>
        </span>
        <span className="ml-auto" />
        {expandable && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className={cn(
              "inline-flex h-7 shrink-0 items-center gap-0.5 rounded-full px-2 text-[11.5px] font-semibold transition-colors",
              lateish ? "text-rose-600 hover:bg-rose-50" : "text-ink-600 hover:bg-ink-100",
            )}
          >
            {lateish ? "Why late" : "Notes"}
            {notes > 0 && <span className="ml-0.5 rounded-full bg-current/10 px-1.5 font-mono text-[10px]">{notes}</span>}
            <ChevronDown className={cn("size-3.5 transition-transform duration-200", open && "rotate-180")} aria-hidden />
          </button>
        )}
        <Link
          href={`/sample-orders/${o.id}#stage-${st.key}`}
          className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-full bg-brand px-2.5 text-[12px] font-bold text-white shadow-[0_6px_14px_-6px_rgb(21_94_239/0.8)] transition hover:-translate-y-px hover:bg-brand-dark"
        >
          Open <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      {open && <StageDetails o={o} st={st} lateish={lateish} />}
    </div>
  );
}

function StageDetails({ o, st, lateish }: { o: TnaOrder; st: TnaStage; lateish: boolean }) {
  const moved = st.ps !== st.bs || st.pe !== st.be;
  const range = (a: string | null, b: string | null, open = "open") => (
    <>
      {a ? formatDateShort(a) : "—"}
      <br />→ {b ? formatDateShort(b) : open}
    </>
  );
  return (
    <div className="space-y-2.5 rounded-b-[12px] border-t border-ink-100 bg-ink-50/70 px-3.5 py-3 text-[11.5px] leading-snug">
      <dl className="grid grid-cols-3 gap-2">
        <Fact label="Original plan">{range(st.bs, st.be)}</Fact>
        <Fact label="Current plan" tone={moved ? "text-orange-700" : "text-ink-400"}>
          {moved ? range(st.ps, st.pe) : "Unchanged"}
        </Fact>
        <Fact label="Actual" tone={st.ae ? "text-ink-900" : st.as ? "text-sky-700" : "text-ink-400"}>
          {st.as || st.ae ? range(st.as, st.ae) : "Not started"}
        </Fact>
      </dl>
      {st.shiftDays > 0 && !st.ae && <p className="text-ink-500">Pushed {st.shiftDays}d by delays in earlier stages.</p>}

      {(lateish || st.delays.length > 0) && (
        <div>
          <p className="mb-1 flex items-center gap-1 text-[10.5px] font-bold tracking-wide text-rose-700 uppercase">
            <AlarmClock className="size-3" aria-hidden /> Delay reasons
          </p>
          {st.delays.length ? (
            <ul className="space-y-1">
              {st.delays.map((d, i) => (
                <li key={i} className="rounded-lg bg-rose-50 px-2 py-1.5 text-rose-900 ring-1 ring-rose-100">
                  <b className="font-mono">+{d.days}d</b> · <span className="break-words">{d.reason}</span>
                  <span className="block text-[10.5px] text-rose-700/70">
                    {d.byName} · {formatDateShort(d.at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-amber-800 ring-1 ring-amber-100">
              {st.health === "overdue" ? "No reason recorded yet. The merchandiser records one before marking it done." : "No reason recorded on this stage itself."}
            </p>
          )}
        </div>
      )}

      {st.remarks.length > 0 && (
        <div>
          <p className="mb-1 flex items-center gap-1 text-[10.5px] font-bold tracking-wide text-ink-500 uppercase">
            <MessageSquareText className="size-3" aria-hidden /> Remarks
          </p>
          <ul className="space-y-1">
            {st.remarks.map((r, i) => (
              <li key={i} className="rounded-lg bg-white px-2 py-1.5 text-ink-700 ring-1 ring-ink-200/70">
                <span className="break-words italic">“{r.text}”</span>
                <span className="block text-[10.5px] text-ink-400">
                  {r.byName} · {formatDateShort(r.at)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {st.queries.length > 0 && (
        <div>
          <p className="mb-1 flex items-center gap-1 text-[10.5px] font-bold tracking-wide text-violet-700 uppercase">
            <Mail className="size-3" aria-hidden /> Questions sent
          </p>
          <ul className="space-y-1">
            {st.queries.map((qq, i) => (
              <li key={i} className="rounded-lg bg-violet-50 px-2 py-1.5 text-violet-900 ring-1 ring-violet-100">
                <span className="font-semibold break-words">{qq.subject}</span>
                <span className="block text-[10.5px] text-violet-700/70">
                  {qq.byName} → {qq.toName || "merchandiser"} · {formatDateShort(qq.at)}
                  {qq.status !== "sent" ? ` · email not sent${qq.error ? `: ${qq.error}` : ""}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <AskMerchandiserButton
        orderId={o.id}
        orderCode={o.code}
        orderName={o.name}
        stageKey={st.key}
        stageName={st.name}
        merchandiserName={o.merchandiser || null}
        label="Ask about this stage"
        size="xs"
        variant="secondary"
      />
    </div>
  );
}

/* ------------------------------------------------------------------ minimap */

function Minimap({
  scroller,
  orders,
  layouts,
  leftW,
  width,
  dayX,
  dayW,
}: {
  scroller: RefObject<HTMLDivElement | null>;
  orders: TnaOrder[];
  layouts: Map<string, OrderLayout>;
  leftW: number;
  width: number;
  dayX: (iso: string) => number;
  dayW: number;
}) {
  const W = 240;
  const H = 140;
  const [m, setM] = useState({ l: 0, t: 0, w: 1, h: 1, ch: 1, blocks: [] as Array<{ id: string; top: number; head: number }> });

  useEffect(() => {
    const el = scroller.current;
    const body = el?.querySelector<HTMLElement>("[data-tna-body]");
    if (!el || !body) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      const blocks = [...body.querySelectorAll<HTMLElement>("[data-order]")].map((b) => ({
        id: b.dataset.order ?? "",
        top: b.offsetTop,
        head: (b.firstElementChild as HTMLElement | null)?.offsetHeight ?? ORDER_H,
      }));
      setM({ l: el.scrollLeft, t: el.scrollTop, w: el.clientWidth - leftW, h: el.clientHeight - HEAD_H, ch: Math.max(1, body.offsetHeight), blocks });
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    schedule();
    el.addEventListener("scroll", schedule, { passive: true });
    const obs = new ResizeObserver(schedule);
    obs.observe(el);
    obs.observe(body);
    return () => {
      el.removeEventListener("scroll", schedule);
      obs.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [scroller, leftW]);

  const sx = W / Math.max(1, width);
  const sy = H / m.ch;
  const byId = new Map(orders.map((o) => [o.id, o]));

  const jump = (e: ReactPointerEvent<SVGSVGElement>) => {
    const el = scroller.current;
    if (!el) return;
    const r = e.currentTarget.getBoundingClientRect();
    el.scrollTo({ left: ((e.clientX - r.left) / r.width) * width - m.w / 2, top: ((e.clientY - r.top) / r.height) * m.ch - m.h / 2 });
  };

  return (
    <div
      className="absolute right-4 bottom-4 z-40 overflow-hidden rounded-xl border border-white/80 bg-white/90 shadow-[0_16px_40px_-16px_rgb(16_24_40/0.45)] ring-1 ring-ink-900/5 backdrop-blur-xl max-lg:hidden"
      style={{ width: W, height: H }}
    >
      <svg
        width={W}
        height={H}
        className="cursor-pointer touch-none"
        role="img"
        aria-label="Map of the whole board. Click to jump there."
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          jump(e);
        }}
        onPointerMove={(e) => {
          if (e.buttons) jump(e);
        }}
      >
        {m.blocks.map((b) => {
          const o = byId.get(b.id);
          if (!o) return null;
          const lay = layouts.get(b.id);
          return (
            <g key={b.id}>
              <rect x={0} y={b.top * sy} width={W} height={Math.max(1, b.head * sy)} fill="#eef2f8" />
              {!lay &&
                leavesOf(o).map((st) => (
                  <rect
                    key={st.key}
                    x={dayX(startOf(st)) * sx}
                    y={(b.top + b.head / 2) * sy - 1.5}
                    width={Math.max(1.5, (diffDays(startOf(st), endOf(st)) + 1) * dayW * sx)}
                    height={3}
                    fill={LANE_OF[st.health].color}
                  />
                ))}
              {lay?.cards.map((c) => (
                <rect
                  key={c.st.key}
                  x={c.x * sx}
                  y={(b.top + b.head + c.y) * sy}
                  width={Math.max(2, CARD_W * sx)}
                  height={Math.max(2, c.h * sy)}
                  rx={1}
                  fill={c.lane.color}
                  opacity={0.85}
                />
              ))}
            </g>
          );
        })}
        <rect x={m.l * sx} y={m.t * sy} width={Math.max(4, m.w * sx)} height={Math.max(4, m.h * sy)} rx={3} fill="rgba(37,99,235,0.12)" stroke="#2563eb" strokeWidth={1.5} />
      </svg>
    </div>
  );
}
