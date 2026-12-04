// Period presets (links) + custom from/to range (GET form). Server component, no client JS of its own.
import Form from "next/form";
import Link from "next/link";
import { CalendarRange } from "lucide-react";
import { cn } from "@/lib/format";
import type { Period, PresetKey } from "@/lib/server/analytics";

const dateInput =
  "h-9 rounded-xl border border-ink-200 bg-white/90 px-2.5 text-[13px] text-ink-800 shadow-[inset_0_1px_2px_rgb(16_24_40/0.04)] transition-all hover:border-ink-300 focus:border-brand/60 focus:ring-4 focus:ring-brand/10 focus:outline-none";

export function PeriodFilter({
  basePath,
  period,
  presets,
}: {
  basePath: string;
  period: Period;
  presets: Array<{ key: PresetKey; label: string; from: string; to: string }>;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <nav aria-label="Period" className="scroll-thin flex items-center gap-1 overflow-x-auto rounded-2xl bg-white/70 p-1 shadow-card ring-1 ring-ink-200/60">
        {presets.map((p) => {
          const on = period.preset === p.key;
          return (
            <Link
              key={p.key}
              href={`${basePath}?from=${p.from}&to=${p.to}`}
              aria-current={on ? "page" : undefined}
              scroll={false}
              className={cn(
                "shrink-0 rounded-xl px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-all",
                on ? "bg-ink-900 text-white shadow-md" : "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
              )}
            >
              {p.label}
            </Link>
          );
        })}
      </nav>
      <Form key={`${period.from}_${period.to}`} action={basePath} scroll={false} className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-white/70 p-1 pl-2.5 shadow-card ring-1 ring-ink-200/60">
        <CalendarRange className="size-4 shrink-0 text-brand" aria-hidden />
        <label className="sr-only" htmlFor="period-from">
          From
        </label>
        <input id="period-from" type="date" name="from" defaultValue={period.from} className={dateInput} />
        <span className="text-xs text-ink-400">to</span>
        <label className="sr-only" htmlFor="period-to">
          To
        </label>
        <input id="period-to" type="date" name="to" defaultValue={period.to} className={dateInput} />
        <button type="submit" className="h-9 rounded-xl bg-ink-900 px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-ink-800 focus-visible:ring-4 focus-visible:ring-brand/20 focus-visible:outline-none">
          Apply
        </button>
      </Form>
    </div>
  );
}
