// Read-only summary of a sample order's bulk conversion, with the merchandiser's
// actions when allowed. Server-safe (no hooks); renders the client ConversionActions.
import type { ReactNode } from "react";
import { ConversionBadge } from "@/components/orders/badges";
import { ConversionActions } from "@/components/orders/stage-board-conversion";
import { KeyValue } from "@/components/ui/primitives";
import { cn, formatDate, formatNumber } from "@/lib/format";
import type { OrderView } from "@/lib/types";

export function ConversionDetails({ order: o, today, canConvert }: { order: OrderView; today: string; canConvert: boolean }) {
  const c = o.conversion;
  const oc = o.stages.find((s) => s.role === "confirmation");
  const open = c.status === "awaiting" || c.status === "responded";
  return (
    <div className="space-y-3">
      <ConversionBadge status={c.status} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        {c.status === "not_reached" ? (
          <KeyValue label="Opens" className="col-span-2">
            {oc ? `${formatDate(oc.plannedStart)} (when the costing sheet is done)` : "When the costing sheet is done"}
          </KeyValue>
        ) : (
          <>
            <KeyValue label="Reached">{formatDate(c.reachedAt)}</KeyValue>
            {open ? (
              <KeyValue label="Window ends">
                <span className={cn(c.daysLeft !== null && c.daysLeft < 0 && "text-rose-700")}>
                  {formatDate(c.dueAt)}
                  {c.daysLeft !== null && <span className="ml-1 text-[11px] text-ink-500">({c.daysLeft < 0 ? `${-c.daysLeft}d overdue` : `${c.daysLeft}d left`})</span>}
                </span>
              </KeyValue>
            ) : (
              <KeyValue label="Decided">{formatDate(c.decidedAt)}</KeyValue>
            )}
          </>
        )}
        {c.respondedAt && <KeyValue label="Response on">{formatDate(c.respondedAt)}</KeyValue>}
        {c.status === "converted" && (
          <>
            <KeyValue label="Bulk PO">{c.poNumber || "—"}</KeyValue>
            <KeyValue label="PO quantity">{c.poQty ? `${formatNumber(c.poQty)} pcs` : "—"}</KeyValue>
          </>
        )}
        {c.byName && c.status !== "not_reached" && <KeyValue label="Updated by">{c.byName}</KeyValue>}
      </dl>
      {c.response && <Quote label="Buyer response">{c.response}</Quote>}
      {c.status === "rejected" && c.reason && <Quote label="Reason">{c.reason}</Quote>}
      {o.cancelled && <p className="text-[12.5px] text-ink-500">The order is cancelled, so the bulk decision is frozen.</p>}
      {canConvert && !o.cancelled && c.status !== "not_reached" && (
        <div className="border-t border-ink-100 pt-3">
          <ConversionActions order={o} today={today} size="sm" />
        </div>
      )}
    </div>
  );
}

export function Quote({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl bg-ink-50 px-3.5 py-2.5">
      <p className="text-[11px] font-semibold tracking-wide text-ink-400 uppercase">{label}</p>
      <p className="mt-0.5 text-[13px] whitespace-pre-line text-ink-700">{children}</p>
    </div>
  );
}
