// Delayed sample rows (overview "top delayed" and pipeline "overdue" lists). Server component.
import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { BuyerTag, DelayChip, LocationPill, SampleTypeBadge } from "@/components/samples/badges";
import { DEPARTMENTS } from "@/lib/domain";
import { cn, formatDateShort } from "@/lib/format";
import type { SampleView } from "@/lib/types";

function slip(s: SampleView) {
  return Math.max(s.delayDays, s.projectedSlipDays);
}

/** Top delayed samples: buyer, current stage, delay and location. */
export function DelayedSampleList({ samples }: { samples: SampleView[] }) {
  return (
    <ul className="divide-y divide-ink-100">
      {samples.map((s) => (
        <li key={s.id}>
          <Link
            href={`/samples/${s.id}`}
            className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 transition-colors hover:bg-brand/[0.035] md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
          >
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <span className="font-mono text-[13px] font-bold text-ink-900 group-hover:text-brand">{s.code}</span>
                <SampleTypeBadge type={s.type} round={s.round} isFinal={s.isFinal} />
              </span>
              <BuyerTag buyer={s.buyer} className="mt-1 text-[12px]" />
            </span>

            <span className="order-last col-span-2 min-w-0 md:order-none md:col-span-1">
              <span className="block truncate text-[13px] font-semibold text-ink-800">{s.current?.name ?? "—"}</span>
              <span className="block truncate text-[11px] text-ink-500">
                {s.styleNo}
                {s.styleName ? ` · ${s.styleName}` : ""}
              </span>
            </span>

            <LocationPill location={s.location} className="hidden md:inline-flex" />

            <span className="flex flex-col items-end gap-1">
              <DelayChip days={slip(s)} />
              <span className="text-[10.5px] whitespace-nowrap text-ink-400">
                {s.delayDays > 0 ? "stage overdue" : "dispatch at risk"}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Overdue samples for one department, with planned vs projected dispatch. */
export function OverdueRows({ samples }: { samples: SampleView[] }) {
  return (
    <ul className="divide-y divide-ink-100">
      {samples.map((s) => {
        const dep = s.current ? DEPARTMENTS[s.current.department] : null;
        return (
          <li key={s.id}>
            <Link
              href={`/samples/${s.id}`}
              className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-5 py-3 transition-colors hover:bg-brand/[0.035] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
            >
              <span className="min-w-0">
                <span className="flex items-center gap-2">
                  <span className="font-mono text-[13px] font-bold text-ink-900 group-hover:text-brand">{s.code}</span>
                  <span className="truncate text-[12px] text-ink-500">{s.styleNo}</span>
                </span>
                <BuyerTag buyer={s.buyer} showCode={false} className="mt-1 text-[12px]" />
              </span>

              <span className="order-last col-span-2 min-w-0 sm:order-none sm:col-span-1">
                <span className="block truncate text-[13px] font-semibold text-ink-800">{s.current?.name ?? "—"}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-500">
                  <span className="whitespace-nowrap">Dispatch {formatDateShort(s.plannedDispatch)}</span>
                  <ArrowRight className="size-3 shrink-0 text-ink-300" aria-hidden />
                  <span className={cn("font-semibold whitespace-nowrap", s.projectedSlipDays > 0 ? "text-rose-600" : "text-emerald-600")}>
                    {formatDateShort(s.projectedDispatch)}
                  </span>
                  {dep && <span className="hidden truncate text-ink-400 lg:inline">· {dep.location}</span>}
                </span>
              </span>

              <span className="flex items-center gap-2">
                <span className="rounded-lg bg-rose-50 px-2 py-1 text-right ring-1 ring-rose-600/15">
                  <span className="block font-mono text-sm leading-none font-bold text-rose-700 tabular-nums">{s.delayDays}</span>
                  <span className="block text-[9.5px] font-semibold tracking-wide text-rose-600/80 uppercase">{s.delayDays === 1 ? "day late" : "days late"}</span>
                </span>
                <ChevronRight className="size-4 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
