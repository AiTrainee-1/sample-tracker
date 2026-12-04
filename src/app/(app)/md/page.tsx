import type { Metadata } from "next";
import { CircleCheck, PackageOpen, Truck } from "lucide-react";
import { BarChartX, ChartFrame, DataTable, DonutChart, LegendList, RankBars } from "@/components/charts/charts";
import { CATEGORICAL, SEQUENTIAL, STATUS } from "@/components/charts/palette";
import { ActivityFeed } from "@/components/activity-feed";
import { statusSlices } from "@/components/md/colors";
import { DelayedSampleList } from "@/components/md/delayed-list";
import { Funnel } from "@/components/md/funnel";
import { MdHero } from "@/components/md/md-hero";
import { CountUp, Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { ButtonLink, Card, CardHeader, EmptyState, SectionTitle, StatTile } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { DEPARTMENTS, type DepartmentKey } from "@/lib/domain";
import { formatMoneyCompact, formatPercent, safeRatio } from "@/lib/format";
import { getExecutiveOverview, greetingFor } from "@/lib/server/analytics";
import { getNow, loadActivity } from "@/lib/server/data";

export const metadata: Metadata = { title: "Executive Overview" };

export default async function MdOverviewPage() {
  const user = await requirePermission("viewExecutive");
  const now = getNow();
  const [d, activity] = await Promise.all([getExecutiveOverview(), loadActivity({}, 10)]);
  const k = d.kpi;
  const firstName = user.isSystemAdmin ? "Admin" : user.name.trim().split(/\s+/)[0] || user.name;

  const weeks = d.weeks.map((w) => ({ label: w.label, onTime: w.onTime, late: w.late, total: w.onTime + w.late }));
  const anyDispatch = weeks.some((w) => w.total > 0);

  const locations = d.locations.map((l) => ({
    label: l.label,
    value: l.count,
    color: l.key === "buyer" ? CATEGORICAL[6] : CATEGORICAL[0],
    hint: l.key === "buyer" ? "Dispatched, awaiting feedback" : DEPARTMENTS[l.key as DepartmentKey].location,
  }));
  const anyLocated = locations.some((l) => l.value > 0);

  const slices = statusSlices(d.statusCounts).filter((s) => s.value > 0);

  const f = d.funnel;
  const funnel = [
    { label: "Styles developed", hint: "orders not cancelled", value: f.developed, color: SEQUENTIAL[3] },
    { label: "Final sample submitted", hint: "conversion clock started", value: f.submitted, color: SEQUENTIAL[5], share: f.developed ? safeRatio(f.submitted, f.developed) : null },
    { label: `Converted ≤ ${d.windowDays}d`, hint: "bulk PO inside the window", value: f.onTime, color: STATUS.good, share: f.submitted ? safeRatio(f.onTime, f.submitted) : null },
    { label: "Converted late", hint: "bulk PO after the window", value: f.late, color: STATUS.warning, share: f.submitted ? safeRatio(f.late, f.submitted) : null },
  ];

  const chips = [
    k.delayed > 0 ? { label: "samples running late", value: k.delayed, tone: "rose" as const, href: "/md/pipeline" } : null,
    k.awaitingFeedback > 0 ? { label: "awaiting buyer feedback", value: k.awaitingFeedback, tone: "violet" as const } : null,
    k.closingSoon > 0 ? { label: "bulk windows closing in < 10 days", value: k.closingSoon, tone: "amber" as const, href: "/md/conversion" } : null,
    k.delayed === 0 && k.samplesInWork > 0 ? { label: "samples in work, all on plan", value: k.samplesInWork, tone: "emerald" as const } : null,
  ].filter((c) => c !== null);

  return (
    <div>
      <MdHero greeting={greetingFor(now)} firstName={firstName} today={d.today} chips={chips} />

      {/* ------------------------------------------------------------ KPIs */}
      <SectionTitle>Pipeline today</SectionTitle>
      <Stagger className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StaggerItem>
          <StatTile label="Active buyers" icon="Globe2" tone="sky" href="/md/buyers" value={<CountUp value={k.activeBuyers} />} hint={`${k.buyersWithWork} with samples in work`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Styles in development" icon="FolderKanban" tone="indigo" value={<CountUp value={k.stylesInDevelopment} />} hint={`${k.awaitingPo} awaiting bulk PO`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Samples in work" icon="Shirt" tone="blue" href="/tracker" value={<CountUp value={k.samplesInWork} />} hint={`${k.inProgress} in progress · ${k.onHold} on hold`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Delayed samples"
            icon="CalendarClock"
            tone={k.delayed > 0 ? "rose" : "emerald"}
            href="/md/pipeline"
            value={<CountUp value={k.delayed} />}
            hint={k.samplesInWork ? `${formatPercent(safeRatio(k.delayed, k.samplesInWork))} of open samples` : "No open samples"}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Awaiting buyer feedback"
            icon="Plane"
            tone="violet"
            value={<CountUp value={k.awaitingFeedback} />}
            hint={k.awaitingFeedback ? `Oldest dispatched ${k.oldestSubmittedDays}d ago` : "Nothing with buyers"}
          />
        </StaggerItem>
      </Stagger>

      <div className="mt-6">
        <SectionTitle>Performance &amp; money</SectionTitle>
      </div>
      <Stagger className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StaggerItem>
          <StatTile
            label="On-time dispatch · 90 days"
            icon="Truck"
            tone="orange"
            value={k.onTimeRate === null ? "—" : <CountUp value={k.onTimeRate} format="percent" />}
            hint={k.dispatched90 ? `${k.onTime90} of ${k.dispatched90} dispatched on plan` : "No dispatches in 90 days"}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label={`${d.windowDays}-day conversion rate`}
            icon="Repeat2"
            tone="teal"
            href="/md/conversion"
            value={k.conversionRate === null ? "—" : <CountUp value={k.conversionRate} format="percent" />}
            hint={k.decided ? `${k.convertedOnTime} of ${k.decided} closed windows` : "No closed windows yet"}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Sample spend this month"
            icon="IndianRupee"
            tone="amber"
            href="/md/production"
            value={<CountUp value={d.spend.total} format="compact" />}
            hint={`Material ${formatMoneyCompact(d.spend.material)} · Labour ${formatMoneyCompact(d.spend.labour)}`}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Bulk PO value won"
            icon="TrendingUp"
            tone="emerald"
            href="/md/conversion"
            value={<CountUp value={k.poValue} format="compact" />}
            hint={`${k.converted} bulk ${k.converted === 1 ? "order" : "orders"} converted`}
          />
        </StaggerItem>
      </Stagger>

      {/* ---------------------------------------------------------- charts */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Reveal className="lg:col-span-2">
          <ChartFrame
            className="h-full"
            title="Samples dispatched per week"
            subtitle="Last 12 weeks · actual dispatch against planned dispatch date"
            legend={[
              { label: "On time", color: STATUS.good },
              { label: "Late", color: STATUS.critical },
            ]}
            table={
              <DataTable
                columns={[
                  { key: "label", label: "Week of" },
                  { key: "onTime", label: "On time", format: "number" },
                  { key: "late", label: "Late", format: "number" },
                  { key: "total", label: "Total", format: "number" },
                ]}
                rows={weeks}
              />
            }
          >
            {anyDispatch ? (
              <BarChartX
                data={weeks}
                xKey="label"
                stacked
                height={270}
                series={[
                  { key: "onTime", label: "On time", color: STATUS.good },
                  { key: "late", label: "Late", color: STATUS.critical },
                ]}
              />
            ) : (
              <EmptyState icon={<Truck />} title="No dispatches in the last 12 weeks" description="Courier dispatches will build this weekly on-time picture." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>

        <Reveal delay={0.05}>
          <ChartFrame
            className="h-full"
            title="Sample status"
            subtitle={`All ${d.totalSamples} samples by current status`}
            table={<DataTable columns={[{ key: "label", label: "Status" }, { key: "value", label: "Samples", format: "number" }]} rows={slices.map((s) => ({ label: s.label, value: s.value }))} />}
          >
            {slices.length ? (
              <div className="grid items-center gap-4 sm:grid-cols-[170px_1fr] lg:grid-cols-1">
                <DonutChart data={slices} height={170} centerLabel="samples" />
                <LegendList data={slices} />
              </div>
            ) : (
              <EmptyState title="No samples yet" description="Samples planned by merchandising will appear here." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Reveal>
          <ChartFrame
            className="h-full"
            title="Where are the samples now"
            subtitle="Open samples by the department holding them, plus samples with buyers"
            table={<DataTable columns={[{ key: "label", label: "Location" }, { key: "value", label: "Samples", format: "number" }]} rows={locations.map((l) => ({ label: l.label, value: l.value }))} />}
          >
            {anyLocated ? (
              <RankBars rows={locations} />
            ) : (
              <EmptyState icon={<PackageOpen />} title="No samples in the pipeline" description="Nothing is in work or with buyers right now." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>

        <Reveal delay={0.05}>
          <ChartFrame
            className="h-full"
            title="Sample-to-bulk funnel"
            subtitle={`Styles developed through to a bulk PO · ${d.windowDays}-day window`}
            table={
              <DataTable
                columns={[
                  { key: "label", label: "Step" },
                  { key: "value", label: "Styles", format: "number" },
                  { key: "share", label: "Share of previous", format: "percent" },
                ]}
                rows={funnel.map((s) => ({ label: s.label, value: s.value, share: s.share ?? null }))}
              />
            }
          >
            {f.developed ? (
              <>
                <Funnel steps={funnel} />
                <p className="mt-4 text-[11px] text-ink-500">Conversion shares are of styles whose final sample was submitted.</p>
              </>
            ) : (
              <EmptyState title="No styles yet" description="Orders and their bulk conversion will be tracked here." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>
      </div>

      {/* ----------------------------------------------------------- lists */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Reveal className="lg:col-span-2">
          <Card className="h-full overflow-hidden">
            <CardHeader
              title="Top delayed samples"
              subtitle="Open samples furthest behind plan (overdue stage or late projected dispatch)"
              icon="Clock"
              tone="rose"
              action={k.delayed > 0 ? <ButtonLink href="/md/pipeline" variant="soft" size="sm">All delays</ButtonLink> : null}
            />
            <div className="mt-3 border-t border-ink-100">
              {d.topDelayed.length ? (
                <DelayedSampleList samples={d.topDelayed} />
              ) : (
                <EmptyState icon={<CircleCheck />} title="Nothing is running late" description="Every open sample is on plan for its stage and dispatch date." className="py-12" />
              )}
            </div>
          </Card>
        </Reveal>

        <Reveal delay={0.05}>
          <Card className="h-full">
            <CardHeader title="Recent activity" subtitle="Latest updates across the floor" icon="History" tone="amber" />
            <div className="px-5 pt-4 pb-5">
              <ActivityFeed items={activity} now={now} empty="Stage updates, dispatches and feedback will appear here." />
            </div>
          </Card>
        </Reveal>
      </div>
    </div>
  );
}
