"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, CircleAlert, LoaderCircle, Plus, Save, Trash2, X } from "lucide-react";
import { ActionForm, controlClass, useFormCtx, type FormAction } from "@/components/ui/form";
import { Badge, buttonStyles } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { ATTENDANCE, ATTENDANCE_META, type Attendance } from "@/lib/domain";
import { addDaysISO, cn, formatDecimal, formatMoney, formatNumber, formatPercent, formatRate, formatWeekday } from "@/lib/format";
import { efficiencyTone, sumDays, type DayMetrics, type ProductionLine } from "@/lib/production";
import type { FormState } from "@/lib/validations";
import { GainText, GradeBadge, TailorAvatar, VerdictBadge } from "./bits";
import { entryMetrics, type EntryPayload, type EntrySampleOption, type EntryTailor } from "./calc";

/* -------------------------------------------------------------------- state */

type LineState = { key: string; sampleId: string; pieces: string };
type Snapshot = { sam: number; rate: number };
type Row = {
  attendance: Attendance;
  hours: string;
  overtimeHours: string;
  remarks: string;
  lines: LineState[];
  /** Next line key suffix (keys stay stable while lines are added / removed). */
  seq: number;
  dirty: boolean;
  /** A log exists in the database for this tailor-day. */
  saved: boolean;
  /** What was saved: keeps the wage snapshot while attendance / overtime are unchanged. */
  baseline: { attendance: Attendance; overtimeHours: number; wage: number } | null;
  /** SAM / rate snapshots of samples already on the saved day. */
  snapshots: Record<string, Snapshot>;
  enteredByName: string;
};

const MAX_LINES = 25;
const num = (s: string) => {
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : 0;
};
const pcs = (s: string) => Math.max(0, Math.floor(num(s)));

function freshRow(tailorId: string, workdayHours: number): Row {
  return {
    attendance: "present",
    hours: String(workdayHours),
    overtimeHours: "0",
    remarks: "",
    lines: [{ key: `${tailorId}-0`, sampleId: "", pieces: "" }],
    seq: 1,
    dirty: false,
    saved: false,
    baseline: null,
    snapshots: {},
    enteredByName: "",
  };
}

function initialRow(t: EntryTailor, workdayHours: number): Row {
  const log = t.log;
  if (!log) return freshRow(t.id, workdayHours);
  const lines = log.lines.map((l, i) => ({ key: `${t.id}-${i}`, sampleId: l.sampleId, pieces: String(l.pieces) }));
  if (!lines.length) lines.push({ key: `${t.id}-0`, sampleId: "", pieces: "" });
  return {
    attendance: log.attendance,
    hours: String(log.attendance === "absent" || !log.hours ? workdayHours : log.hours),
    overtimeHours: String(log.overtimeHours ?? 0),
    remarks: log.remarks,
    lines,
    seq: lines.length + 1,
    dirty: false,
    saved: true,
    baseline: { attendance: log.attendance, overtimeHours: log.overtimeHours ?? 0, wage: log.wage },
    snapshots: Object.fromEntries(log.lines.map((l) => [l.sampleId, { sam: l.sam, rate: l.rate }])),
    enteredByName: log.enteredByName,
  };
}

function snapshotFor(row: Row, sampleId: string, samples: Map<string, EntrySampleOption>): Snapshot | null {
  return row.snapshots[sampleId] ?? samples.get(sampleId) ?? null;
}

function productionLines(row: Row, samples: Map<string, EntrySampleOption>): ProductionLine[] {
  const out: ProductionLine[] = [];
  for (const l of row.lines) {
    const pieces = pcs(l.pieces);
    if (!l.sampleId || pieces <= 0) continue;
    const snap = snapshotFor(row, l.sampleId, samples);
    out.push({ pieces, sam: snap?.sam ?? 0, rate: snap?.rate ?? 0 });
  }
  return out;
}

