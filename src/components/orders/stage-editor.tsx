"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { CalendarRange, GripVertical, Info, Link2, Lock, Plus, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { CONFIRMATION_STAGE, FABRIC_TYPES, STAGE_DEF, STAGE_LIBRARY, type FabricType } from "@/lib/domain";
import { cn, formatDateShort } from "@/lib/format";
import { SelectMenu } from "@/components/ui/select-menu";
import { defaultStageConfig, insertStage, isGroup, moveStage, newCustomStage, normalizeStages, planDates, removeStage, reorderStages, type StageConfig } from "@/lib/stages";

/** A stage row in the editor. `lock` explains why a stage with progress cannot be removed (edit mode). */
export type EditorStage = StageConfig & { lock?: string | null; delayDays?: number };

function rangeHint(s: EditorStage, fabricType: FabricType): string {
  const def = STAGE_DEF[s.key];
  if (!def) return "Custom stage";
  if (def.fabric) {
    const f = FABRIC_TYPES[fabricType];
    return `${f.min}–${f.max} days (${f.label.toLowerCase()})`;
  }
  return def.min === def.max ? `${def.max} day${def.max === 1 ? "" : "s"}` : `${def.min}–${def.max} days`;
}

function numbering(stages: EditorStage[]) {
  const out = new Map<string, string>();
  let top = 0;
  let sub = 0;
  for (const s of stages) {
    if (s.parent) out.set(s.key, `${out.get(s.parent) ?? top}.${++sub}`);
    else {
      out.set(s.key, String(++top));
      sub = 0;
    }
  }
  return out;
}

/** Puts a removed library stage back where it sits in the library, and re-links the stages that follow it. */
function addBack(stages: EditorStage[], key: string, fabricType: FabricType): EditorStage[] {
  const def = STAGE_DEF[key];
  if (!def) return stages;
  const libIdx = STAGE_LIBRARY.findIndex((d) => d.key === key);
  const present = new Set(stages.map((s) => s.key));
  let at = 0;
  for (let j = libIdx - 1; j >= 0; j--) {
    const prev = STAGE_LIBRARY[j]!;
    if (!present.has(prev.key)) continue;
    at = stages.findIndex((s) => s.key === prev.key) + 1;
    // A top-level stage goes after the whole block of the stage before it.
    if (!def.parent) while (stages[at]?.parent) at++;
    break;
  }
  const fabric = FABRIC_TYPES[fabricType];
  const stage: EditorStage = {
    key: def.key,
    name: def.name,
    parent: def.parent ?? null,
    role: def.role ?? null,
    after: [...def.after],
    days: def.fabric ? fabric.max : def.max,
    minDays: def.fabric ? fabric.min : def.min,
    lock: null,
  };
  const next = [...stages.slice(0, at), stage, ...stages.slice(at)];
  // Library stages timed from this one get their library links back.
  const relinked = next.map((s) => (STAGE_DEF[s.key]?.after.includes(key) ? { ...s, after: [...STAGE_DEF[s.key]!.after] } : s));
  return normalizeStages(relinked);
}

/* ------------------------------------------------------------ drag and drop */

type Drag = {
  key: string;
  /** Rows that travel with the grabbed stage (its sub-stages too). */
  rows: string[];
  /** The sibling blocks in their current order (row keys per block). */
  blocks: string[][];
  from: number;
  to: number;
  /** Pointer travel in page pixels (follows auto-scroll too). */
  dy: number;
  /** Height of the grabbed block plus the gap below it. */
  size: number;
};

const EDGE = 96;
const GAP = 6;

/**
 * Pointer-based reordering (mouse, pen and touch): grab a handle, the other rows slide apart, drop to place.
 * The page scrolls by itself near the top and bottom edges. Order is committed once, on drop.
 */
