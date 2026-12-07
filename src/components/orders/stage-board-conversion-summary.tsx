// Read-only summary of a sample order's bulk conversion (Pending / Done / Cancelled), with
// the merchandiser's actions when allowed. Server-safe (no hooks); renders the client ConversionActions.
import type { ReactNode } from "react";
import { ConversionBadge } from "@/components/orders/badges";
import { ConversionActions } from "@/components/orders/stage-board-conversion";
import { KeyValue } from "@/components/ui/primitives";
import { CONVERSION_META, isConversionPending } from "@/lib/domain";
import { cn, formatDate, formatNumber } from "@/lib/format";
import type { OrderView } from "@/lib/types";

export function ConversionDetails({ order: o, today, canConvert }: { order: OrderView; today: string; canConvert: boolean }) {
  const c = o.conversion;
  const oc = o.stages.find((s) => s.role === "confirmation");
  const pending = isConversionPending(c.status);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ConversionBadge status={c.status} />
        <span className="text-[12.5px] text-ink-500">{CONVERSION_META[c.status].hint}</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        {c.status === "not_reached" ? (
          <KeyValue label="Opens" className="col-span-2">
            {oc ? `${formatDate(oc.plannedStart)} (when the Costing Sheet is done)` : "When the Costing Sheet is done"}
          </KeyValue>
        ) : (
          <>
            <KeyValue label="Reached">{formatDate(c.reachedAt)}</KeyValue>
            {pending ? (
              <KeyValue label="Window ends">
                <span className={cn(c.daysLeft !== null && c.daysLeft < 0 && "text-rose-700")}>
                  {formatDate(c.dueAt)}
                  {c.daysLeft !== null && <span className="ml-1 text-[11px] text-ink-500">({c.daysLeft < 0 ? `${-c.daysLeft}d overdue` : `${c.daysLeft}d left`})</span>}
                </span>
              </KeyValue>
            ) : (
              <KeyValue label={c.status === "converted" ? "Done on" : "Cancelled on"}>{formatDate(c.decidedAt)}</KeyValue>
            )}
          </>
        )}
        {pending && c.respondedAt && <KeyValue label="Last update">{formatDate(c.respondedAt)}</KeyValue>}
        {c.status === "converted" && (
          <>
            <KeyValue label="Bulk PO">{c.poNumber || "—"}</KeyValue>
            <KeyValue label="PO quantity">{c.poQty ? `${formatNumber(c.poQty)} pcs` : "—"}</KeyValue>
          </>
        )}
        {c.byName && c.status !== "not_reached" && <KeyValue label="Updated by">{c.byName}</KeyValue>}
      </dl>
      {pending && c.response && <Quote label="Latest update">{c.response}</Quote>}
      {c.status === "rejected" && c.reason && <Quote label="Why not converted">{c.reason}</Quote>}
      {o.cancelled && <p className="text-[12.5px] text-ink-500">The sample order is cancelled, so its bulk conversion is frozen.</p>}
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