function rowMetrics(row: Row, tailor: EntryTailor, workdayHours: number, samples: Map<string, EntrySampleOption>): DayMetrics {
  const absent = row.attendance === "absent";
  const ot = absent ? 0 : num(row.overtimeHours);
  const keep = !!row.baseline && row.baseline.attendance === row.attendance && row.baseline.overtimeHours === ot;
  return entryMetrics({
    attendance: row.attendance,
    hours: num(row.hours),
    overtimeHours: ot,
    dailyWage: tailor.dailyWage,
    workdayHours,
    lines: productionLines(row, samples),
    wageOverride: keep ? row.baseline!.wage : null,
  });
}

/** Mirrors what the server stored: merged sample lines, snapshots, wage. */
function afterSave(row: Row, metrics: DayMetrics, tailorId: string, samples: Map<string, EntrySampleOption>): Row {
  const absent = row.attendance === "absent";
  const merged = new Map<string, number>();
  if (!absent) for (const l of row.lines) if (l.sampleId && pcs(l.pieces) > 0) merged.set(l.sampleId, (merged.get(l.sampleId) ?? 0) + pcs(l.pieces));
  let seq = row.seq;
  const lines: LineState[] = [...merged].map(([sampleId, pieces]) => ({ key: `${tailorId}-${seq++}`, sampleId, pieces: String(pieces) }));
  if (!lines.length) lines.push({ key: `${tailorId}-${seq++}`, sampleId: "", pieces: "" });
  const snapshots: Record<string, Snapshot> = {};
  for (const id of merged.keys()) {
    const s = snapshotFor(row, id, samples);
    if (s) snapshots[id] = { sam: s.sam, rate: s.rate };
  }
  const ot = absent ? 0 : num(row.overtimeHours);
  return {
    ...row,
    lines,
    seq,
    overtimeHours: String(ot),
    dirty: false,
    saved: true,
    baseline: { attendance: row.attendance, overtimeHours: ot, wage: metrics.wage },
    snapshots,
    enteredByName: "",
  };
}

/* ---------------------------------------------------------------- component */

