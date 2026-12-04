// Buyer → order → sample drill-down using native <details> (no client JS). Server component.
import Link from "next/link";
import { ChevronRight, FolderKanban } from "lucide-react";
import { seriesColor } from "@/components/charts/palette";
import { ConversionBadge, DelayChip, LocationPill, SampleStatusBadge, SampleTypeBadge } from "@/components/samples/badges";
import { StageStrip } from "@/components/samples/stage-visuals";
import { Badge } from "@/components/ui/primitives";
import { GARMENT_LABEL } from "@/lib/domain";
import { cn } from "@/lib/format";
import type { PipelineBuyer } from "@/lib/server/analytics";
import type { SampleView } from "@/lib/types";

const LIVE = new Set(["planned", "in_progress", "on_hold"]);

function SampleLine({ s }: { s: SampleView }) {
  const live = LIVE.has(s.status);
  const slip = Math.max(s.delayDays, s.projectedSlipDays);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-2.5 md:grid-cols-[minmax(150px,0.9fr)_minmax(160px,1.2fr)_minmax(150px,1fr)_120px_86px]">
      <span className="flex min-w-0 items-center gap-2">
        <Link href={`/samples/${s.id}`} className="font-mono text-[13px] font-bold text-ink-900 hover:text-brand hover:underline">
          {s.code}
        </Link>
        <SampleTypeBadge type={s.type} round={s.round} isFinal={s.isFinal} />
      </span>
      <span className="order-last col-span-2 min-w-0 md:order-none md:col-span-1">
        <StageStrip stages={s.stages} />
        <span className="mt-1 block text-[11px] text-ink-500">
          {s.completedCount}/{s.totalCount} stages{s.current ? ` · ${s.current.name}` : ""}
        </span>
      </span>
      <LocationPill location={s.location} className="hidden md:inline-flex" />
      <span className="hidden md:block">
        <SampleStatusBadge status={s.status} />
      </span>
      <span className="text-right">{live ? <DelayChip days={slip} /> : <span className="md:hidden"><SampleStatusBadge status={s.status} /></span>}</span>
    </li>
  );
}

export function PipelineTree({ tree }: { tree: PipelineBuyer[] }) {
  const anyDelayed = tree.some((b) => b.delayed > 0);
  return (
    <div className="space-y-3">
      {tree.map((b, i) => (
        <details key={b.buyer.id} open={b.delayed > 0 || (!anyDelayed && i === 0)} className="group glass-card overflow-hidden transition-shadow duration-300 hover:shadow-lift">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 select-none [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 shrink-0 text-ink-400 transition-transform duration-200 group-open:rotate-90" aria-hidden />
            <span className="size-3 shrink-0 rounded-[4px] ring-2 ring-white" style={{ background: seriesColor(b.buyer.colorIndex) }} aria-hidden />
            <span className="min-w-0">
              <span className="font-bold tracking-tight text-ink-900">{b.buyer.name}</span>
              <span className="ml-2 font-mono text-[11px] text-ink-400">{b.buyer.code}</span>
              {b.buyer.country && <span className="ml-2 text-[11px] text-ink-400">{b.buyer.country}</span>}
            </span>
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
              <Badge tone="violet">
                {b.orders.length} {b.orders.length === 1 ? "style" : "styles"}
              </Badge>
              <Badge tone="blue">{b.live} in work</Badge>
              {b.delayed > 0 ? (
                <Badge tone="rose" dot pulse>
                  {b.delayed} delayed
                </Badge>
              ) : (
                <Badge tone="emerald">On plan</Badge>
              )}
            </span>
          </summary>

          <div className="space-y-4 border-t border-ink-100 bg-white/40 px-5 py-4">
            {b.orders.map(({ order: o, samples, delayed }) => (
              <section key={o.id} className={cn("rounded-xl border bg-white/70 px-4 py-3", delayed > 0 ? "border-rose-200/80" : "border-ink-100")}>
                <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="grid size-7 place-items-center rounded-lg bg-violet-50 text-violet-600 ring-1 ring-violet-100">
                    <FolderKanban className="size-3.5" aria-hidden />
                  </span>
                  <Link href={`/orders/${o.id}`} className="font-mono text-[13px] font-bold text-ink-900 hover:text-brand hover:underline">
                    {o.styleNo}
                  </Link>
                  <span className="min-w-0 truncate text-[13px] text-ink-600">{o.styleName}</span>
                  <span className="text-[11px] text-ink-400">
                    {GARMENT_LABEL[o.garmentType]} · {o.code}
                  </span>
                  <span className="ml-auto">
                    <ConversionBadge bucket={o.conversion.bucket} />
                  </span>
                </header>
                {samples.length ? (
                  <ul className="mt-2 divide-y divide-ink-100">
                    {samples.map((s) => (
                      <SampleLine key={s.id} s={s} />
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-500">No samples planned for this style yet.</p>
                )}
              </section>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
