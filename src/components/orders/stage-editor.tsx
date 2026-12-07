"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, CalendarRange, Info, Link2, Lock, Plus, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { CONFIRMATION_STAGE, FABRIC_TYPES, STAGE_DEF, STAGE_LIBRARY, type FabricType } from "@/lib/domain";
import { cn, formatDateShort } from "@/lib/format";
import { defaultStageConfig, insertStage, isGroup, moveStage, newCustomStage, normalizeStages, planDates, removeStage, type StageConfig } from "@/lib/stages";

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
  const [custom, setCustom] = useState({ name: "", days: "3" });
  const [customError, setCustomError] = useState("");

  const numbers = useMemo(() => numbering(stages), [stages]);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(orderDate);
  const plan = useMemo(
    () => (validDate ? planDates(stages.map((s) => ({ ...s, delayDays: s.delayDays ?? 0 })), orderDate) : null),
    [stages, orderDate, validDate],
  );
  const names = new Map(stages.map((s) => [s.key, s.name]));
  const removed = STAGE_LIBRARY.filter((d) => !names.has(d.key));
  const sampling = stages.filter((s) => s.key !== CONFIRMATION_STAGE && !(isGroup(s) && stages.some((c) => c.parent === s.key)));
  const finish = plan && sampling.length ? sampling.map((s) => plan.get(s.key)?.plannedEnd ?? "").reduce((a, b) => (b > a ? b : a), "") : "";
  const confirmBy = plan?.get(CONFIRMATION_STAGE)?.plannedEnd;

  const update = (key: string, patch: Partial<EditorStage>) => onChange(stages.map((s) => (s.key === key ? { ...s, ...patch } : s)));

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
        <span className="text-ink-400">Deadlines follow the &ldquo;Starts after&rdquo; links; dates update as you edit.</span>
      </div>

      {error && <p className="animate-fade-in mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">{error}</p>}

      {/* Column labels (desktop) */}
      <div className="hidden grid-cols-[3.25rem_2.5rem_minmax(0,1.5fr)_7.5rem_minmax(0,1.5fr)_8.5rem_2.25rem] gap-3 px-3 pb-1.5 text-[10.5px] font-bold tracking-wider text-ink-400 uppercase lg:grid">
        <span>Order</span>
        <span>No.</span>
        <span>Stage</span>
        <span>Days</span>
        <span>Starts after</span>
        <span>Planned</span>
        <span />
      </div>

      <ol className="space-y-1.5">
        {stages.map((s, idx) => {
          const siblings = stages.filter((x) => x.parent === s.parent);
          const sibIdx = siblings.findIndex((x) => x.key === s.key);
          const kids = stages.filter((c) => c.parent === s.key);
          const groupWithKids = isGroup(s) && kids.length > 0;
          const p = plan?.get(s.key);
          const locked = s.lock ?? kids.find((k) => k.lock)?.lock ?? null;
          const candidates = stages.slice(0, idx).filter((c) => c.key !== s.parent);
          const def = STAGE_DEF[s.key];
          return (
            <li
              key={s.key}
              className={cn(
                "relative rounded-xl border bg-white/90 px-3 py-2.5 shadow-[0_1px_2px_rgb(16_24_40/0.04)] lg:grid lg:grid-cols-[3.25rem_2.5rem_minmax(0,1.5fr)_7.5rem_minmax(0,1.5fr)_8.5rem_2.25rem] lg:items-center lg:gap-3",
                s.parent ? "ml-6 border-l-4 border-ink-100 border-l-sky-300" : groupWithKids ? "border-sky-200 bg-sky-50/60" : "border-ink-100",
                s.key === CONFIRMATION_STAGE && "border-emerald-200 bg-emerald-50/50",
              )}
            >
              {/* Move */}
              <div className="mb-2 flex items-center gap-1 lg:mb-0">
                <button
                  type="button"
                  onClick={() => onChange(moveStage(stages, s.key, -1))}
                  disabled={sibIdx <= 0}
                  className="grid size-6 place-items-center rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-800 disabled:opacity-30"
                  aria-label={`Move ${s.name} up`}
                >
                  <ArrowUp className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onChange(moveStage(stages, s.key, 1))}
                  disabled={sibIdx === siblings.length - 1}
                  className="grid size-6 place-items-center rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-800 disabled:opacity-30"
                  aria-label={`Move ${s.name} down`}
                >
                  <ArrowDown className="size-3.5" />
                </button>
                <span className="ml-1 font-mono text-xs font-bold text-ink-500 lg:hidden">{numbers.get(s.key)}</span>
              </div>

              <span className="hidden font-mono text-xs font-bold text-ink-500 lg:block">{numbers.get(s.key)}</span>

              {/* Name */}
              <div className="min-w-0">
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
              <label className="mt-2 flex items-center gap-2 lg:mt-0">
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
              <div className="relative mt-2 min-w-0 lg:mt-0">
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
              <p className="mt-2 font-mono text-[12px] text-ink-600 lg:mt-0">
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
                className="absolute top-2 right-2 grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 lg:static"
              >
                {locked ? <Lock className="size-4" /> : <Trash2 className="size-4" />}
              </button>
            </li>
          );
        })}
      </ol>

      {stages.length === 0 && <p className="rounded-xl border border-dashed border-ink-200 px-4 py-6 text-center text-sm text-ink-500">No stages. Add one below or reset to the default stages.</p>}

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
            <button type="button" onClick={addCustom} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand/8 px-3 text-[13px] font-semibold text-brand hover:bg-brand/14">
              <Plus className="size-4" /> Add stage
            </button>
          </div>
          {customError ? (
            <p className="mt-1.5 text-xs font-medium text-rose-600">{customError}</p>
          ) : (
            <p className="mt-1.5 text-[11px] text-ink-400">Added before Order Confirmation, timed from the stage above it. Move it and change &ldquo;Starts after&rdquo; as needed.</p>
          )}
        </div>
        <div className="flex flex-wrap items-start gap-2 rounded-xl border border-ink-100 bg-white/80 p-3 lg:flex-col">
          {removed.length > 0 && (
            <label className="flex items-center gap-2">
              <Undo2 className="size-4 text-ink-400" aria-hidden />
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) onChange(addBack(stages, e.target.value, fabricType));
                }}
                aria-label="Add back a default stage"
                className="h-9 cursor-pointer rounded-lg border border-ink-200 bg-white px-2 pr-7 text-[13px] text-ink-700 focus:border-brand/50 focus:outline-none"
              >
                <option value="">Add back a default stage…</option>
                {removed.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.parent ? "↳ " : ""}
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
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
