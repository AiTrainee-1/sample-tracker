// 45-day conversion window lists (open windows and not-converted). Server component.
import Link from "next/link";
import { BuyerTag } from "@/components/samples/badges";
import { ProgressBar } from "@/components/ui/primitives";
import { cn, formatDateShort } from "@/lib/format";
import type { WindowRow } from "@/lib/server/analytics";

export function OpenWindowsList({ rows }: { rows: WindowRow[] }) {
  return (
    <ul className="divide-y divide-ink-100">
      {rows.map(({ order: o, daysLeft, consumed }) => {
        const urgent = daysLeft < 10;
        return (
          <li key={o.id}>
            <Link href={`/orders/${o.id}`} className="group block px-5 py-3 transition-colors hover:bg-brand/[0.035]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2">
                    <span className="font-mono text-[13px] font-bold text-ink-900 group-hover:text-brand">{o.styleNo}</span>
                    <span className="truncate text-[12px] text-ink-500">{o.styleName}</span>
                  </p>
                  <BuyerTag buyer={o.buyer} showCode={false} className="mt-1 text-[12px]" />
                </div>
                <div className="shrink-0 text-right">
                  <p className={cn("font-mono text-lg leading-none font-bold tabular-nums", urgent ? "text-amber-600" : "text-sky-700")}>{daysLeft}</p>
                  <p className="mt-0.5 text-[10px] font-semibold tracking-wide text-ink-400 uppercase">{daysLeft === 1 ? "day left" : "days left"}</p>
                </div>
              </div>
              <ProgressBar value={consumed} tone={urgent ? "amber" : "sky"} className="mt-2.5 h-2" label={`${Math.round(consumed * 100)}% of the window used`} />
              <p className="mt-1.5 flex justify-between text-[11px] text-ink-500">
                <span>Submitted {formatDateShort(o.conversion.finalSubmittedAt)}</span>
                <span>Due {formatDateShort(o.conversion.dueAt)}</span>
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function OverdueWindowsList({ rows }: { rows: WindowRow[] }) {
  return (
    <ul className="divide-y divide-ink-100">
      {rows.map(({ order: o, daysLeft, elapsed }) => (
        <li key={o.id}>
          <Link href={`/orders/${o.id}`} className="group flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-brand/[0.035]">
            <div className="min-w-0">
              <p className="flex items-center gap-2">
                <span className="font-mono text-[13px] font-bold text-ink-900 group-hover:text-brand">{o.styleNo}</span>
                <span className="truncate text-[12px] text-ink-500">{o.styleName}</span>
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-500">
                <BuyerTag buyer={o.buyer} showCode={false} className="text-[12px]" />
                <span>
                  Submitted {formatDateShort(o.conversion.finalSubmittedAt)} · {elapsed} days ago
                </span>
              </p>
            </div>
            <span className="shrink-0 rounded-lg bg-rose-50 px-2 py-1 text-right ring-1 ring-rose-600/15">
              <span className="block font-mono text-sm leading-none font-bold text-rose-700 tabular-nums">{-daysLeft}</span>
              <span className="block text-[9.5px] font-semibold tracking-wide text-rose-600/80 uppercase">days over</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
