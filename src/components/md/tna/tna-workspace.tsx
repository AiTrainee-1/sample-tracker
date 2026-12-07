"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { AlarmClock, ArrowUpRight, Download, Mail, MapPin, MessageSquareText, X } from "lucide-react";
import { AskMerchandiserButton } from "@/components/mail/ask-merchandiser";
import { RingGauge } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { cn, formatDate, formatDateShort } from "@/lib/format";
import { HEALTH_STYLE, LEGEND, isOpenHealth, isPlanOnly, plural, type TnaData, type TnaOrder, type TnaStage } from "./model";
import { TnaSheet, tnaCsv } from "./tna-sheet";
import { TnaTimeline } from "./tna-timeline";

type Selection = { order: TnaOrder; stageKey?: string };

export function TnaWorkspace({ data, view }: { data: TnaData; view: "timeline" | "sheet" }) {
  const [selected, setSelected] = useState<Selection | null>(null);
  const select = (order: TnaOrder, stageKey?: string) => setSelected({ order, stageKey });

  const download = () => {
    const blob = new Blob([`﻿${tnaCsv(data)}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `TNA-sheet-${data.today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-ink-600" aria-label="Legend">
          {LEGEND.map((l) => (
            <li key={l.label} className="flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-[3px]" style={l.outline ? { border: `1.5px dashed ${l.color}`, background: "#fff" } : { background: l.color }} aria-hidden />
              {l.label}
            </li>
          ))}
          {view === "timeline" && (
            <>
              <li className="flex items-center gap-1.5">
                <span className="h-1.5 w-4 rounded-[3px] border border-ink-300 bg-ink-100" aria-hidden />
                Original plan
              </li>
              <li className="flex items-center gap-1.5">
                <span className="h-3 w-0.5 bg-rose-500" aria-hidden />
                Today
              </li>
            </>
          )}
        </ul>
        <button
          type="button"
          onClick={download}
          disabled={!data.orders.length}
          className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-xl border border-ink-200 bg-white/80 px-3 text-xs font-semibold text-ink-700 shadow-sm transition-colors hover:border-brand/40 hover:text-brand disabled:opacity-50"
        >
          <Download className="size-3.5" /> Export to Excel (CSV)
        </button>
      </div>

      {view === "sheet" ? <TnaSheet data={data} onSelect={select} /> : <TnaTimeline data={data} onSelect={select} />}

      <OrderDrawer selection={selected} today={data.today} onClose={() => setSelected(null)} />
    </>
  );
}

function OrderDrawer({ selection, today, onClose }: { selection: Selection | null; today: string; onClose: () => void }) {
  const o = selection?.order ?? null;
  const focus = selection?.stageKey;

  useEffect(() => {
    if (!o) return;
    const onKey = (e: KeyboardEvent) => {
      // Leave Escape to a dialog opened from the drawer (Ask merchandiser).
      if (e.key !== "Escape" || document.querySelector('[role="dialog"][aria-modal="true"]:not([data-tna-drawer])')) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [o, onClose]);

  useEffect(() => {
    if (!focus) return;
    const t = window.setTimeout(() => document.getElementById(`tna-stage-${focus}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 280);
    return () => window.clearTimeout(t);
  }, [focus, o]);

  return (
    <AnimatePresence>
      {o && (
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`${o.code} stage details`} data-tna-drawer>
          <motion.div className="absolute inset-0 bg-ink-950/35 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside
            className="scroll-thin absolute inset-y-0 right-0 w-full max-w-[640px] overflow-y-auto border-l border-white/70 bg-white/97 shadow-2xl backdrop-blur-xl"
            initial={{ x: 680 }}
            animate={{ x: 0 }}
            exit={{ x: 680 }}
            transition={{ type: "spring", stiffness: 380, damping: 38 }}
          >
            {/* Header */}
            <div className="sticky top-0 z-10 border-b border-ink-100 bg-white/95 px-6 pt-5 pb-4 backdrop-blur">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-[12px] font-semibold text-ink-500">
                    <span className="size-2.5 rounded-full" style={{ background: o.buyer.color }} aria-hidden />
                    {o.buyer.name}
                    {o.ioNumber && <span className="font-normal text-ink-400">· IO {o.ioNumber}</span>}
                  </p>
                  <h2 className="mt-0.5 flex flex-wrap items-center gap-2 text-xl font-extrabold tracking-tight text-ink-900">
                    <span className="font-mono">{o.code}</span>
                    <span className="rounded bg-ink-100 px-1.5 text-[11px] font-bold text-ink-600">{o.categoryLabel}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", TONE[o.stateTone].badge)}>{o.stateLabel}</span>
                  </h2>
                  <p className="truncate text-sm font-semibold text-ink-800">{o.name}</p>
                  <p className="truncate text-[12.5px] text-ink-500">{[o.style, o.color, `${o.quantity} pcs`, o.season, o.fabricLabel].filter(Boolean).join(" · ")}</p>
                </div>
                <button type="button" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-xl text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label="Close">
                  <X className="size-5" />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <AskMerchandiserButton orderId={o.id} orderCode={o.code} orderName={o.name} merchandiserName={o.merchandiser || null} label="Ask about this order" />
                <Link href={`/sample-orders/${o.id}`} className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">
                  Full order page <ArrowUpRight className="size-4" />
                </Link>
              </div>
            </div>

            <div className="space-y-5 px-6 py-5">
              {/* Summary */}
              <div className="grid grid-cols-[auto_1fr] items-center gap-5 rounded-2xl bg-gradient-to-br from-ink-50 to-white p-4 ring-1 ring-ink-100">
                <RingGauge value={o.progress} tone={o.overdue > 0 || o.slip > 0 ? "rose" : "blue"} size={84} stroke={9}>
                  <span className="text-center">
                    <span className="block font-mono text-lg font-bold text-ink-900">{Math.round(o.progress * 100)}%</span>
                    <span className="block text-[10px] text-ink-500">
                      {o.done}/{o.total} stages
                    </span>
                  </span>
                </RingGauge>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12px]">
                  <div className="col-span-2">
                    <dt className="text-ink-500">Where it is now</dt>
                    <dd className="flex items-center gap-1.5 font-semibold text-ink-900">
                      <MapPin className="size-3.5 shrink-0 text-brand" />
                      <span className="truncate">{o.location}</span>
                      {o.overdue > 0 && (
                        <span className="ml-1 inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-rose-600">
                          <AlarmClock className="size-3" aria-hidden /> {plural(o.overdue, "stage")} overdue
                        </span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-500">Original finish</dt>
                    <dd className="font-semibold text-ink-900">{o.baselineFinish ? formatDate(o.baselineFinish) : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-500">Current finish</dt>
                    <dd className={cn("font-semibold", o.slip > 0 ? "text-rose-700" : "text-ink-900")}>
                      {o.plannedFinish ? formatDate(o.plannedFinish) : "—"}
                      {o.slip > 0 && <span className="ml-1.5 font-mono text-[11px]">(+{o.slip}d)</span>}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-500">Merchandiser</dt>
                    <dd className="font-semibold text-ink-900">{o.merchandiser || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-500">Delivery date</dt>
                    <dd className="font-semibold text-ink-900">{o.deliveryDate ? formatDate(o.deliveryDate) : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-500">Delay recorded</dt>
                    <dd className={cn("font-semibold", o.delayDays > 0 ? "text-orange-700" : "text-ink-900")}>{o.delayDays > 0 ? `${o.delayDays} days` : "None"}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-500">Bulk conversion</dt>
                    <dd className="flex flex-wrap items-center gap-1.5">
                      <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset", TONE[o.conversion.tone].badge)}>{o.conversion.label}</span>
                      {o.conversion.daysLeft !== null && (
                        <span className={cn("font-mono text-[11px] font-bold", o.conversion.daysLeft < 0 ? "text-rose-600" : "text-ink-600")}>
                          {o.conversion.daysLeft < 0 ? `${-o.conversion.daysLeft}d past` : `${o.conversion.daysLeft}d left`}
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
              {(o.conversion.poNumber || o.conversion.reason) && (
                <p className="-mt-2 rounded-xl bg-ink-50 px-3 py-2 text-[12px] text-ink-700">
                  {o.conversion.poNumber && (
                    <>
                      Bulk PO <b className="font-mono">{o.conversion.poNumber}</b>
                      {o.conversion.decidedAt ? ` · ${formatDate(o.conversion.decidedAt)}` : ""}
                    </>
                  )}
                  {o.conversion.reason && <span className="italic">Buyer: “{o.conversion.reason}”</span>}
                </p>
              )}

              {/* Stage by stage */}
              <div>
                <h3 className="mb-3 text-[13px] font-bold tracking-wider text-ink-500 uppercase">Stage by stage</h3>
                <ol className="relative">
                  {o.stages.map((st, i) => (
                    <StageItem key={st.key} order={o} st={st} today={today} last={i === o.stages.length - 1} focused={st.key === focus} />
                  ))}
                </ol>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

function StageItem({ order: o, st, today, last, focused }: { order: TnaOrder; st: TnaStage; today: string; last: boolean; focused: boolean }) {
  const style = HEALTH_STYLE[st.health];
  const open = isOpenHealth(st.health) && st.health !== "not_started";
  const plan = isPlanOnly(st);
  const moved = st.ps !== st.bs || st.pe !== st.be;
  const cell = (label: string, value: string, tone?: string) => (
    <div>
      <p className="text-ink-400">{label}</p>
      <p className={cn("font-mono", tone ?? "text-ink-700")}>{value}</p>
    </div>
  );

  return (
    <li id={`tna-stage-${st.key}`} className={cn("relative flex gap-3 pb-4 last:pb-0", st.parent && "pl-6")}>
      {!last && <span aria-hidden className={cn("absolute top-5 bottom-0 w-0.5 bg-ink-100", st.parent ? "left-[33px]" : "left-[9px]")} />}
      <span
        className={cn("relative mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ring-4 ring-white", open && "animate-pulse")}
        style={{ background: plan ? "#fff" : style.bar, boxShadow: plan ? "inset 0 0 0 2px #98a2b3" : undefined }}
        aria-hidden
      />
      <div className={cn("min-w-0 flex-1 rounded-xl px-3 py-2 ring-1", focused ? "ring-2 ring-brand/50" : "ring-ink-100")} style={{ background: open ? "#f5f9ff" : undefined }}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className={cn("text-ink-900", st.isLeaf ? "font-semibold" : "font-extrabold")}>
            {st.number && <span className="mr-1 font-mono text-[11px] text-ink-400">{st.number}</span>}
            {st.name}
            {!st.isLeaf && <span className="ml-1 text-[11px] font-normal text-ink-500">(from its sub-stages)</span>}
          </p>
          <span className={cn("rounded-md px-1.5 py-0.5 text-[10.5px] font-bold", style.cell, style.text)}>
            {style.label}
            {st.health === "overdue" && st.dueIn < 0 ? ` · ${-st.dueIn}d late` : ""}
            {st.delayDays > 0 ? ` · +${st.delayDays}d` : ""}
          </span>
        </div>
        {st.afterNames.length > 0 && (
          <p className="text-[10.5px] text-ink-400">
            After {st.afterNames.join(", ")} · {st.days} day{st.days === 1 ? "" : "s"}
          </p>
        )}

        <div className="mt-1.5 grid grid-cols-3 gap-2 text-[11px]">
          {cell("Original plan", `${formatDateShort(st.bs)} → ${formatDateShort(st.be)}`)}
          {cell("Current plan", moved ? `${formatDateShort(st.ps)} → ${formatDateShort(st.pe)}` : "Unchanged", moved ? "text-orange-700" : "text-ink-400")}
          {cell(
            "Actual",
            st.as || st.ae ? `${st.as ? formatDateShort(st.as) : "—"} → ${st.ae ? formatDateShort(st.ae) : st.pe < today ? "open, late" : "open"}` : "Not started",
            st.ae ? "text-ink-900" : st.as ? "text-sky-700" : "text-ink-400",
          )}
        </div>

        {st.shiftDays > 0 && !st.ae && <p className="mt-1 text-[10.5px] text-ink-500">Pushed {st.shiftDays}d by delays in earlier stages.</p>}

        {st.delays.length > 0 && (
          <ul className="mt-2 space-y-1 rounded-lg bg-rose-50/70 px-2.5 py-1.5">
            {st.delays.map((d, i) => (
              <li key={i} className="text-[11.5px] leading-snug text-rose-900">
                <b className="font-mono">+{d.days}d</b> · {d.reason}
                <span className="ml-1 text-[10.5px] text-rose-700/70">
                  — {d.byName}, {formatDateShort(d.at)}
                </span>
              </li>
            ))}
          </ul>
        )}

        {st.remarks.length > 0 && (
          <ul className="mt-2 space-y-1">
            {st.remarks.map((r, i) => (
              <li key={i} className="flex gap-1.5 rounded-lg bg-ink-50 px-2 py-1 text-[11.5px] text-ink-700">
                <MessageSquareText className="mt-0.5 size-3 shrink-0 text-ink-400" aria-hidden />
                <span className="min-w-0">
                  <span className="italic">“{r.text}”</span>
                  <span className="ml-1 text-[10.5px] text-ink-400">
                    — {r.byName}, {formatDateShort(r.at)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}

        {st.queries.length > 0 && (
          <ul className="mt-2 space-y-1">
            {st.queries.map((q, i) => (
              <li key={i} className="flex gap-1.5 rounded-lg bg-violet-50 px-2 py-1 text-[11.5px] text-violet-900">
                <Mail className="mt-0.5 size-3 shrink-0 text-violet-500" aria-hidden />
                <span className="min-w-0">
                  <b>{q.subject}</b>
                  <span className="ml-1 text-[10.5px] text-violet-700/70">
                    — {q.byName} → {q.toName || "merchandiser"}, {formatDateShort(q.at)}
                    {q.status !== "sent" ? ` (email not sent${q.error ? `: ${q.error}` : ""})` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10.5px] text-ink-400">{st.by && (st.as || st.ae || st.remarks.length || st.delays.length) ? `Updated by ${st.by}${st.at ? `, ${formatDateShort(st.at)}` : ""}` : ""}</p>
          {st.isLeaf && (
            <AskMerchandiserButton
              orderId={o.id}
              orderCode={o.code}
              orderName={o.name}
              stageKey={st.key}
              stageName={st.name}
              merchandiserName={o.merchandiser || null}
              label="Ask about this stage"
              size="xs"
              variant="ghost"
            />
          )}
        </div>
      </div>
    </li>
  );
}
