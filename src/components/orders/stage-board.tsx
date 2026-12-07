"use client";

// The stage list of ONE sample order. Merchandiser mode: Done (→ forward),
// Delay (only once overdue), Remarks, Reopen, costing files. Read-only mode
// (MD / admin): the same information plus MD questions and "Ask merchandiser".
import { CornerDownRight, Lock, Mail, MessageSquareText, Repeat2 } from "lucide-react";
import { STATUS } from "@/components/charts/palette";
import { FileList } from "@/components/files/file-list";
import { AskMerchandiserButton } from "@/components/mail/ask-merchandiser";
import { CONVERSION_META, FABRIC_TYPES, type StageHealth } from "@/lib/domain";
import { cn, formatDateShort, formatDateTime, formatNumber } from "@/lib/format";
import type { OrderView, StageView } from "@/lib/types";
import { ConversionBadge, DelayChip, StageHealthBadge } from "./badges";
import { ConversionActions } from "./stage-board-conversion";
import { CostingFilesButton, DelayButton, DoneButton, ReopenStageButton, RemarksButton } from "./stage-board-dialogs";

/** Stage state colours (status palette, always shown with a text label). */
export const HEALTH_COLOR: Record<StageHealth, string> = {
  done_on_time: STATUS.good,
  done_delayed: STATUS.serious,
  in_progress: "#257de0",
  due_soon: STATUS.warning,
  due_today: STATUS.warning,
  overdue: STATUS.critical,
  not_started: STATUS.neutral,
  upcoming: STATUS.neutral,
};

function rangeLabel(s: StageView) {
  if (s.minDays && s.minDays < s.days) return `${s.minDays}–${s.days} days`;
  return `${s.days} day${s.days === 1 ? "" : "s"}`;
}

function dueText(s: StageView) {
  if (s.status === "done") return null;
  if (s.dueInDays < 0) return `${-s.dueInDays}d overdue`;
  if (s.dueInDays === 0) return "due today";
  return `due in ${s.dueInDays}d`;
}

export function StageBoard({ order, today, mode }: { order: OrderView; today: string; mode: "edit" | "view" }) {
  const closed = order.state === "cancelled" || order.state === "converted" || order.state === "rejected";
  return (
    <div>
      {closed && (
        <p className="mb-3 rounded-xl border border-ink-200 bg-ink-50 px-3.5 py-2.5 text-[12.5px] text-ink-600">
          {order.state === "cancelled"
            ? `This sample order is cancelled${order.cancelReason ? `: ${order.cancelReason}` : ""}. Stages are read-only.`
            : `Order Confirmation is marked ${CONVERSION_META[order.conversion.status].label} (${CONVERSION_META[order.conversion.status].hint.toLowerCase()}). The other stages are read-only; set it back to Pending to change them.`}
        </p>
      )}
      <ol className="space-y-2">
        {order.stages.map((s) => (
          <StageRow key={s.key} order={order} stage={s} today={today} mode={mode} closed={closed} />
        ))}
      </ol>
    </div>
  );
}