export function ProductionEntry({
  date,
  today,
  workdayHours,
  costPerMinute,
  tailors,
  samples,
  action,
  removeAction,
}: {
  date: string;
  today: string;
  workdayHours: number;
  costPerMinute: number;
  tailors: EntryTailor[];
  samples: EntrySampleOption[];
  action: FormAction;
  removeAction: (date: string, tailorId: string) => Promise<FormState>;
}) {
  const router = useRouter();
  const sampleMap = useMemo(() => new Map(samples.map((s) => [s.id, s])), [samples]);
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(tailors.map((t) => [t.id, initialRow(t, workdayHours)])));
  const [removing, startRemove] = useTransition();
  const [removingId, setRemovingId] = useState<string | null>(null);

  const rowOf = (t: EntryTailor) => rows[t.id] ?? initialRow(t, workdayHours);
  const update = (t: EntryTailor, fn: (r: Row) => Row) =>
    setRows((prev) => ({ ...prev, [t.id]: { ...fn(prev[t.id] ?? initialRow(t, workdayHours)), dirty: true } }));

  const view = tailors.map((t) => {
    const row = rowOf(t);
    return { tailor: t, row, metrics: rowMetrics(row, t, workdayHours, sampleMap) };
  });
  const totals = sumDays(view.map((v) => v.metrics));
  const atWork = view.filter((v) => v.row.attendance !== "absent").length;
  const pendingCount = view.filter((v) => v.row.dirty || !v.row.saved).length;
  const dirtyCount = view.filter((v) => v.row.dirty).length;
  const savedCount = view.filter((v) => v.row.saved).length;

  useEffect(() => {
    if (!dirtyCount) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyCount]);

  const payload: EntryPayload = {
    date,
    entries: view.map(({ tailor, row }) => {
      const absent = row.attendance === "absent";
      return {
        tailorId: tailor.id,
        pending: row.dirty || !row.saved,
        attendance: row.attendance,
        hours: row.hours,
        overtimeHours: absent ? "0" : row.overtimeHours,
        remarks: row.remarks,
        lines: absent
          ? []
          : row.lines.filter((l) => l.sampleId || l.pieces.trim()).map((l) => ({ sampleId: l.sampleId, pieces: l.pieces.trim() === "" ? "0" : l.pieces.trim() })),
      };
    }),
  };

  const onSuccess = (state: FormState) => {
    const ids = state.values?.saved?.split(",").filter(Boolean) ?? [];
    if (!ids.length) return;
    setRows((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        const t = tailors.find((x) => x.id === id);
        if (!t) continue;
        const r = prev[id] ?? initialRow(t, workdayHours);
        next[id] = afterSave(r, rowMetrics(r, t, workdayHours, sampleMap), id, sampleMap);
      }
      return next;
    });
  };

  const go = (d: string): boolean => {
    if (!d || d === date || d > today) return false;
    if (dirtyCount && !window.confirm(`${dirtyCount} ${dirtyCount === 1 ? "entry has" : "entries have"} unsaved changes. Leave this day without saving?`)) return false;
    router.push(`/sample-room/production?date=${d}`);
    return true;
  };

  // Typing a date fires a change per segment ("1" of "15" is already a valid day), so wait
  // for a short pause; picking from the calendar navigates almost at once.
  const dateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (dateTimer.current && clearTimeout(dateTimer.current)), []);
  const pickDate = (input: HTMLInputElement) => {
    if (dateTimer.current) clearTimeout(dateTimer.current);
    const v = input.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < "2000-01-01" || v > today || v === date) return;
    dateTimer.current = setTimeout(() => {
      if (!go(v)) input.value = date;
    }, 450);
  };

  const remove = (t: EntryTailor) => {
    if (!window.confirm(`Remove ${t.name}'s entry for ${formatWeekday(date)}? Attendance, pieces and wage for the day are deleted.`)) return;
    setRemovingId(t.id);
    startRemove(async () => {
      const res = await removeAction(date, t.id);
      if (res.ok) {
        setRows((prev) => ({ ...prev, [t.id]: freshRow(t.id, workdayHours) }));
        toast.success(res.message ?? "Entry removed");
      } else toast.error(res.message ?? "Could not remove the entry");
      setRemovingId(null);
    });
  };

  // Enter in a number / text box must not submit the sheet through the first Save button.
  const blockEnter = (e: KeyboardEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    if (e.key === "Enter" && (el.tagName === "INPUT" || el.tagName === "SELECT")) e.preventDefault();
  };

  const groups: Array<{ key: EntrySampleOption["group"]; label: string; items: EntrySampleOption[] }> = [
    { key: "stitching", label: "At stitching now", items: samples.filter((s) => s.group === "stitching") },
    { key: "open", label: "Other open samples", items: samples.filter((s) => s.group === "open") },
    { key: "logged", label: "Already logged (closed)", items: samples.filter((s) => s.group === "logged") },
  ];

  return (
    // React resets a form after a successful action; that would snap controlled <select>s on
    // other (still unsaved) cards back to their first-render option. The sheet is fully
    // controlled, so the native reset is cancelled.
    <div onReset={(e) => e.preventDefault()}>
      <ActionForm action={action} onSuccess={onSuccess}>
        <input type="hidden" name="payload" value={JSON.stringify(payload)} />
        <div onKeyDown={blockEnter}>
          {/* Date bar */}
          <div className="glass-card mb-5 flex flex-wrap items-center gap-3 p-3">
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => go(addDaysISO(date, -1))} className={buttonStyles("secondary", "sm", "px-2")} aria-label="Previous day" title="Previous day">
                <ChevronLeft />
              </button>
              <label className="relative">
                <span className="sr-only">Production date</span>
                <CalendarDays className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-brand" aria-hidden />
                <input
                  type="date"
                  defaultValue={date}
                  max={today}
                  onChange={(e) => pickDate(e.currentTarget)}
                  className={controlClass(false, "h-8.5 w-[170px] pl-9 font-mono text-[13px] font-semibold tabular-nums")}
                />
              </label>
              <button
                type="button"
                onClick={() => go(addDaysISO(date, 1))}
                disabled={date >= today}
                className={buttonStyles("secondary", "sm", "px-2")}
                aria-label="Next day"
                title="Next day"
              >
                <ChevronRight />
              </button>
              {date !== today && (
                <button type="button" onClick={() => go(today)} className={buttonStyles("soft", "sm")}>
                  Today
                </button>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-ink-900">
                {formatWeekday(date)}
                {date === today && <span className="ml-2 rounded-md bg-brand/10 px-1.5 py-0.5 text-[11px] font-bold text-brand">Today</span>}
              </p>
              <p className="text-[11px] text-ink-500">
                Pieces valued at each sample&apos;s stitch rate (SAM × {formatRate(costPerMinute)}/min when no rate is set) · full day = {formatDecimal(workdayHours)} h
              </p>
            </div>
            <div className="ml-auto flex min-w-[180px] items-center gap-3">
              <div className="flex-1">
                <div className="mb-1 flex justify-between text-[11px] font-semibold text-ink-500">
                  <span>Entries saved</span>
                  <span className="font-mono text-ink-800 tabular-nums">
                    {savedCount}/{tailors.length}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                  <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${tailors.length ? (savedCount / tailors.length) * 100 : 0}%` }} />
                </div>
              </div>
            </div>
          </div>

          {samples.length === 0 && (
            <p className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-sm text-amber-800">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                There are no open samples to log pieces against, so only attendance and overtime can be recorded. Samples appear here once a merchandiser plans
                them on the <Link href="/samples" className="font-semibold underline">Samples</Link> page.
              </span>
            </p>
          )}

          {/* Tailor cards */}
          <div className="grid gap-4 2xl:grid-cols-2">
            {view.map(({ tailor, row, metrics }) => (
              <EntryCard
                key={tailor.id}
                tailor={tailor}
                row={row}
                metrics={metrics}
                groups={groups}
                sampleMap={sampleMap}
                onChange={(fn) => update(tailor, fn)}
                onRemove={() => remove(tailor)}
                removing={removing && removingId === tailor.id}
              />
            ))}
          </div>

          {/* Day summary */}
          <div className="sticky bottom-3 z-20 mt-6">
            <div className="glass-card flex flex-col gap-3 bg-white/95 p-3 shadow-lift lg:flex-row lg:items-center lg:gap-5 lg:px-5">
              <dl className="grid flex-1 grid-cols-3 gap-x-4 gap-y-2 sm:grid-cols-6">
                <SummaryStat label="At work">
                  {atWork}/{tailors.length}
                </SummaryStat>
                <SummaryStat label="Pieces">{formatNumber(totals.pieces)}</SummaryStat>
                <SummaryStat label="Wage bill">{formatMoney(totals.wage)}</SummaryStat>
                <SummaryStat label="Output value">{formatMoney(totals.outputValue)}</SummaryStat>
                <SummaryStat label="Net gain / loss">
                  <GainText value={totals.gain} />
                </SummaryStat>
                <SummaryStat label="Efficiency">
                  <span className={TONE[efficiencyTone(totals.efficiency)].text}>{formatPercent(totals.efficiency)}</span>
                </SummaryStat>
              </dl>
              <div className="flex items-center justify-between gap-3 lg:justify-end">
                <VerdictBadge verdict={totals.verdict} />
                <SaveAllButton count={pendingCount} />
              </div>
            </div>
          </div>
        </div>
      </ActionForm>
    </div>
  );
}

/* --------------------------------------------------------------- tailor card */

function EntryCard({
  tailor,
  row,
  metrics,
  groups,
  sampleMap,
  onChange,
  onRemove,
  removing,
}: {
  tailor: EntryTailor;
  row: Row;
  metrics: DayMetrics;
  groups: Array<{ key: string; label: string; items: EntrySampleOption[] }>;
  sampleMap: Map<string, EntrySampleOption>;
  onChange: (fn: (r: Row) => Row) => void;
  onRemove: () => void;
  removing: boolean;
}) {
  const { state } = useFormCtx();
  const errors = state.errors?.[tailor.id];
  const absent = row.attendance === "absent";
  const taken = new Set(row.lines.map((l) => l.sampleId).filter(Boolean));
  const anySamples = groups.some((g) => g.items.length > 0);

  const setLine = (key: string, patch: Partial<LineState>) => onChange((r) => ({ ...r, lines: r.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));
  const addLine = () => onChange((r) => ({ ...r, lines: [...r.lines, { key: `${tailor.id}-${r.seq}`, sampleId: "", pieces: "" }], seq: r.seq + 1 }));
  const removeLine = (key: string) =>
    onChange((r) => {
      const lines = r.lines.filter((l) => l.key !== key);
      return lines.length ? { ...r, lines } : { ...r, lines: [{ key: `${tailor.id}-${r.seq}`, sampleId: "", pieces: "" }], seq: r.seq + 1 };
    });

  return (
    <section
      className={cn(
        "glass-card relative flex flex-col overflow-hidden transition-shadow duration-300 hover:shadow-lift",
        row.dirty && "ring-2 ring-amber-300/70",
        errors && "ring-2 ring-rose-400/70",
      )}
      aria-label={`${tailor.name} production entry`}
    >
      <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: tailor.color }} />

      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <TailorAvatar name={tailor.name} color={tailor.color} />
          <div className="min-w-0">
            <p className="flex items-center gap-2 truncate font-bold text-ink-900">
              <Link href={`/sample-room/tailors/${tailor.id}`} className="truncate hover:text-brand">
                {tailor.name}
              </Link>
              {!tailor.active && <Badge tone="slate">Inactive</Badge>}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-500">
              <span className="font-mono">{tailor.code}</span>
              <GradeBadge grade={tailor.grade} />
              <span>{tailor.skill}</span>
              <span>
                <span className="font-mono font-semibold text-ink-700 tabular-nums">{formatMoney(tailor.dailyWage)}</span>/day
              </span>
            </p>
          </div>
        </div>
        {row.dirty ? (
          <Badge tone="amber" dot pulse>
            Unsaved
          </Badge>
        ) : row.saved ? (
          <Badge tone="emerald" dot title={row.enteredByName ? `Entered by ${row.enteredByName}` : undefined}>
            Saved
          </Badge>
        ) : (
          <Badge tone="slate">Not entered</Badge>
        )}
      </div>

      <div className="flex-1 space-y-4 px-4 pb-4">
        {/* attendance + hours */}
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <p className="mb-1.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase">Attendance</p>
            <div className="flex rounded-xl bg-ink-100/80 p-1" role="radiogroup" aria-label={`${tailor.name} attendance`}>
              {ATTENDANCE.map((a) => {
                const on = row.attendance === a;
                const m = ATTENDANCE_META[a];
                return (
                  <button
                    key={a}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => onChange((r) => ({ ...r, attendance: a }))}
                    className={cn(
                      "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all",
                      on ? "bg-white text-ink-900 shadow-sm ring-1 ring-ink-200" : "text-ink-500 hover:text-ink-800",
                    )}
                  >
                    <span className={cn("size-2 rounded-full", on ? TONE[m.tone].dot : "bg-ink-300")} aria-hidden />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
          <NumberBox
            label="Shift hrs"
            value={row.hours}
            disabled={absent}
            step={0.5}
            max={14}
            hint={row.attendance === "half_day" ? "half counts" : undefined}
            onChange={(v) => onChange((r) => ({ ...r, hours: v }))}
          />
          <NumberBox label="Overtime hrs" value={absent ? "0" : row.overtimeHours} disabled={absent} step={0.5} max={10} onChange={(v) => onChange((r) => ({ ...r, overtimeHours: v }))} />
        </div>

        {/* work lines */}
        {absent ? (
          <p className="rounded-xl bg-rose-50/70 px-3 py-2.5 text-xs text-rose-700 ring-1 ring-rose-100">Absent: no wage and no pieces for the day.</p>
        ) : (
          <div className="space-y-2">
            <div className="hidden grid-cols-[minmax(0,1fr)_84px_92px_32px] gap-2 px-1 text-[10.5px] font-bold tracking-wide text-ink-400 uppercase sm:grid">
              <span>Sample worked on</span>
              <span className="text-right">Pieces</span>
              <span className="text-right">Value</span>
              <span />
            </div>
            {row.lines.map((l, i) => {
              const opt = l.sampleId ? sampleMap.get(l.sampleId) : undefined;
              const snap = l.sampleId ? snapshotFor(row, l.sampleId, sampleMap) : null;
              const value = snap ? pcs(l.pieces) * snap.rate : 0;
              return (
                <div key={l.key} className="grid grid-cols-[minmax(0,1fr)_auto_32px] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_84px_92px_32px]">
                  <div className="col-span-3 min-w-0 sm:col-span-1">
                    <select
                      aria-label={`${tailor.name}: sample for line ${i + 1}`}
                      value={l.sampleId}
                      onChange={(e) => setLine(l.key, { sampleId: e.target.value })}
                      disabled={!anySamples}
                      className={controlClass(false, "h-9 cursor-pointer pr-8 text-[13px]")}
                    >
                      <option value="">{anySamples ? "Choose sample…" : "No open samples"}</option>
                      {groups.map((g) =>
                        g.items.length ? (
                          <optgroup key={g.key} label={g.label}>
                            {g.items.map((o) => (
                              <option key={o.id} value={o.id} disabled={taken.has(o.id) && o.id !== l.sampleId}>
                                {o.code} · {o.styleNo} · {o.buyerName}
                              </option>
                            ))}
                          </optgroup>
                        ) : null,
                      )}
                    </select>
                    {opt && snap && (
                      <p className="mt-1 flex min-w-0 items-center gap-1.5 px-1 text-[11px] text-ink-500">
                        <span className="size-2 shrink-0 rounded-[2px]" style={{ background: opt.buyerColor }} aria-hidden />
                        <span className="truncate">
                          {opt.styleName ? `${opt.styleName} · ` : ""}SAM <b className="font-mono font-semibold text-ink-700">{formatDecimal(snap.sam)}</b>
                          {opt.samEstimated && !row.snapshots[l.sampleId] ? " (garment std.)" : ""} · <b className="font-mono font-semibold text-ink-700">{formatRate(snap.rate)}</b>/pc
                          {opt.quantity ? ` · qty ${opt.quantity}` : ""}
                        </span>
                      </p>
                    )}
                  </div>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={2000}
                    step={1}
                    placeholder="0"
                    aria-label={`${tailor.name}: pieces for line ${i + 1}`}
                    value={l.pieces}
                    onChange={(e) => setLine(l.key, { pieces: e.target.value })}
                    className={controlClass(false, "h-9 w-full min-w-[84px] px-2.5 text-right font-mono text-[13px] tabular-nums")}
                  />
                  <span className="hidden h-9 items-center justify-end font-mono text-[13px] font-semibold text-ink-800 tabular-nums sm:flex">{value ? formatMoney(value) : "—"}</span>
                  <button
                    type="button"
                    onClick={() => removeLine(l.key)}
                    className="grid size-9 place-items-center rounded-lg text-ink-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                    aria-label={`Remove line ${i + 1}`}
                    title="Remove line"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={addLine}
              disabled={!anySamples || row.lines.length >= MAX_LINES}
              className={buttonStyles("ghost", "xs", "text-brand hover:bg-brand/8 hover:text-brand")}
            >
              <Plus /> Add another sample
            </button>
          </div>
        )}

        <input
          type="text"
          value={row.remarks}
          maxLength={300}
          onChange={(e) => onChange((r) => ({ ...r, remarks: e.target.value }))}
          placeholder="Remarks (optional): machine breakdown, rework, training…"
          aria-label={`${tailor.name}: remarks`}
          className={controlClass(false, "h-9 text-[13px]")}
        />

        {!absent && metrics.efficiency > 1.5 && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700">
            <AlertTriangle className="size-3.5" aria-hidden />
            Efficiency above 150%: check the pieces or the sample&apos;s SAM.
          </p>
        )}
      </div>

      {/* live preview */}
      <div className="grid grid-cols-3 gap-px border-t border-ink-100 bg-ink-100/70 sm:grid-cols-6">
        <Cell label="Day wage">{formatMoney(metrics.wage)}</Cell>
        <Cell label="Earned min" title={`Earned ${formatNumber(metrics.earnedMinutes)} of ${formatNumber(metrics.availableMinutes)} available minutes`}>
          {formatNumber(metrics.earnedMinutes)}
          <span className="text-[10.5px] font-medium text-ink-400">/{formatNumber(metrics.availableMinutes)}</span>
        </Cell>
        <Cell label="Efficiency">
          <span className={TONE[efficiencyTone(metrics.efficiency)].text}>{absent ? "—" : formatPercent(metrics.efficiency)}</span>
        </Cell>
        <Cell label="Output value">{formatMoney(metrics.outputValue)}</Cell>
        <Cell label="Gain / loss">
          <GainText value={metrics.gain} />
        </Cell>
        <Cell label={metrics.wage > 0 ? `Covers ${formatPercent(metrics.coverage)}` : "Verdict"}>
          <VerdictBadge verdict={metrics.verdict} />
        </Cell>
      </div>

      {errors && (
        <ul className="space-y-0.5 border-t border-rose-100 bg-rose-50/80 px-4 py-2 text-xs font-medium text-rose-700" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-ink-100 bg-white/60 px-4 py-2.5">
        {row.saved ? (
          <button type="button" onClick={onRemove} disabled={removing} className={buttonStyles("ghost", "xs", "text-ink-500 hover:bg-rose-50 hover:text-rose-600")}>
            {removing ? <LoaderCircle className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
            Remove entry
          </button>
        ) : (
          <span className="text-[11px] text-ink-400">{metrics.pieces ? `${formatNumber(metrics.pieces)} pcs not saved yet` : "Not saved yet"}</span>
        )}
        <RowSaveButton tailorId={tailor.id} disabled={row.saved && !row.dirty} />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ bits */

function NumberBox({
  label,
  value,
  onChange,
  disabled,
  step,
  max,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  step: number;
  max: number;
  hint?: string;
}) {
  return (
    <label className="block w-[92px]">
      <span className="mb-1.5 flex items-baseline justify-between text-[11px] font-bold tracking-wide text-ink-400 uppercase">
        {label}
        {hint && <span className="text-[9.5px] font-semibold tracking-normal text-amber-600 normal-case">{hint}</span>}
      </span>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={controlClass(false, "h-9 px-2.5 text-right font-mono text-[13px] tabular-nums")}
      />
    </label>
  );
}

function Cell({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <div className="min-w-0 bg-white/75 px-3 py-2" title={title}>
      <p className="truncate text-[10px] font-bold tracking-wide text-ink-400 uppercase">{label}</p>
      <div className="mt-0.5 truncate font-mono text-[13px] font-semibold text-ink-900 tabular-nums">{children}</div>
    </div>
  );
}

function SummaryStat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[10.5px] font-bold tracking-wide text-ink-400 uppercase">{label}</dt>
      <dd className="truncate font-mono text-[15px] font-bold text-ink-900 tabular-nums">{children}</dd>
    </div>
  );
}

function RowSaveButton({ tailorId, disabled }: { tailorId: string; disabled: boolean }) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get("only") === tailorId;
  return (
    <button type="submit" name="only" value={tailorId} disabled={pending || disabled} className={buttonStyles(disabled ? "secondary" : "soft", "sm")}>
      {mine ? <LoaderCircle className="animate-spin" aria-hidden /> : <Save aria-hidden />}
      {mine ? "Saving…" : disabled ? "Saved" : "Save"}
    </button>
  );
}

function SaveAllButton({ count }: { count: number }) {
  const { pending, data } = useFormStatus();
  const mine = pending && !data?.get("only");
  return (
    <button type="submit" disabled={pending || count === 0} className={buttonStyles("primary", "md")}>
      {mine ? <LoaderCircle className="animate-spin" aria-hidden /> : <Save aria-hidden />}
      {mine ? "Saving…" : count ? `Save all (${count})` : "All saved"}
    </button>
  );
}
