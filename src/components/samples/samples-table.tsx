// Shared samples table (server-safe).
import Link from "next/link";
import { Table, Td, Th, trHover } from "@/components/ui/primitives";
import { GARMENT_LABEL } from "@/lib/domain";
import { cn, formatDateShort, formatNumber } from "@/lib/format";
import type { SampleView } from "@/lib/types";
import { BuyerTag, DelayChip, LocationPill, PriorityBadge, SampleStatusBadge, SampleTypeBadge } from "./badges";
import { StageStrip } from "./stage-visuals";

export function SamplesTable({ samples, showBuyer = true, showOrder = true, compact = false }: { samples: SampleView[]; showBuyer?: boolean; showOrder?: boolean; compact?: boolean }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Sample</Th>
          {showOrder && <Th>Style</Th>}
          {showBuyer && <Th>Buyer</Th>}
          <Th>Where now</Th>
          <Th className="min-w-[160px]">Progress</Th>
          <Th>Dispatch</Th>
          <Th>Status</Th>
        </tr>
      </thead>
      <tbody>
        {samples.map((s) => {
          const late = s.delayDays > 0 || s.projectedSlipDays > 0;
          return (
            <tr key={s.id} className={cn(trHover, "group")}>
              <Td>
                <Link href={`/samples/${s.id}`} className="block">
                  <span className="flex items-center gap-2">
                    <span className="font-mono text-[13px] font-bold text-ink-900 group-hover:text-brand">{s.code}</span>
                    <PriorityBadge priority={s.priority} />
                  </span>
                  <span className="mt-1 block">
                    <SampleTypeBadge type={s.type} round={s.round} isFinal={s.isFinal} />
                  </span>
                </Link>
              </Td>
              {showOrder && (
                <Td>
                  <Link href={`/orders/${s.orderId}`} className="block max-w-[220px] hover:text-brand">
                    <span className="block truncate text-[13px] font-semibold text-ink-800">{s.styleNo}</span>
                    <span className="block truncate text-[11px] text-ink-500">
                      {s.styleName || GARMENT_LABEL[s.garmentType]} · {formatNumber(s.quantity)} pcs
                    </span>
                  </Link>
                </Td>
              )}
              {showBuyer && (
                <Td>
                  <BuyerTag buyer={s.buyer} showCode={!compact} className="max-w-[180px]" />
                </Td>
              )}
              <Td>
                <LocationPill location={s.location} className="max-w-[220px]" />
              </Td>
              <Td>
                <StageStrip stages={s.stages} />
                <p className="mt-1 text-[11px] text-ink-500">
                  {s.completedCount}/{s.totalCount} stages
                  {s.current && s.current.delayDays > 0 && <span className="font-semibold text-rose-600"> · {s.current.name} {s.current.delayDays}d over</span>}
                </p>
              </Td>
              <Td>
                {s.actualDispatch ? (
                  <span className="text-[13px] text-ink-700">
                    Sent {formatDateShort(s.actualDispatch)}
                    <span className="block text-[11px] text-ink-500">plan {formatDateShort(s.plannedDispatch)}</span>
                  </span>
                ) : (
                  <span className="text-[13px] text-ink-700">
                    {formatDateShort(s.plannedDispatch)}
                    <span className="block">
                      {s.status === "cancelled" ? <span className="text-[11px] text-ink-400">—</span> : late ? <DelayChip days={Math.max(s.delayDays, s.projectedSlipDays)} /> : <span className="text-[11px] font-semibold text-emerald-600">On plan</span>}
                    </span>
                  </span>
                )}
              </Td>
              <Td>
                <SampleStatusBadge status={s.status} />
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
