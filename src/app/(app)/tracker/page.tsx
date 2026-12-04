import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, MapPinned, Plane } from "lucide-react";
import { BuyerTag, DelayChip, PriorityBadge, SampleTypeBadge, StageHealthBadge } from "@/components/samples/badges";
import { StageStrip } from "@/components/samples/stage-visuals";
import { FilterBar, FilterSelect, FilterTabs } from "@/components/ui/filters";
import { Icon } from "@/components/ui/icon";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { requireUser } from "@/lib/dal";
import { DEPARTMENT_KEYS, DEPARTMENTS, type Tone } from "@/lib/domain";
import { cn, diffDays, formatDateShort } from "@/lib/format";
import { getToday, listBuyers, loadSamples } from "@/lib/server/data";
import type { SampleView } from "@/lib/types";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Sample locator" };

type Column = { key: string; label: string; location: string; icon: string; tone: Tone; samples: SampleView[] };

function SampleCard({ s, today }: { s: SampleView; today: string }) {
  const since = s.status === "submitted" ? s.actualDispatch : s.current?.actualStart;
  const days = since ? diffDays(since, today) : null;
  const late = Math.max(s.delayDays, s.projectedSlipDays);
  return (
    <Link
      href={`/samples/${s.id}`}
      className={cn(
        "group block rounded-2xl border bg-white/90 p-3 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift",
        late > 0 ? "border-rose-200" : "border-white/80",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[12px] font-bold text-ink-900 group-hover:text-brand">{s.code}</span>
        <PriorityBadge priority={s.priority} />
      </div>
      <p className="mt-1 truncate text-[13px] font-semibold text-ink-800">{s.styleNo}</p>
      <BuyerTag buyer={s.buyer} showCode={false} className="mt-1 max-w-full text-xs" />
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <SampleTypeBadge type={s.type} round={s.round} isFinal={s.isFinal} />
      </div>
      {s.status === "submitted" ? (
        <p className="mt-2 text-[11px] text-violet-700">
          Sent {formatDateShort(s.actualDispatch)} · {days ?? 0}d waiting
          {s.current && s.current.delayDays > 0 && <span className="font-semibold text-rose-600"> · reply overdue</span>}
        </p>
      ) : (
        <>
          <p className="mt-2 truncate text-[11px] text-ink-600">
            <span className="font-semibold">{s.current?.name}</span>
            {days !== null ? ` · ${days}d in stage` : " · waiting to start"}
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            {s.current && <StageHealthBadge health={s.current.health} />}
            {late > 0 && <DelayChip days={late} />}
          </div>
        </>
      )}
      <StageStrip stages={s.stages} className="mt-2.5 h-1.5" />
    </Link>
  );
}

export default async function TrackerPage({ searchParams }: PageProps<"/tracker">) {
  await requireUser();
  const sp = await searchParams;
  const buyer = firstParam(sp.buyer) ?? "";
  const view = firstParam(sp.view) ?? "all";
  const [samples, buyers] = await Promise.all([loadSamples({ status: { $in: ["planned", "in_progress", "on_hold", "submitted"] } }, { sort: { plannedStart: 1 } }), listBuyers()]);
  const today = getToday();

  const scoped = samples
    .filter((s) => !buyer || s.buyer.id === buyer)
    .filter((s) => view !== "late" || s.delayDays > 0 || s.projectedSlipDays > 0)
    .sort((a, b) => Math.max(b.delayDays, b.projectedSlipDays) - Math.max(a.delayDays, a.projectedSlipDays));

  const columns: Column[] = DEPARTMENT_KEYS.map((d) => ({
    key: d,
    label: DEPARTMENTS[d].label,
    location: DEPARTMENTS[d].location,
    icon: DEPARTMENTS[d].icon,
    tone: DEPARTMENTS[d].tone,
    samples: scoped.filter((s) => s.status !== "submitted" && s.current?.department === d),
  }));
  columns.push({ key: "buyer", label: "With buyer", location: "Awaiting feedback", icon: "Plane", tone: "violet", samples: scoped.filter((s) => s.status === "submitted") });
  const total = columns.reduce((n, c) => n + c.samples.length, 0);
  const max = Math.max(1, ...columns.map((c) => c.samples.length));

  return (
    <>
      <PageHeader eyebrow="Live floor view" title="Sample locator" subtitle="Exactly where every open sample is right now, department by department." icon="MapPinned" tone="teal" />

      {/* Route summary */}
      <Card className="animate-fade-up mb-5 p-4">
        <ol className="scroll-thin flex items-stretch gap-1 overflow-x-auto pb-1">
          {columns.map((c, i) => (
            <li key={c.key} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden />}
              <a href={`#col-${c.key}`} className="group flex min-w-[104px] flex-col items-center gap-1.5 rounded-2xl px-2 py-2 text-center transition-colors hover:bg-ink-50">
                <span className={cn("relative grid size-10 place-items-center rounded-xl bg-gradient-to-br text-white shadow-lg transition-transform group-hover:scale-110 [&_svg]:size-5", TONE[c.tone].tile)}>
                  <Icon name={c.icon} />
                  {c.samples.length > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 grid min-w-5 place-items-center rounded-full bg-ink-900 px-1 font-mono text-[10px] font-bold text-white ring-2 ring-white">{c.samples.length}</span>
                  )}
                </span>
                <span className="text-[11px] leading-tight font-semibold text-ink-700">{c.label}</span>
                <span className="h-1 w-full overflow-hidden rounded-full bg-ink-100">
                  <span className={cn("block h-full rounded-full", TONE[c.tone].bar)} style={{ width: `${(c.samples.length / max) * 100}%` }} />
                </span>
              </a>
            </li>
          ))}
        </ol>
      </Card>

      <FilterBar>
        <FilterTabs
          param="view"
          options={[
            { value: "all", label: "All open", count: samples.filter((s) => !buyer || s.buyer.id === buyer).length },
            { value: "late", label: "Delayed only", count: samples.filter((s) => (!buyer || s.buyer.id === buyer) && (s.delayDays > 0 || s.projectedSlipDays > 0)).length },
          ]}
        />
        <FilterSelect param="buyer" label="Buyer" placeholder="All buyers" options={buyers.map((b) => ({ value: b.id, label: b.name }))} className="sm:ml-auto" />
      </FilterBar>

      {total === 0 ? (
        <Card>
          <EmptyState icon={<MapPinned />} title="No open samples here" description="Samples appear on the board as soon as they are planned." />
        </Card>
      ) : (
        <div className="scroll-thin -mx-4 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
          <div className="flex gap-4" style={{ minWidth: "max-content" }}>
            {columns.map((c) => (
              <section key={c.key} id={`col-${c.key}`} className="flex w-[264px] shrink-0 scroll-mt-20 flex-col rounded-3xl bg-white/45 p-2.5 ring-1 ring-white/70 backdrop-blur">
                <header className="mb-2.5 flex items-center gap-2.5 px-1.5 pt-1">
                  <span className={cn("grid size-8 place-items-center rounded-lg ring-1 [&_svg]:size-4", TONE[c.tone].soft)}>{c.key === "buyer" ? <Plane /> : <Icon name={c.icon} />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-ink-900">{c.label}</p>
                    <p className="truncate text-[11px] text-ink-500">{c.location}</p>
                  </div>
                  <span className="rounded-lg bg-white px-2 py-0.5 font-mono text-xs font-bold text-ink-700 shadow-card">{c.samples.length}</span>
                </header>
                <div className="flex flex-col gap-2.5">
                  {c.samples.length ? c.samples.map((s) => <SampleCard key={s.id} s={s} today={today} />) : <p className="rounded-2xl border-2 border-dashed border-ink-200/70 py-6 text-center text-xs text-ink-400">Clear</p>}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