function useStageDrag(stages: EditorStage[], onChange: (next: EditorStage[]) => void, list: RefObject<HTMLOListElement | null>) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const geo = useRef<{ mids: number[]; center: number; startY: number; pointerY: number } | null>(null);
  const current = useRef<Drag | null>(null);
  const settle = useRef<{ rows: string[]; top: number } | null>(null);
  const latest = useRef({ stages, onChange });
  useEffect(() => {
    latest.current = { stages, onChange };
  });

  const row = (k: string) => list.current?.querySelector<HTMLElement>(`[data-stage="${CSS.escape(k)}"]`) ?? null;

  const start = (e: ReactPointerEvent, s: EditorStage) => {
    if (e.button !== 0) return;
    const siblings = stages.filter((x) => x.parent === s.parent);
    if (siblings.length < 2) return;
    e.preventDefault();
    const blocks = siblings.map((x) => (x.parent ? [x.key] : [x.key, ...stages.filter((c) => c.parent === x.key).map((c) => c.key)]));
    const rects = blocks.map((b) => {
      const a = row(b[0]!)?.getBoundingClientRect();
      const z = row(b[b.length - 1]!)?.getBoundingClientRect();
      return { top: (a?.top ?? 0) + scrollY, bottom: (z?.bottom ?? 0) + scrollY };
    });
    const from = siblings.indexOf(s);
    const me = rects[from]!;
    geo.current = { mids: rects.map((r) => (r.top + r.bottom) / 2), center: (me.top + me.bottom) / 2, startY: e.clientY + scrollY, pointerY: e.clientY };
    const d: Drag = { key: s.key, rows: blocks[from]!, blocks, from, to: from, dy: 0, size: me.bottom - me.top + GAP };
    current.current = d;
    setDrag(d);
  };

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const update = () => {
      const g = geo.current;
      const d = current.current;
      if (!g || !d) return;
      const dy = g.pointerY + scrollY - g.startY;
      const center = g.center + dy;
      const to = g.mids.filter((m, i) => i !== d.from && m < center).length;
      if (dy !== d.dy || to !== d.to) {
        current.current = { ...d, dy, to };
        setDrag(current.current);
      }
    };
    const finish = (commit: boolean) => {
      const d = current.current;
      current.current = null;
      geo.current = null;
      setDrag(null);
      if (!d || !commit || d.to === d.from) return;
      const el = row(d.rows[0]!);
      if (el) settle.current = { rows: d.rows, top: el.getBoundingClientRect().top };
      const { stages: now, onChange: commitChange } = latest.current;
      commitChange(reorderStages(now, d.key, d.to));
    };
    const onMove = (e: PointerEvent) => {
      if (geo.current) geo.current.pointerY = e.clientY;
      update();
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && finish(false);
    // Auto-scroll while the pointer sits near the top or bottom edge.
    let raf = 0;
    const tick = () => {
      const g = geo.current;
      if (g) {
        const bottomEdge = innerHeight - EDGE - (innerWidth < 1024 ? 72 : 0);
        const v = g.pointerY < EDGE ? -Math.ceil((EDGE - g.pointerY) / 5) : g.pointerY > bottomEdge ? Math.ceil((g.pointerY - bottomEdge) / 5) : 0;
        if (v) {
          scrollBy(0, v);
          update();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", onCancel);
    addEventListener("keydown", onKey);
    const body = document.body.style;
    const prev = { cursor: body.cursor, select: body.userSelect };
    body.cursor = "grabbing";
    body.userSelect = "none";
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onCancel);
      removeEventListener("keydown", onKey);
      body.cursor = prev.cursor;
      body.userSelect = prev.select;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- listeners live for one drag; they read refs
  }, [dragging]);

  // After the drop, glide the moved rows from where they were let go into their new slot.
  useLayoutEffect(() => {
    const s = settle.current;
    if (!s) return;
    settle.current = null;
    const el = row(s.rows[0]!);
    if (!el) return;
    const delta = s.top - el.getBoundingClientRect().top;
    if (Math.abs(delta) < 1) return;
    for (const k of s.rows) row(k)?.animate([{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }], { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the committed order arrives
  }, [stages]);

  /** Where a row should sit while something is being dragged. */
  const offset = (key: string): number => {
    if (!drag) return 0;
    if (drag.rows.includes(key)) return drag.dy;
    const j = drag.blocks.findIndex((b) => b.includes(key));
    if (j === -1) return 0;
    const k = j < drag.from ? j : j - 1;
    if (j < drag.from && k >= drag.to) return drag.size;
    if (j > drag.from && k < drag.to) return -drag.size;
    return 0;
  };

  return { drag, start, offset };
}

export function StageEditor({
  stages,
  onChange,
  orderDate,
  fabricType,
  error,
}: {
  stages: EditorStage[];
  onChange: (next: EditorStage[]) => void;
  orderDate: string;
  fabricType: FabricType;
  error?: string;
}) {
  const [openAfter, setOpenAfter] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const { drag, start, offset } = useStageDrag(stages, onChange, listRef);
  const [custom, setCustom] = useState({ name: "", days: "3" });
  const [customError, setCustomError] = useState("");

  const numbers = useMemo(() => numbering(stages), [stages]);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(orderDate);
  const plan = useMemo(
    () =>
      validDate
        ? planDates(
            stages.map((s) => ({ ...s, delayDays: s.delayDays ?? 0 })),
            orderDate,
          )
        : null,
    [stages, orderDate, validDate],
  );
  const names = new Map(stages.map((s) => [s.key, s.name]));
  const removed = STAGE_LIBRARY.filter((d) => !names.has(d.key));
  const sampling = stages.filter((s) => s.key !== CONFIRMATION_STAGE && !(isGroup(s) && stages.some((c) => c.parent === s.key)));
  const finish = plan && sampling.length ? sampling.map((s) => plan.get(s.key)?.plannedEnd ?? "").reduce((a, b) => (b > a ? b : a), "") : "";
  const confirmBy = plan?.get(CONFIRMATION_STAGE)?.plannedEnd;

  const update = (key: string, patch: Partial<EditorStage>) => onChange(stages.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  /** Keyboard reordering from the handle (↑ / ↓); focus stays on the handle. */
  const nudge = (s: EditorStage, dir: -1 | 1) => {
    const siblings = stages.filter((x) => x.parent === s.parent);
    const at = siblings.indexOf(s) + dir;
    if (at < 0 || at >= siblings.length) return;
    onChange(moveStage(stages, s.key, dir));
    setAnnounce(`${s.name} moved to position ${at + 1} of ${siblings.length}`);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-handle="${CSS.escape(s.key)}"]`)?.focus());
  };

  const remove = (s: EditorStage) => {
    const kids = stages.filter((c) => c.parent === s.key);
    const lockedKid = kids.find((k) => k.lock);
    if (s.lock || lockedKid) return;
    if (kids.length && !window.confirm(`Remove ${s.name} and its ${kids.length} sub-stages?`)) return;
    onChange(removeStage(stages, s.key));
  };

  const addCustom = () => {
    const name = custom.name.trim();
    const days = Number(custom.days);
    if (name.length < 2) return setCustomError("Give the stage a name");
    if (!Number.isInteger(days) || days < 0 || days > 365) return setCustomError("Days must be a whole number from 0 to 365");
    if (stages.some((s) => s.name.toLowerCase() === name.toLowerCase())) return setCustomError("A stage with this name is already in the list");
    setCustomError("");
    onChange(insertStage(stages, { ...newCustomStage(stages, name, days), lock: null }));
    setCustom({ name: "", days: "3" });
  };

  const reset = () => {
    if (!window.confirm("Replace the list with the 19 default stages? Your changes to this list will be lost.")) return;
    const locks = new Map(stages.filter((s) => s.lock).map((s) => [s.key, s]));
    let next: EditorStage[] = defaultStageConfig(fabricType).map((s) => {
      const old = locks.get(s.key);
      return old ? { ...s, name: old.name, lock: old.lock, delayDays: old.delayDays } : { ...s, lock: null };
    });
    // Worked-on custom stages cannot be dropped: keep them.
    for (const s of locks.values()) if (!STAGE_DEF[s.key]) next = insertStage(next, s);
    onChange(next);
  };

  return (
    <div>
      {/* Summary */}
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl bg-ink-50/80 px-3.5 py-2.5 text-[12.5px] text-ink-600 ring-1 ring-ink-100">
        <span className="flex items-center gap-1.5 font-semibold text-ink-800">
          <CalendarRange className="size-4 text-brand" aria-hidden />
          {stages.filter((s) => !s.parent).length} stages
          {stages.some((s) => s.parent) && <span className="font-normal text-ink-500">+ {stages.filter((s) => s.parent).length} sub-stages</span>}
        </span>
        {finish && (
          <span>
            Sampling planned to finish <b className="text-ink-900">{formatDateShort(finish)}</b>
          </span>
        )}
        {confirmBy && (
          <span>
            Buyer response due <b className="text-ink-900">{formatDateShort(confirmBy)}</b>
          </span>
        )}
        <span className="flex items-start gap-1 text-ink-400">
          <GripVertical className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Drag a stage by its handle to reorder. Deadlines follow the &ldquo;Starts after&rdquo; links; dates update as you edit.
        </span>
      </div>

      {error && <p className="animate-fade-in mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">{error}</p>}

      {/* Column labels (desktop) */}
      <div className="hidden grid-cols-[2.25rem_2.5rem_minmax(0,1.5fr)_7.5rem_minmax(0,1.5fr)_8.5rem_2.25rem] gap-3 px-3 pb-1.5 text-[10.5px] font-bold tracking-wider text-ink-400 uppercase lg:grid">
        <span>Move</span>
        <span>No.</span>
        <span>Stage</span>
        <span>Days</span>
        <span>Starts after</span>
        <span>Planned</span>
        <span />
      </div>

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      <ol ref={listRef} className="space-y-1.5">
        {stages.map((s, idx) => {
          const siblings = stages.filter((x) => x.parent === s.parent);
          const held = drag?.rows.includes(s.key) ?? false;
          const shift = offset(s.key);
          const kids = stages.filter((c) => c.parent === s.key);
          const groupWithKids = isGroup(s) && kids.length > 0;
          const p = plan?.get(s.key);
          const locked = s.lock ?? kids.find((k) => k.lock)?.lock ?? null;
          const candidates = stages.slice(0, idx).filter((c) => c.key !== s.parent);
          const def = STAGE_DEF[s.key];
          return (
            <li
              key={s.key}
              data-stage={s.key}
              style={shift ? { transform: held ? `translateY(${shift}px) scale(1.012)` : `translateY(${shift}px)` } : undefined}
              className={cn(
                "relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 rounded-xl border bg-white/90 px-2.5 py-2.5 shadow-[0_1px_2px_rgb(16_24_40/0.04)] lg:px-3 lg:grid-cols-[2.25rem_2.5rem_minmax(0,1.5fr)_7.5rem_minmax(0,1.5fr)_8.5rem_2.25rem] lg:items-center lg:gap-3",
                s.parent ? "ml-6 border-l-4 border-ink-100 border-l-sky-300" : groupWithKids ? "border-sky-200 bg-sky-50/60" : "border-ink-100",
                s.key === CONFIRMATION_STAGE && "border-emerald-200 bg-emerald-50/50",
                drag && !held && "transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                held && "z-20 bg-white shadow-[0_18px_40px_-14px_rgb(16_24_40/0.45)] ring-2 ring-brand/35",
              )}
            >
              {/* Move: drag handle (↑ / ↓ keys work on it too) */}
              <div className="col-start-1 row-start-1 flex items-center gap-1 lg:col-auto lg:row-auto">
                <button
                  type="button"
                  data-handle={s.key}
                  onPointerDown={(e) => {
                    setOpenAfter(null);
                    start(e, s);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                      e.preventDefault();
                      nudge(s, e.key === "ArrowUp" ? -1 : 1);
                    }
                  }}
                  disabled={siblings.length < 2}
                  title="Drag to reorder (or use the ↑ ↓ keys)"
                  aria-label={`Reorder ${s.name}. Drag, or press the up and down arrow keys`}
                  className={cn(
                    "grid size-9 shrink-0 touch-none place-items-center rounded-lg text-ink-400 transition-colors select-none hover:bg-ink-100 hover:text-ink-700 focus-visible:ring-4 focus-visible:ring-brand/15 focus-visible:outline-none disabled:cursor-default disabled:opacity-30 lg:size-8",
                    held ? "cursor-grabbing bg-brand/10 text-brand" : "cursor-grab",
                  )}
                >
                  <GripVertical className="size-4" aria-hidden />
                </button>
                <span className="font-mono text-xs font-bold text-ink-500 lg:hidden">{numbers.get(s.key)}</span>
              </div>

              <span className="hidden font-mono text-xs font-bold text-ink-500 lg:block">{numbers.get(s.key)}</span>

              {/* Name */}
              <div className="col-start-2 row-start-1 min-w-0 lg:col-auto lg:row-auto">
                <input
                  value={s.name}
                  onChange={(e) => update(s.key, { name: e.target.value.slice(0, 80) })}
                  aria-label={`Stage ${numbers.get(s.key)} name`}
                  className="h-8 w-full rounded-lg border border-transparent bg-transparent px-1.5 text-sm font-semibold text-ink-900 hover:border-ink-200 focus:border-brand/50 focus:bg-white focus:ring-4 focus:ring-brand/10 focus:outline-none"
                />
                <p className="flex flex-wrap items-center gap-1.5 px-1.5 text-[11px] text-ink-400">
                  {groupWithKids ? "Finishes when its sub-stages finish" : rangeHint(s, fabricType)}
                  {locked && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-px font-semibold text-amber-700" title="Stages with updates cannot be removed">
                      <Lock className="size-3" aria-hidden /> {locked}
                    </span>
                  )}
                </p>
              </div>

              {/* Days */}
              <label className="col-span-3 col-start-1 row-start-2 flex items-center gap-2 justify-self-start pl-1 lg:col-auto lg:row-auto lg:justify-self-stretch lg:pl-0">
                <span className="text-[11px] font-semibold text-ink-500 lg:hidden">Days</span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={s.days}
                  disabled={groupWithKids}
                  onChange={(e) => update(s.key, { days: e.target.value === "" ? 0 : Math.max(0, Math.min(365, Math.round(Number(e.target.value) || 0))) })}
                  aria-label={`${s.name} days`}
                  className="h-8 w-16 rounded-lg border border-ink-200 bg-white px-2 text-center font-mono text-sm text-ink-900 focus:border-brand/50 focus:ring-4 focus:ring-brand/10 focus:outline-none disabled:bg-ink-50 disabled:text-ink-400"
                />
                <span className="text-[11px] text-ink-400">days</span>
              </label>

              {/* Starts after */}
              <div className="relative col-span-3 row-start-3 min-w-0 lg:col-auto lg:row-auto">
                <button
                  type="button"
                  onClick={() => setOpenAfter(openAfter === s.key ? null : s.key)}
                  className="flex w-full flex-wrap items-center gap-1 rounded-lg border border-dashed border-ink-200 px-2 py-1 text-left hover:border-brand/40 hover:bg-brand/[0.03]"
                  title={def ? `Library rule: from the ${def.reference.toLowerCase()}` : "Choose what this stage is timed from"}
                  aria-label={`${s.name} starts after`}
                  aria-expanded={openAfter === s.key}
                >
                  <Link2 className="size-3.5 shrink-0 text-ink-400" aria-hidden />
                  {s.after.length ? (
                    s.after.map((a) => (
                      <span key={a} className="max-w-full truncate rounded-md bg-sky-50 px-1.5 py-px text-[11px] font-semibold text-sky-700">
                        {names.get(a) ?? a}
                      </span>
                    ))
                  ) : (
                    <span className="rounded-md bg-ink-100 px-1.5 py-px text-[11px] font-semibold text-ink-600">Order date</span>
                  )}
                </button>
                {openAfter === s.key && (
                  <>
                    <button type="button" aria-label="Close" className="fixed inset-0 z-20 cursor-default" onClick={() => setOpenAfter(null)} />
                    <div className="absolute top-full left-0 z-30 mt-1 w-72 rounded-xl border border-ink-200 bg-white p-2 shadow-popover">
                      <p className="px-1.5 pb-1.5 text-[11px] text-ink-500">
                        Deadline is counted from the <b>latest</b> of the ticked stages.
                        {def && <span className="block text-ink-400">Default: {def.reference}.</span>}
                      </p>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-[13px] hover:bg-ink-50">
                        <input type="radio" checked={s.after.length === 0} onChange={() => update(s.key, { after: [] })} className="accent-[#155eef]" />
                        Sample order date
                      </label>
                      <div className="scroll-thin max-h-56 overflow-y-auto">
                        {candidates.length === 0 && <p className="px-1.5 py-1 text-[12px] text-ink-400">No stages above this one.</p>}
                        {candidates.map((c) => (
                          <label key={c.key} className={cn("flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-[13px] hover:bg-ink-50", c.parent && "pl-5")}>
                            <input
                              type="checkbox"
                              checked={s.after.includes(c.key)}
                              onChange={(e) => update(s.key, { after: e.target.checked ? [...s.after, c.key] : s.after.filter((a) => a !== c.key) })}
                              className="rounded accent-[#155eef]"
                            />
                            <span className="font-mono text-[11px] text-ink-400">{numbers.get(c.key)}</span>
                            <span className="truncate">{c.name}</span>
                          </label>
                        ))}
                      </div>
                      <div className="mt-1 flex justify-end border-t border-ink-100 pt-1.5">
                        <button type="button" onClick={() => setOpenAfter(null)} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-brand hover:bg-brand/5">
                          Done
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Planned */}
              <p className="col-span-3 col-start-1 row-start-2 justify-self-end pr-1 text-right font-mono text-[12px] whitespace-nowrap text-ink-600 lg:col-auto lg:row-auto lg:justify-self-stretch lg:pr-0 lg:text-left lg:whitespace-normal">
                {p ? (
                  <>
                    {formatDateShort(p.plannedStart)} → <b className="text-ink-900">{formatDateShort(p.plannedEnd)}</b>
                  </>
                ) : (
                  "—"
                )}
              </p>

              {/* Remove */}
              <button
                type="button"
                onClick={() => remove(s)}
                disabled={!!locked}
                title={locked ? `${locked}: stages with updates cannot be removed` : `Remove ${s.name}`}
                aria-label={`Remove ${s.name}`}
                className="col-start-3 row-start-1 grid size-8 place-items-center justify-self-end rounded-lg text-ink-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 lg:col-auto lg:row-auto"
              >
                {locked ? <Lock className="size-4" /> : <Trash2 className="size-4" />}
              </button>
            </li>
          );
        })}
      </ol>

      {stages.length === 0 && (
        <p className="rounded-xl border border-dashed border-ink-200 px-4 py-6 text-center text-sm text-ink-500">No stages. Add one below or reset to the default stages.</p>
      )}

      {/* Tools */}
      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="rounded-xl border border-ink-100 bg-white/80 p-3">
          <p className="mb-2 text-[12px] font-bold text-ink-700">Add new stage</p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={custom.name}
              onChange={(e) => setCustom((c) => ({ ...c, name: e.target.value.slice(0, 80) }))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustom();
                }
              }}
              placeholder="Stage name, e.g. Lab Test"
              aria-label="New stage name"
              className="h-9 min-w-0 flex-1 rounded-lg border border-ink-200 bg-white px-3 text-sm focus:border-brand/50 focus:ring-4 focus:ring-brand/10 focus:outline-none"
            />
            <input
              type="number"
              min={0}
              max={365}
              value={custom.days}
              onChange={(e) => setCustom((c) => ({ ...c, days: e.target.value }))}
              aria-label="New stage days"
              className="h-9 w-20 rounded-lg border border-ink-200 bg-white px-2 text-center font-mono text-sm focus:border-brand/50 focus:ring-4 focus:ring-brand/10 focus:outline-none"
            />
            <span className="text-[12px] text-ink-500">days</span>
            <button
              type="button"
              onClick={addCustom}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand/8 px-3 text-[13px] font-semibold text-brand hover:bg-brand/14"
            >
              <Plus className="size-4" /> Add stage
            </button>
          </div>
          {customError ? (
            <p className="mt-1.5 text-xs font-medium text-rose-600">{customError}</p>
          ) : (
            <p className="mt-1.5 text-[11px] text-ink-400">
              Added before Order Confirmation, timed from the stage above it. Move it and change &ldquo;Starts after&rdquo; as needed.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-start gap-2 rounded-xl border border-ink-100 bg-white/80 p-3 lg:flex-col">
          {removed.length > 0 && (
            <div className="w-full sm:w-64">
              <SelectMenu
                label="Add back a default stage"
                placeholder="Add back a default stage…"
                icon={Undo2}
                value=""
                onChange={(v) => v && onChange(addBack(stages, v, fabricType))}
                options={removed.map((d) => ({ value: d.key, label: `${d.parent ? "↳ " : ""}${d.name}` }))}
              />
            </div>
          )}
          <button type="button" onClick={reset} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-ink-600 hover:bg-ink-100">
            <RotateCcw className="size-4" /> Reset to default stages
          </button>
        </div>
      </div>
      {stages.some((s) => s.after.length === 0) && stages.length > 1 && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-400">
          <Info className="size-3" aria-hidden /> Stages marked &ldquo;Order date&rdquo; run from the day the sample order is created.
        </p>
      )}
    </div>
  );
}
