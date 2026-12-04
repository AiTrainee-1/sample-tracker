import type { Metadata } from "next";
import { CircleCheck, FolderKanban, Timer } from "lucide-react";
import { BarChartX, ChartFrame, DataTable, RankBars } from "@/components/charts/charts";
import { CATEGORICAL, STATUS } from "@/components/charts/palette";
import { overrunColor } from "@/components/md/colors";
import { OverdueRows } from "@/components/md/delayed-list";
import { PipelineTree } from "@/components/md/pipeline-tree";
import { StageMatrix } from "@/components/md/stage-matrix";
import { CountUp, Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { Badge, Card, CardHeader, EmptyState, PageHeader, SectionTitle, StatTile } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icon";
import { TONE } from "@/components/ui/tone";
import { requirePermission } from "@/lib/dal";
import { DEPARTMENTS } from "@/lib/domain";
import { cn, formatDate, formatPercent, safeRatio } from "@/lib/format";
import { getPipeline } from "@/lib/server/analytics";

export const metadata: Metadata = { title: "Pipeline & Delays" };

const STRIP_LEGEND = [
  { label: "Done on time", cls: "bg-emerald-500" },
  { label: "Done late", cls: "bg-rose-400 hatch" },
  { label: "In progress", cls: "bg-blue-500" },
  { label: "Overdue", cls: "bg-rose-500" },
  { label: "On hold", cls: "bg-orange-400 hatch" },
  { label: "Upcoming", cls: "bg-ink-200" },
];

export default async function MdPipelinePage() {
  await requirePermission("viewExecutive");
  const d = await getPipeline();
  const k = d.kpi;

  const durationRows = d.stageDurations.map((s) => ({ label: s.label, planned: s.planned, actual: s.actual, diff: Math.round((s.actual - s.planned) * 10) / 10, count: s.count }));
  const overrunRows = d.departments.map((x) => ({ label: x.label, value: x.avgOverrun, color: overrunColor(x.avgOverrun), hint: `${x.late} late of ${x.completed}` }));
  const lateRows = [...d.departments]
    .sort((a, b) => b.late - a.late || a.label.localeCompare(b.label))
    .map((x) => ({ label: x.label, value: x.late, color: STATUS.serious, hint: `${formatPercent(safeRatio(x.late, x.completed))} of completions` }));

  return (
    <div>
      <PageHeader
        eyebrow="MD Portal"
        title="Pipeline & Delays"
        subtitle={`Every open style and sample, where it is held up and which department is slipping · ${formatDate(d.today)}`}
        icon="Workflow"
        tone="orange"
      />

      <Stagger className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StaggerItem>
          <StatTile label="Styles in development" icon="FolderKanban" tone="indigo" value={<CountUp value={k.openOrders} />} hint={`${d.tree.length} buyers`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Samples in work" icon="Shirt" tone="blue" value={<CountUp value={k.samplesInWork} />} hint="Planned, in progress or on hold" />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Overdue now"
            icon="CalendarClock"
            tone={k.overdueNow > 0 ? "rose" : "emerald"}
            value={<CountUp value={k.overdueNow} />}
            hint="Current stage past its planned end"
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Dispatch at risk"
            icon="Truck"
            tone={k.dispatchAtRisk > 0 ? "orange" : "emerald"}
            value={<CountUp value={k.dispatchAtRisk} />}
            hint="Projected after planned dispatch"
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Late stage completions"
            icon="Clock"
            tone="amber"
            value={<CountUp value={k.lateStages} />}
            hint={k.completedStages ? `${formatPercent(safeRatio(k.lateStages, k.completedStages))} of ${k.completedStages} completed` : "No completed stages yet"}
          />
        </StaggerItem>
      </Stagger>

      {/* ------------------------------------------- overdue + attribution */}
      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <Reveal className="lg:col-span-3">
          <Card className="h-full overflow-hidden">
            <CardHeader
              title="Overdue samples by department"
              subtitle="Current stage past its planned end · planned → projected dispatch"
              icon="CalendarClock"
              tone="rose"
              action={k.overdueNow > 0 ? <Badge tone="rose" dot pulse>{k.overdueNow} overdue</Badge> : null}
            />
            <div className="mt-3 border-t border-ink-100">
              {d.overdueGroups.length ? (
                d.overdueGroups.map((g) => {
                  const dep = DEPARTMENTS[g.department];
                  return (
                    <section key={g.department}>
                      <h3 className="flex items-center gap-2.5 border-b border-ink-100 bg-ink-50/70 px-5 py-2">
                        <span className={cn("grid size-6 place-items-center rounded-md ring-1 [&_svg]:size-3.5", TONE[dep.tone].soft)}>
                          <Icon name={dep.icon} />
                        </span>
                        <span className="text-[12px] font-bold tracking-wide text-ink-700 uppercase">{dep.label}</span>
                        <span className="text-[11px] text-ink-400">{dep.location}</span>
                        <span className="ml-auto font-mono text-[12px] font-bold text-rose-600 tabular-nums">{g.samples.length}</span>
                      </h3>
                      <OverdueRows samples={g.samples} />
                    </section>
                  );
                })
              ) : (
                <EmptyState icon={<CircleCheck />} title="No overdue stages" description="Every sample in work is within the planned dates of its current stage." className="py-12" />
              )}
            </div>
          </Card>
        </Reveal>

        <Reveal className="lg:col-span-2" delay={0.05}>
          <ChartFrame
            className="h-full"
            title="Department delay attribution"
            subtitle="Completed stages: actual minus planned duration (buyer feedback excluded)"
            table={
              <DataTable
                columns={[
                  { key: "label", label: "Department" },
                  { key: "completed", label: "Completed", format: "number" },
                  { key: "late", label: "Late", format: "number" },
                  { key: "avgOverrun", label: "Avg overrun", format: "days" },
                ]}
                rows={d.departments.map((x) => ({ label: x.label, completed: x.completed, late: x.late, avgOverrun: x.avgOverrun }))}
              />
            }
          >
            {d.departments.length ? (
              <div className="space-y-6">
                <div>
                  <p className="mb-3 text-[11px] font-bold tracking-wider text-ink-500 uppercase">Average overrun per stage</p>
                  <RankBars rows={overrunRows} format="days" />
                </div>
                <div>
                  <p className="mb-3 text-[11px] font-bold tracking-wider text-ink-500 uppercase">Late completions</p>
                  <RankBars rows={lateRows} />
                </div>
              </div>
            ) : (
              <EmptyState icon={<Timer />} title="No completed stages yet" description="Attribution appears once departments start closing stages." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>
      </div>

      {/* ----------------------------------------- matrix + durations */}
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Reveal>
          <Card className="h-full">
            <CardHeader title="Stage health matrix" subtitle="Completed: every non-cancelled sample · open states: samples in work · shade relative to each column's maximum" icon="Layers" tone="blue" />
            <div className="px-4 pt-3 pb-5">
              <StageMatrix rows={d.matrix} />
            </div>
          </Card>
        </Reveal>

        <Reveal delay={0.05}>
          <ChartFrame
            className="h-full"
            title="Planned vs actual stage duration"
            subtitle="Average days per completed stage"
            legend={[
              { label: "Planned", color: CATEGORICAL[0] },
              { label: "Actual", color: CATEGORICAL[1] },
            ]}
            table={
              <DataTable
                columns={[
                  { key: "label", label: "Stage" },
                  { key: "count", label: "Completed", format: "number" },
                  { key: "planned", label: "Planned", format: "days" },
                  { key: "actual", label: "Actual", format: "days" },
                  { key: "diff", label: "Difference", format: "days" },
                ]}
                rows={durationRows}
              />
            }
          >
            {durationRows.length ? (
              <BarChartX
                data={durationRows}
                xKey="label"
                horizontal
                format="days"
                height={Math.max(240, durationRows.length * 42 + 30)}
                series={[
                  { key: "planned", label: "Planned", color: CATEGORICAL[0] },
                  { key: "actual", label: "Actual", color: CATEGORICAL[1] },
                ]}
              />
            ) : (
              <EmptyState icon={<Timer />} title="No completed stages yet" description="Durations are compared once stages are completed." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>
      </div>

      {/* ------------------------------------------------------ drill-down */}
      <div className="mt-8">
        <SectionTitle
          action={
            <ul className="hidden flex-wrap items-center gap-x-3 gap-y-1 md:flex">
              {STRIP_LEGEND.map((l) => (
                <li key={l.label} className="flex items-center gap-1.5 text-[11px] text-ink-500">
                  <span className={cn("h-2 w-4 rounded-[2px]", l.cls)} aria-hidden />
                  {l.label}
                </li>
              ))}
            </ul>
          }
        >
          Buyer → style → sample
        </SectionTitle>
        {d.tree.length ? (
          <PipelineTree tree={d.tree} />
        ) : (
          <Card>
            <EmptyState icon={<FolderKanban />} title="No styles in development" description="Open orders and their samples will be listed here, grouped by buyer." />
          </Card>
        )}
      </div>
    </div>
  );
}
