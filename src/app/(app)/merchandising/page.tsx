import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FolderPlus, Plus, Truck, Users } from "lucide-react";
import { BarChartX, ChartFrame, DataTable } from "@/components/charts/charts";
import { CATEGORICAL } from "@/components/charts/palette";
import { BuyerTag, ConversionBadge, DelayChip, SampleTypeBadge } from "@/components/samples/badges";
import { FilterTabs } from "@/components/ui/filters";
import { CountUp, Reveal } from "@/components/ui/motion";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader, ProgressBar, StatTile } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { DEPARTMENT_KEYS, DEPARTMENTS } from "@/lib/domain";
import { addDaysISO, cn, diffDays, formatDateShort, formatWeekday } from "@/lib/format";
import { getSettings } from "@/lib/server/core";
import { getToday, loadOrders, loadSamples } from "@/lib/server/data";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Merchandising desk" };

export default async function MerchandisingPage({ searchParams }: PageProps<"/merchandising">) {
  const user = await requirePermission("manageOrders");
  const sp = await searchParams;
  const scope = firstParam(sp.scope) ?? (user.role === "merchandiser" ? "mine" : "all");
  const mine = scope === "mine";

  const allSamples = await loadSamples({}, { sort: { createdAt: 1 } });
  const [allOrders, settings] = await Promise.all([loadOrders({}, allSamples), getSettings()]);
  const today = getToday();

  const orders = allOrders.filter((o) => !mine || o.merchandiserId === user.id);
  const orderIds = new Set(orders.map((o) => o.id));
  const samples = allSamples.filter((s) => orderIds.has(s.orderId) && (!mine || !s.merchandiserId || s.merchandiserId === user.id));
  const live = samples.filter((s) => ["planned", "in_progress", "on_hold"].includes(s.status));
  const delayed = live.filter((s) => s.delayDays > 0 || s.projectedSlipDays > 0).sort((a, b) => Math.max(b.delayDays, b.projectedSlipDays) - Math.max(a.delayDays, a.projectedSlipDays));
  const readyToShip = live.filter((s) => s.current?.key === "dispatch");
  const awaiting = samples.filter((s) => s.status === "submitted").sort((a, b) => (a.actualDispatch ?? "").localeCompare(b.actualDispatch ?? ""));
  const chase = awaiting.filter((s) => s.actualDispatch && diffDays(s.actualDispatch, today) > settings.feedbackDays);
  const windows = orders
    .filter((o) => !o.cancelled && (o.conversion.bucket === "in_window" || o.conversion.bucket === "overdue"))
    .sort((a, b) => (a.conversion.daysLeft ?? 0) - (b.conversion.daysLeft ?? 0));
  const closing = windows.filter((o) => (o.conversion.daysLeft ?? 99) <= 10);

  // Next 14 days of planned / projected dispatches.
  const days = Array.from({ length: 14 }, (_, i) => addDaysISO(today, i));
  const dispatchByDay = new Map(days.map((d) => [d, live.filter((s) => s.projectedDispatch === d)]));
  const maxDay = Math.max(1, ...[...dispatchByDay.values()].map((l) => l.length));

  // Where my samples are (single series → one colour, no legend).
  const byDept = DEPARTMENT_KEYS.map((d) => ({ dept: DEPARTMENTS[d].label, samples: live.filter((s) => s.current?.department === d).length }));
  byDept.push({ dept: "With buyer", samples: awaiting.length });

  return (
    <>
      <PageHeader
        eyebrow="Merchandising"
        title={`Good day, ${user.name.split(" ")[0]}`}
        subtitle="Your styles, samples, dispatches and bulk conversions in one place."
        icon="LayoutDashboard"
        tone="indigo"
        actions={
          <>
            <ButtonLink href="/orders/new" variant="secondary">
              <FolderPlus /> New style
            </ButtonLink>
            <ButtonLink href="/samples/new">
              <Plus /> Plan sample
            </ButtonLink>
          </>
        }
      />

      <div className="mb-5">
        <FilterTabs
          param="scope"
          options={
            user.role === "merchandiser"
              ? [
                  { value: "mine", label: "My styles" },
                  { value: "all", label: "Whole team" },
                ]
              : [
                  { value: "all", label: "Whole team" },
                  { value: "mine", label: "Assigned to me" },
                ]
          }
          className="w-fit"
        />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Styles in development" value={<CountUp value={orders.filter((o) => !o.cancelled && o.conversion.status === "open").length} />} icon="FolderKanban" tone="violet" href="/orders" />
        <StatTile label="Samples in work" value={<CountUp value={live.length} />} icon="Shirt" tone="blue" href="/samples" />
        <StatTile label="Delayed" value={<CountUp value={delayed.length} />} icon="CalendarClock" tone="rose" href="/samples?tab=delayed" />
        <StatTile label="Ready to dispatch" value={<CountUp value={readyToShip.length} />} icon="Truck" tone="orange" />
        <StatTile label="Awaiting feedback" value={<CountUp value={awaiting.length} />} icon="Plane" tone="sky" hint={chase.length ? `${chase.length} to chase` : undefined} href="/samples?tab=awaiting" />
        <StatTile label="Bulk windows ≤ 10 d" value={<CountUp value={closing.length} />} icon="Repeat2" tone="emerald" href="/conversion" />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Action lists */}
        <div className="space-y-6 xl:col-span-2">
          <Reveal>
            <Card>
              <CardHeader title="Dispatch plan · next 14 days" subtitle="Projected courier dates from the live stage plan" icon="Truck" tone="orange" />
              <div className="scroll-thin mt-4 flex gap-1.5 overflow-x-auto px-5 pb-5">
                {days.map((d) => {
                  const list = dispatchByDay.get(d) ?? [];
                  const isToday = d === today;
                  return (
                    <div key={d} className={cn("flex w-[76px] shrink-0 flex-col items-center rounded-2xl p-2 text-center", isToday ? "bg-brand/8 ring-1 ring-brand/20" : "bg-ink-50/70")}>
                      <span className={cn("text-[10px] font-bold uppercase", isToday ? "text-brand" : "text-ink-400")}>{formatWeekday(d).split(" ")[0]}</span>
                      <span className="text-[13px] font-bold text-ink-800">{formatDateShort(d)}</span>
                      <div className="my-2 flex h-14 w-5 items-end overflow-hidden rounded-md bg-white">
                        <div className="w-full rounded-md bg-gradient-to-t from-orange-500 to-amber-400 transition-all" style={{ height: `${(list.length / maxDay) * 100}%` }} title={`${list.length} dispatches`} />
                      </div>
                      <span className="font-mono text-sm font-bold text-ink-900">{list.length}</span>
                      <span className="mt-1 line-clamp-2 text-[9.5px] leading-tight text-ink-500">{list.map((s) => s.code.replace("SMP-", "")).join(", ")}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </Reveal>

          <Reveal>
            <Card>
              <CardHeader title="Delayed samples" subtitle="Behind plan now or projected to reach the buyer late" icon="CalendarClock" tone="rose" action={<ButtonLink href="/samples?tab=delayed" variant="ghost" size="xs">All <ArrowRight /></ButtonLink>} />
              <div className="mt-3 divide-y divide-ink-100">
                {delayed.length === 0 && <EmptyState title="Nothing delayed" description="Every sample is on plan." className="py-8" />}
                {delayed.slice(0, 8).map((s) => (
                  <Link key={s.id} href={`/samples/${s.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors hover:bg-brand/[0.03]">
                    <span className="w-24 font-mono text-[13px] font-bold text-ink-900">{s.code}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink-800">{s.styleNo}</span>
                      <BuyerTag buyer={s.buyer} showCode={false} className="text-xs" />
                    </span>
                    <span className="text-xs text-ink-600">
                      at <b>{s.current?.name}</b>
                      <span className="block text-[11px] text-ink-400">dispatch now {formatDateShort(s.projectedDispatch)}</span>
                    </span>
                    <DelayChip days={Math.max(s.delayDays, s.projectedSlipDays)} />
                  </Link>
                ))}
              </div>
            </Card>
          </Reveal>

          <Reveal>
            <ChartFrame
              title="Where your samples are"
              subtitle="Open samples by current department"
              table={<DataTable columns={[{ key: "dept", label: "Department" }, { key: "samples", label: "Samples", format: "number" }]} rows={byDept} />}
            >
              <BarChartX data={byDept} xKey="dept" series={[{ key: "samples", label: "Samples", color: CATEGORICAL[0] }]} height={240} />
            </ChartFrame>
          </Reveal>
        </div>

        <div className="space-y-6">
          <Reveal>
            <Card>
              <CardHeader title="Ready to dispatch" subtitle="Packed, waiting for courier" icon="Package" tone="orange" />
              <div className="mt-3 space-y-2 px-5 pb-5">
                {readyToShip.length === 0 && <p className="py-4 text-center text-sm text-ink-400">Nothing waiting for courier.</p>}
                {readyToShip.map((s) => (
                  <Link key={s.id} href={`/samples/${s.id}`} className="flex items-center gap-3 rounded-xl bg-ink-50/70 p-2.5 transition-colors hover:bg-orange-50">
                    <Truck className="size-4 text-orange-500" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-xs font-bold text-ink-900">{s.code}</span>
                      <span className="block truncate text-[11px] text-ink-500">
                        {s.styleNo} · {s.buyer.name}
                      </span>
                    </span>
                    <SampleTypeBadge type={s.type} round={s.round} isFinal={s.isFinal} />
                  </Link>
                ))}
              </div>
            </Card>
          </Reveal>

          <Reveal>
            <Card>
              <CardHeader title="Awaiting buyer feedback" subtitle={`Chase after ${settings.feedbackDays} days`} icon="Plane" tone="violet" />
              <div className="mt-3 space-y-2 px-5 pb-5">
                {awaiting.length === 0 && <p className="py-4 text-center text-sm text-ink-400">No samples with buyers.</p>}
                {awaiting.slice(0, 8).map((s) => {
                  const waited = s.actualDispatch ? diffDays(s.actualDispatch, today) : 0;
                  const late = waited > settings.feedbackDays;
                  return (
                    <Link key={s.id} href={`/samples/${s.id}`} className={cn("block rounded-xl p-2.5 transition-colors", late ? "bg-rose-50/70 hover:bg-rose-50" : "bg-ink-50/70 hover:bg-violet-50")}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-ink-900">{s.code}</span>
                        <span className={cn("text-[11px] font-bold", late ? "text-rose-600" : "text-ink-500")}>{waited}d</span>
                      </div>
                      <p className="truncate text-[11px] text-ink-500">
                        {s.styleNo} · {s.buyer.name}
                      </p>
                    </Link>
                  );
                })}
              </div>
            </Card>
          </Reveal>

          <Reveal>
            <Card>
              <CardHeader title={`Bulk conversion · ${settings.conversionWindowDays}-day windows`} subtitle="Final samples waiting for a bulk PO" icon="Repeat2" tone="emerald" action={<ButtonLink href="/conversion" variant="ghost" size="xs">All <ArrowRight /></ButtonLink>} />
              <div className="mt-3 space-y-3 px-5 pb-5">
                {windows.length === 0 && <p className="py-4 text-center text-sm text-ink-400">No open conversion windows.</p>}
                {windows.slice(0, 6).map((o) => {
                  const used = Math.min(1, (o.conversion.elapsedDays ?? 0) / settings.conversionWindowDays);
                  return (
                    <Link key={o.id} href={`/orders/${o.id}`} className="block">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold text-ink-800">{o.styleNo}</span>
                        <ConversionBadge bucket={o.conversion.bucket} />
                      </div>
                      <ProgressBar value={used} tone={o.conversion.bucket === "overdue" ? "rose" : (o.conversion.daysLeft ?? 0) <= 10 ? "amber" : "sky"} label="Window used" />
                      <p className="mt-1 text-[11px] text-ink-500">
                        {o.buyer.name} · {o.conversion.bucket === "overdue" ? `${-(o.conversion.daysLeft ?? 0)}d past window` : `${o.conversion.daysLeft}d left`}
                      </p>
                    </Link>
                  );
                })}
              </div>
            </Card>
          </Reveal>

          <Card className="p-5">
            <p className="mb-3 text-[13px] font-bold text-ink-900">Shortcuts</p>
            <div className="grid grid-cols-2 gap-2">
              <ButtonLink href="/buyers" variant="secondary" size="sm">
                <Users /> Buyers
              </ButtonLink>
              <ButtonLink href="/tracker" variant="secondary" size="sm">
                <Truck /> Locator
              </ButtonLink>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