function StageRow({ order, stage: s, today, mode, closed }: { order: OrderView; stage: StageView; today: string; mode: "edit" | "view"; closed: boolean }) {
  const color = HEALTH_COLOR[s.health];
  const group = !s.isLeaf;
  const isConfirmation = s.role === "confirmation";
  const isCosting = s.role === "costing";
  const outline = s.health === "upcoming" || s.health === "not_started";
  const due = dueText(s);

  return (
    <li
      id={`stage-${s.key}`}
      className={cn(
        "@container relative scroll-mt-24 rounded-2xl border bg-white/85 p-3.5 transition-colors",
        s.parent && "ml-5 sm:ml-9",
        s.health === "overdue" ? "border-rose-200 bg-rose-50/40" : s.status === "in_progress" ? "border-sky-200 bg-sky-50/30" : "border-ink-100",
        group && "bg-ink-50/70",
      )}
    >
      {s.parent && <CornerDownRight className="absolute top-4 -left-5 size-4 text-ink-300 sm:-left-7" aria-hidden />}
      <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-start">
        <div className="flex min-w-0 flex-1 gap-3">
          {/* number dot */}
          <span
            className={cn(
              "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full font-mono text-[11px] font-bold",
              outline ? "bg-white text-ink-500" : "text-white",
              s.health === "overdue" && "animate-pulse",
            )}
            style={outline ? { boxShadow: `inset 0 0 0 2px ${color}` } : { background: color }}
            aria-hidden
          >
            {s.number}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className={cn("font-semibold text-ink-900", group && "font-bold")}>{s.name}</p>
              {group ? (
                <span className="rounded-md bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-ink-500 ring-1 ring-ink-200">
                  {FABRIC_TYPES[order.fabricType].label} · finishes with its sub-stages
                </span>
              ) : null}
              {/* A decided Order Confirmation shows its bulk status (Done / Cancelled) below instead of "Done on time". */}
              {!(isConfirmation && (order.conversion.status === "converted" || order.conversion.status === "rejected")) && <StageHealthBadge health={s.health} />}
              <DelayChip days={s.delayDays} />
              {s.shiftDays > 0 && (
                <span className="text-[11px] font-medium text-ink-500" title="Moved later because an earlier stage was delayed">
                  moved +{s.shiftDays}d by earlier delays
                </span>
              )}
            </div>

            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px] @lg:grid-cols-[auto_minmax(0,1fr)_auto_auto] @lg:gap-x-6">
              <div className="min-w-0">
                <dt className="text-ink-400">Planned</dt>
                <dd className="font-mono whitespace-nowrap text-ink-700">
                  {formatDateShort(s.plannedStart)} → {formatDateShort(s.plannedEnd)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-ink-400">Timeline</dt>
                <dd className="truncate text-ink-700" title={`${rangeLabel(s)} from ${s.afterNames.join(" / ")}`}>
                  {rangeLabel(s)} · from {s.afterNames.join(" / ")}
                </dd>
              </div>
              <div>
                <dt className="text-ink-400">Started</dt>
                <dd className="font-mono text-ink-700">{s.actualStart ? formatDateShort(s.actualStart) : "—"}</dd>
              </div>
              <div>
                <dt className="text-ink-400">Completed</dt>
                <dd className={cn("font-mono", s.actualEnd ? "text-ink-900" : s.health === "overdue" ? "font-semibold text-rose-600" : "text-ink-500")}>
                  {s.actualEnd ? formatDateShort(s.actualEnd) : (due ?? "—")}
                </dd>
              </div>
            </dl>

            {s.delays.length > 0 && (
              <ul className="mt-2 space-y-1">
                {s.delays.map((d) => (
                  <li key={d.id} className="flex gap-2 rounded-lg bg-rose-50/80 px-2.5 py-1.5 text-[12px] text-rose-900 ring-1 ring-rose-100">
                    <span className="shrink-0 font-mono font-bold">+{d.days}d</span>
                    <span className="min-w-0">
                      {d.reason}
                      <span className="ml-1.5 text-[11px] text-rose-700/70">
                        · {d.byName}, {formatDateTime(d.at)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {s.lastRemark && (
              <p className="mt-2 flex gap-1.5 rounded-lg bg-violet-50/70 px-2.5 py-1.5 text-[12px] text-ink-700 ring-1 ring-violet-100">
                <MessageSquareText className="mt-0.5 size-3.5 shrink-0 text-violet-500" aria-hidden />
                <span className="min-w-0">
                  {s.lastRemark.text}
                  <span className="ml-1.5 text-[11px] text-ink-400">
                    · {s.lastRemark.byName}, {formatDateTime(s.lastRemark.at)}
                    {s.remarks.length > 1 ? ` · ${s.remarks.length} remarks` : ""}
                  </span>
                </span>
              </p>
            )}

            {isCosting && s.files.length > 0 && <FileList files={s.files} className="mt-2" />}

            {isConfirmation && <ConversionLine order={order} />}

            {mode === "view" && s.queries.length > 0 && (
              <ul className="mt-2 space-y-1">
                {s.queries.map((q) => (
                  <li key={q.id} className="flex gap-1.5 rounded-lg bg-sky-50/70 px-2.5 py-1.5 text-[12px] text-ink-700 ring-1 ring-sky-100">
                    <Mail className="mt-0.5 size-3.5 shrink-0 text-sky-600" aria-hidden />
                    <span className="min-w-0">
                      <b className="font-semibold">{q.subject}</b>
                      <span className="ml-1.5 text-[11px] text-ink-400">
                        · {q.byName} → {q.toName || "merchandiser"}, {formatDateTime(q.at)}
                        {q.status !== "sent" ? ` · email not sent${q.error ? `: ${q.error}` : ""}` : ""}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {s.updatedByName && s.updatedAt && (
              <p className="mt-1.5 text-[10.5px] text-ink-400">
                Last updated by {s.updatedByName}, {formatDateTime(s.updatedAt)}
              </p>
            )}
          </div>
        </div>

        {/* actions */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-11 @3xl:max-w-[340px] @3xl:justify-end @3xl:pl-0">
          {mode === "edit" ? <EditActions order={order} stage={s} today={today} closed={closed} /> : <ViewActions order={order} stage={s} />}
        </div>
      </div>
    </li>
  );
}

function EditActions({ order, stage: s, today, closed }: { order: OrderView; stage: StageView; today: string; closed: boolean }) {
  const isConfirmation = s.role === "confirmation";
  const isCosting = s.role === "costing";
  if (!s.isLeaf) return <RemarksButton order={order} stage={s} readOnly={closed} />;
  // Order Confirmation: Done / Cancel / Pending (locked until the Costing Sheet is done) + Remarks.
  if (isConfirmation) {
    return (
      <>
        <ConversionActions order={order} today={today} />
        <RemarksButton order={order} stage={s} readOnly={order.cancelled} />
      </>
    );
  }
  if (closed) {
    return (
      <>
        {isCosting && <CostingFilesButton order={order} stage={s} readOnly />}
        <RemarksButton order={order} stage={s} readOnly />
      </>
    );
  }
  if (s.status === "done") {
    return (
      <>
        {isCosting && <CostingFilesButton order={order} stage={s} />}
        <RemarksButton order={order} stage={s} />
        <ReopenStageButton order={order} stage={s} />
      </>
    );
  }
  return (
    <>
      <DoneButton order={order} stage={s} today={today} />
      <DelayButton order={order} stage={s} today={today} />
      <RemarksButton order={order} stage={s} />
      {isCosting && <CostingFilesButton order={order} stage={s} />}
    </>
  );
}

/** Bulk conversion status on the Order Confirmation row (shown in every portal). */
function ConversionLine({ order }: { order: OrderView }) {
  const c = order.conversion;
  if (order.cancelled) return null;
  if (c.status === "not_reached")
    return (
      <p className="mt-2 flex items-center gap-1.5 text-[12px] text-ink-500">
        <Lock className="size-3.5 text-ink-400" aria-hidden /> Opens when the Costing Sheet stage is done
      </p>
    );
  let detail: string | null = null;
  if (c.status === "converted") detail = [c.poNumber && `PO ${c.poNumber}`, c.poQty && `${formatNumber(c.poQty)} pcs`].filter(Boolean).join(" · ") || null;
  else if (c.daysLeft !== null) detail = c.daysLeft >= 0 ? `${c.daysLeft}d left in the 45-day window` : `${-c.daysLeft}d past the 45-day window`;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-600">
      <span className="inline-flex items-center gap-1 font-medium text-ink-500">
        <Repeat2 className="size-3.5 text-emerald-600" aria-hidden /> Bulk conversion
      </span>
      <ConversionBadge status={c.status} />
      <span className="text-ink-500">
        {CONVERSION_META[c.status].hint}
        {detail && (
          <>
            {" · "}
            <span className={cn("font-medium", c.daysLeft !== null && c.daysLeft < 0 ? "text-rose-700" : "text-ink-700")}>{detail}</span>
          </>
        )}
      </span>
    </p>
  );
}

function ViewActions({ order, stage: s }: { order: OrderView; stage: StageView }) {
  return (
    <>
      {s.role === "costing" && <CostingFilesButton order={order} stage={s} readOnly />}
      <RemarksButton order={order} stage={s} readOnly />
      {s.isLeaf && (
        <AskMerchandiserButton
          orderId={order.id}
          orderCode={order.code}
          orderName={order.name}
          stageKey={s.key}
          stageName={s.name}
          merchandiserName={order.merchandiser?.name ?? null}
          size="xs"
          variant="secondary"
          label="Ask"
        />
      )}
    </>
  );
}

/** One-line legend for the stage board colours (text + colour, never colour alone). */
export function StageLegend({ className }: { className?: string }) {
  const items: Array<{ label: string; color: string; outline?: boolean }> = [
    { label: "Done on time", color: STATUS.good },
    { label: "Done after delay", color: STATUS.serious },
    { label: "In progress", color: "#257de0" },
    { label: "Due soon / today", color: STATUS.warning },
    { label: "Overdue", color: STATUS.critical },
    { label: "Not started", color: STATUS.neutral, outline: true },
  ];
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-500", className)} aria-label="Stage colours">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={i.outline ? { boxShadow: `inset 0 0 0 2px ${i.color}` } : { background: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
