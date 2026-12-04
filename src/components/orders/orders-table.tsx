// Shared orders table (server-safe).
import Link from "next/link";
import { BuyerTag, ConversionBadge, LocationPill, PriorityBadge } from "@/components/samples/badges";
import { Table, Td, Th, trHover } from "@/components/ui/primitives";
import { GARMENT_LABEL, SAMPLE_TYPE_LABEL } from "@/lib/domain";
import { cn, formatDateShort, formatNumber } from "@/lib/format";
import type { OrderView } from "@/lib/types";

export function OrdersTable({ orders, showBuyer = true }: { orders: OrderView[]; showBuyer?: boolean }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Style</Th>
          {showBuyer && <Th>Buyer</Th>}
          <Th align="center">Samples</Th>
          <Th>Latest sample</Th>
          <Th>Bulk conversion</Th>
          <Th align="right">Expected qty</Th>
        </tr>
      </thead>
      <tbody>
        {orders.map((o) => (
          <tr key={o.id} className={cn(trHover, "group", o.cancelled && "opacity-55")}>
            <Td>
              <Link href={`/orders/${o.id}`} className="block max-w-[260px]">
                <span className="flex items-center gap-2">
                  <span className="truncate text-[13px] font-bold text-ink-900 group-hover:text-brand">{o.styleNo}</span>
                  <PriorityBadge priority={o.priority} />
                  {o.cancelled && <span className="rounded bg-ink-100 px-1.5 text-[10px] font-bold text-ink-500 uppercase">Dropped</span>}
                </span>
                <span className="block truncate text-[11px] text-ink-500">
                  <span className="font-mono">{o.code}</span> · {o.styleName} · {GARMENT_LABEL[o.garmentType]}
                </span>
              </Link>
            </Td>
            {showBuyer && (
              <Td>
                <BuyerTag buyer={o.buyer} className="max-w-[180px]" />
              </Td>
            )}
            <Td align="center">
              <span className="inline-flex items-center gap-1 font-mono text-[13px] font-semibold text-ink-800 tabular-nums">
                {o.sampleCount}
                {o.delayedSamples > 0 && <span className="rounded bg-rose-50 px-1 text-[10px] text-rose-600">{o.delayedSamples} late</span>}
              </span>
            </Td>
            <Td>
              {o.latestSample ? (
                <Link href={`/samples/${o.latestSample.id}`} className="block hover:opacity-80">
                  <LocationPill location={o.latestSample.location} className="max-w-[220px]" />
                  <span className="mt-0.5 block pl-8 text-[10.5px] text-ink-400">
                    {o.latestSample.code} · {SAMPLE_TYPE_LABEL[o.latestSample.type]}
                    {o.latestSample.round > 1 ? ` R${o.latestSample.round}` : ""}
                  </span>
                </Link>
              ) : (
                <span className="text-xs text-ink-400">No sample planned</span>
              )}
            </Td>
            <Td>
              <ConversionBadge bucket={o.conversion.bucket} />
              <span className="mt-1 block text-[11px] text-ink-500">
                {o.conversion.bucket === "in_window" && `${o.conversion.daysLeft}d left · due ${formatDateShort(o.conversion.dueAt)}`}
                {o.conversion.bucket === "overdue" && `${-(o.conversion.daysLeft ?? 0)}d past window`}
                {(o.conversion.bucket === "converted_on_time" || o.conversion.bucket === "converted_late") && `PO ${o.conversion.poNumber} · ${o.conversion.elapsedDays ?? "—"}d`}
                {o.conversion.bucket === "lost" && (o.conversion.lostReason || "Not converted")}
                {o.conversion.bucket === "not_submitted" && "Final sample not sent yet"}
              </span>
            </Td>
            <Td align="right">
              <span className="font-mono text-[13px] text-ink-700">{o.expectedQty ? formatNumber(o.expectedQty) : "—"}</span>
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
