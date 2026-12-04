// Period presets + custom range for the sample-room reports. Server-safe:
// presets are links and the custom range is a plain GET form.
import Link from "next/link";
import { CalendarRange } from "lucide-react";
import { cn } from "@/lib/format";
import { buttonStyles } from "@/components/ui/primitives";

type Preset = { key: string; label: string };

export function PeriodFilter({
  basePath,
  presets,
  active,
  from,
  to,
  today,
  keep = {},
}: {
  basePath: string;
  presets: Preset[];
  /** Active preset key, or "custom". */
  active: string;
  from: string;
  to: string;
  today: string;
  /** Other params to carry along (e.g. sort). */
  keep?: Record<string, string | undefined>;
}) {
  const href = (preset: string) => {
    const qs = new URLSearchParams();
    qs.set("preset", preset);
    for (const [k, v] of Object.entries(keep)) if (v) qs.set(k, v);
    return `${basePath}?${qs.toString()}`;
  };

  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      <nav className="scroll-thin flex items-center gap-1 overflow-x-auto rounded-2xl bg-white/70 p-1 shadow-card ring-1 ring-ink-200/60" aria-label="Period">
        {presets.map((p) => {
          const on = p.key === active;
          return (
            <Link
              key={p.key}
              href={href(p.key)}
              scroll={false}
              aria-current={on ? "page" : undefined}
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
      <form method="get" action={basePath} className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-white/70 p-1 pl-3 shadow-card ring-1 ring-ink-200/60">
        <CalendarRange className={cn("size-4", active === "custom" ? "text-brand" : "text-ink-400")} aria-hidden />
        {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <label className="sr-only" htmlFor="period-from">
          From
        </label>
        <input
          id="period-from"
          type="date"
          name="from"
          defaultValue={from}
          max={today}
          className="h-8 rounded-lg border border-ink-200 bg-white px-2 font-mono text-[12.5px] text-ink-800 tabular-nums focus:border-brand/50 focus:ring-4 focus:ring-brand/10 focus:outline-none"
        />
        <span className="text-xs text-ink-400">to</span>
        <label className="sr-only" htmlFor="period-to">
          To
        </label>
        <input
          id="period-to"
          type="date"
          name="to"
          defaultValue={to}
          max={today}
          className="h-8 rounded-lg border border-ink-200 bg-white px-2 font-mono text-[12.5px] text-ink-800 tabular-nums focus:border-brand/50 focus:ring-4 focus:ring-brand/10 focus:outline-none"
        />
        <button type="submit" className={buttonStyles(active === "custom" ? "dark" : "secondary", "xs", "h-8")}>
          Apply
        </button>
      </form>
    </div>
  );
}
