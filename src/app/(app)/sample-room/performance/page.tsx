import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, BookOpenCheck, Gauge } from "lucide-react";
import { BarChartX, ChartFrame, DataTable, DonutChart, LegendList, LineChartX } from "@/components/charts/charts";
import { CATEGORICAL } from "@/components/charts/palette";
import { EfficiencyBar, GainText, GradeBadge, TailorAvatar, VerdictBadge } from "@/components/sample-room/bits";
import { VERDICT_COLOR } from "@/components/sample-room/calc";
import { PeriodFilter } from "@/components/sample-room/period-filter";
import { CountUp, Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader, StatTile, Table, Td, Th, trHover } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { cn, formatDate, formatDecimal, formatMoney, formatNumber, formatPercent, formatRate } from "@/lib/format";
import { COVERAGE_GOOD, COVERAGE_WARN, VERDICT_META, sumDays, type Verdict } from "@/lib/production";
import { can } from "@/lib/roles";
import { getSettings } from "@/lib/server/core";
import { getToday, loadProductionLogs } from "@/lib/server/data";
import { PERIOD_PRESETS, loadTailorsWithColors, money, ratio, resolvePeriod, statsByDay, statsByTailor, workingDays, type TailorStat } from "@/lib/server/sample-room";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Tailor Performance" };

const SORTS = {
  name: { label: "Tailor", get: (s: TailorStat) => s.tailor.name },
  days: { label: "Days", get: (s: TailorStat) => s.daysPresent },
  pieces: { label: "Pieces", get: (s: TailorStat) => s.metrics.pieces },
  perDay: { label: "Pcs / day", get: (s: TailorStat) => s.piecesPerDay },
  earned: { label: "Earned min", get: (s: TailorStat) => s.metrics.earnedMinutes },
  efficiency: { label: "Efficiency", get: (s: TailorStat) => s.metrics.efficiency },
  wage: { label: "Wage", get: (s: TailorStat) => s.metrics.wage },
  output: { label: "Output value", get: (s: TailorStat) => s.metrics.outputValue },
  gain: { label: "Gain / loss", get: (s: TailorStat) => s.metrics.gain },
  coverage: { label: "Coverage", get: (s: TailorStat) => s.metrics.coverage },
} as const;
type SortKey = keyof typeof SORTS;

const VERDICT_ORDER: Verdict[] = ["profit", "breakeven", "loss", "idle"];

export default async function PerformancePage({ searchParams }: PageProps<"/sample-room/performance">) {
  const user = await requirePermission("viewProduction");
  const canManage = can(user.role, "manageProduction");
  const today = getToday();
  const sp = await searchParams;
  const period = resolvePeriod(sp, today, "30d");
  const sortParam = firstParam(sp.sort);
  const sort: SortKey = sortParam && sortParam in SORTS ? (sortParam as SortKey) : "efficiency";
  const dir = firstParam(sp.dir) === "asc" ? "asc" : firstParam(sp.dir) === "desc" ? "desc" : sort === "name" ? "asc" : "desc";

  const [settings, { tailors, colors }, logs] = await Promise.all([getSettings(), loadTailorsWithColors(), loadProductionLogs(period.from, period.to)]);

  const stats = statsByTailor(tailors, logs, colors);
  const get = SORTS[sort].get;
  const ranked = [...stats].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    const c = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
    return (dir === "asc" ? c : -c) || a.tailor.code.localeCompare(b.tailor.code, "en", { numeric: true });
  });
  const worked = stats.filter((s) => s.daysPresent > 0);

  const totals = sumDays(logs.map((l) => l.metrics));
  const daily = statsByDay(workingDays(period.from, period.to, settings.weeklyOff, logs), logs);
  const presentDays = logs.filter((l) => l.attendance !== "absent");
  const verdictCounts = VERDICT_ORDER.map((v) => ({
    label: VERDICT_META[v].short,
    value: presentDays.filter((l) => l.metrics.verdict === v).length,
    color: VERDICT_COLOR[v],
  })).filter((d) => d.value > 0);

  // Query strings that keep the period while sorting.
  const periodQs: Record<string, string> = period.preset === "custom" ? { from: period.from, to: period.to } : { preset: period.preset };
  const sortHref = (key: SortKey) => {
    const nextDir = key === sort ? (dir === "asc" ? "desc" : "asc") : key === "name" ? "asc" : "desc";
    return `/sample-room/performance?${new URLSearchParams({ ...periodQs, sort: key, dir: nextDir }).toString()}`;
  };

  const effRows = [...worked]
    .sort((a, b) => b.metrics.efficiency - a.metrics.efficiency)
    .map((s) => ({ name: s.tailor.name, code: s.tailor.code, efficiency: ratio(s.metrics.efficiency), color: s.color }));
  const firstName = (name: string) => name.split(/\s+/)[0] || name;
  const firstNameCount = new Map<string, number>();
  for (const s of worked) firstNameCount.set(firstName(s.tailor.name), (firstNameCount.get(firstName(s.tailor.name)) ?? 0) + 1);
  const wageRows = [...worked]
    .sort((a, b) => a.tailor.code.localeCompare(b.tailor.code, "en", { numeric: true }))
    .map((s) => {
      const short = firstName(s.tailor.name);
      return {
        name: (firstNameCount.get(short) ?? 0) > 1 ? `${short} ${s.tailor.code.replace(/^TLR-0*/, "#")}` : short,
        full: s.tailor.name,
        wage: money(s.metrics.wage),
        output: money(s.metrics.outputValue),
        gain: money(s.metrics.gain),
      };
    });
  const dailyRows = daily.map((d) => ({ label: d.label, pieces: d.metrics.pieces, present: d.present, efficiency: ratio(d.metrics.efficiency) }));

  const verdict = VERDICT_META[totals.verdict];
  const headline =
    totals.wage > 0
      ? `Output worth ${formatMoney(totals.outputValue)} against ${formatMoney(totals.wage)} in wages: every ₹100 paid produced ${formatMoney(totals.coverage * 100)} of stitching. ${verdict.label}.`
      : "No wages have been logged in this period yet.";

  return (
    <>
      <PageHeader
        eyebrow="Sample Room"
        title="Tailor Performance"
        subtitle={`${period.label} · ${formatDate(period.from)} – ${formatDate(period.to)}`}
        icon="Gauge"
        tone="amber"
        actions={
          canManage ? (
            <ButtonLink href="/sample-room/production" variant="secondary" size="sm">
              Daily production
            </ButtonLink>
          ) : null
        }
      />

      <PeriodFilter
        basePath="/sample-room/performance"
        presets={PERIOD_PRESETS}
        active={period.preset}
        from={period.from}
        to={period.to}
        today={today}
        keep={{ sort: sortParam ? sort : undefined, dir: firstParam(sp.dir) ? dir : undefined }}
      />

      {tailors.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Gauge />}
            title="Add your first tailor"
            description="Performance compares each tailor's stitched output with their wage. Add tailors and log daily production to see it here."
            action={canManage ? <ButtonLink href="/sample-room/tailors/new">Add a tailor</ButtonLink> : undefined}
          />
        </Card>
      ) : (
        <>
          <Stagger className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StaggerItem>
              <StatTile label="Pieces stitched" icon="Shirt" tone="blue" value={<CountUp value={totals.pieces} />} hint={`${formatNumber(presentDays.length)} tailor-days`} />
            </StaggerItem>
            <StaggerItem>
              <StatTile
                label="Efficiency"
                icon="Gauge"
                tone={totals.availableMinutes ? (totals.efficiency >= 0.9 ? "emerald" : totals.efficiency >= 0.7 ? "amber" : "rose") : "slate"}
                value={<CountUp value={totals.efficiency} format="percent" />}
                hint={`${formatNumber(totals.earnedMinutes)} of ${formatNumber(totals.availableMinutes)} min`}
              />
            </StaggerItem>
            <StaggerItem>
              <StatTile label="Wage bill" icon="IndianRupee" tone="violet" value={<CountUp value={totals.wage} format="compact" />} hint={totals.pieces ? `${formatRate(totals.costPerPiece)} / piece` : "—"} />
            </StaggerItem>
            <StaggerItem>
              <StatTile label="Output value" icon="PackageCheck" tone="teal" value={<CountUp value={totals.outputValue} format="compact" />} hint="pieces × stitch rate" />
            </StaggerItem>
            <StaggerItem>
              <StatTile label="Net gain / loss" icon="TrendingUp" tone={totals.gain >= 0 ? "emerald" : "rose"} value={<CountUp value={totals.gain} format="compact" />} hint="output − wage" />
            </StaggerItem>
            <StaggerItem>
              <StatTile
                label="Wage coverage"
                icon={totals.verdict === "profit" ? "BadgeCheck" : totals.verdict === "loss" ? "CircleX" : "Gauge"}
                tone={verdict.tone}
                value={<CountUp value={totals.coverage} format="percent" />}
                hint={verdict.short}
              />
            </StaggerItem>
          </Stagger>

          <Reveal>
            <p className="mb-6 rounded-2xl border border-white/70 bg-white/70 px-4 py-3 text-sm text-ink-700 shadow-card backdrop-blur">
              <VerdictBadge verdict={totals.verdict} className="mr-2 align-middle" />
              {headline}
            </p>
          </Reveal>

          {/* Leaderboard */}
          <Reveal>
            <Card className="mb-6 overflow-hidden">
              <CardHeader
                title="Leaderboard"
                subtitle="Click a column to sort. Days count half days as 0.5; pieces per day is per day present."
                icon="ListChecks"
                tone="amber"
              />
              <div className="mt-4">
                <Table>
                  <thead>
                    <tr>
                      <Th className="w-10">#</Th>
                      <SortTh k="name" sort={sort} dir={dir} href={sortHref("name")} />
                      <SortTh k="days" sort={sort} dir={dir} href={sortHref("days")} align="right" />
                      <SortTh k="pieces" sort={sort} dir={dir} href={sortHref("pieces")} align="right" />
                      <SortTh k="perDay" sort={sort} dir={dir} href={sortHref("perDay")} align="right" />
                      <SortTh k="earned" sort={sort} dir={dir} href={sortHref("earned")} align="right" />
                      <SortTh k="efficiency" sort={sort} dir={dir} href={sortHref("efficiency")} />
                      <SortTh k="wage" sort={sort} dir={dir} href={sortHref("wage")} align="right" />
                      <SortTh k="output" sort={sort} dir={dir} href={sortHref("output")} align="right" />
                      <SortTh k="gain" sort={sort} dir={dir} href={sortHref("gain")} align="right" />
                      <SortTh k="coverage" sort={sort} dir={dir} href={sortHref("coverage")} align="right" />
                      <Th>Verdict</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((s, i) => (
                      <tr key={s.tailor.id} className={cn(trHover, !s.daysLogged && "opacity-60")}>
                        <Td className="font-mono text-xs text-ink-400">{i + 1}</Td>
                        <Td>
                          <Link href={`/sample-room/tailors/${s.tailor.id}?days=30`} className="group flex items-center gap-2.5">
                            <TailorAvatar name={s.tailor.name} color={s.color} size="sm" />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-ink-900 group-hover:text-brand">{s.tailor.name}</span>
                              <span className="flex items-center gap-1.5 text-[11px] text-ink-500">
                                <span className="font-mono">{s.tailor.code}</span>
                                <GradeBadge grade={s.tailor.grade} />
                              </span>
                            </span>
                          </Link>
                        </Td>
                        <Td align="right" className="font-mono">
                          {formatDecimal(s.daysPresent)}
                        </Td>
                        <Td align="right" className="font-mono">
                          {formatNumber(s.metrics.pieces)}
                        </Td>
                        <Td align="right" className="font-mono">
                          {formatDecimal(s.piecesPerDay)}
                        </Td>
                        <Td align="right" className="font-mono">
                          {formatNumber(s.metrics.earnedMinutes)}
                        </Td>
                        <Td>{s.daysPresent > 0 ? <EfficiencyBar value={s.metrics.efficiency} /> : <span className="text-ink-400">—</span>}</Td>
                        <Td align="right" className="font-mono">
                          {formatMoney(s.metrics.wage)}
                        </Td>
                        <Td align="right" className="font-mono">
                          {formatMoney(s.metrics.outputValue)}
                        </Td>
                        <Td align="right">
                          <GainText value={s.metrics.gain} className="text-[13px]" />
                        </Td>
                        <Td align="right" className="font-mono">
                          {s.metrics.wage > 0 ? formatPercent(s.metrics.coverage) : "—"}
                        </Td>
                        <Td>
                          <VerdictBadge verdict={s.metrics.verdict} />
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-ink-50/70 font-semibold">
                      <Td />
                      <Td className="font-bold text-ink-900">Sample room</Td>
                      <Td align="right" className="font-mono">
                        {formatDecimal(stats.reduce((s, x) => s + x.daysPresent, 0))}
                      </Td>
                      <Td align="right" className="font-mono">
                        {formatNumber(totals.pieces)}
                      </Td>
                      <Td align="right" className="font-mono">
                        {formatDecimal(safePerDay(stats))}
                      </Td>
                      <Td align="right" className="font-mono">
                        {formatNumber(totals.earnedMinutes)}
                      </Td>
                      <Td>{totals.availableMinutes ? <EfficiencyBar value={totals.efficiency} /> : "—"}</Td>
                      <Td align="right" className="font-mono">
                        {formatMoney(totals.wage)}
                      </Td>
                      <Td align="right" className="font-mono">
                        {formatMoney(totals.outputValue)}
                      </Td>
                      <Td align="right">
                        <GainText value={totals.gain} className="text-[13px]" />
                      </Td>
                      <Td align="right" className="font-mono">
                        {totals.wage > 0 ? formatPercent(totals.coverage) : "—"}
                      </Td>
                      <Td>
                        <VerdictBadge verdict={totals.verdict} />
                      </Td>
                    </tr>
                  </tfoot>
                </Table>
              </div>
            </Card>
          </Reveal>

          {logs.length === 0 ? (
            <Card className="mb-6">
              <EmptyState
                title="No production logged in this period"
                description="Pick another period, or log attendance and pieces on the daily production sheet."
                action={canManage ? <ButtonLink href="/sample-room/production">Open the daily sheet</ButtonLink> : undefined}
              />
            </Card>
          ) : (
            <div className="mb-6 grid gap-4 xl:grid-cols-2">
              <Reveal>
                <ChartFrame
                  title="Efficiency by tailor"
                  subtitle="Standard minutes earned ÷ minutes available · dashed line is the 85% target"
                  className="h-full"
                  table={
                    <DataTable
                      columns={[
                        { key: "name", label: "Tailor" },
                        { key: "code", label: "Code" },
                        { key: "efficiency", label: "Efficiency", format: "percent" },
                      ]}
                      rows={effRows}
                    />
                  }
                >
                  <BarChartX
                    data={effRows}
                    xKey="name"
                    series={[{ key: "efficiency", label: "Efficiency", color: CATEGORICAL[0] }]}
                    format="percent"
                    horizontal
                    colorByRow="color"
                    height={Math.max(220, effRows.length * 34 + 40)}
                    target={{ value: 0.85, label: "85% target" }}
                  />
                </ChartFrame>
              </Reveal>
              <Reveal delay={0.06}>
                <ChartFrame
                  title="Wage paid vs output value"
                  subtitle="Both in ₹ on one axis · output above wage means the tailor paid for themselves"
                  className="h-full"
                  legend={[
                    { label: "Wage paid", color: CATEGORICAL[0] },
                    { label: "Output value", color: CATEGORICAL[1] },
                  ]}
                  table={
                    <DataTable
                      columns={[
                        { key: "full", label: "Tailor" },
                        { key: "wage", label: "Wage", format: "money" },
                        { key: "output", label: "Output", format: "money" },
                        { key: "gain", label: "Gain / loss", format: "money" },
                      ]}
                      rows={wageRows}
                    />
                  }
                >
                  <BarChartX
                    data={wageRows}
                    xKey="name"
                    series={[
                      { key: "wage", label: "Wage paid", color: CATEGORICAL[0] },
                      { key: "output", label: "Output value", color: CATEGORICAL[1] },
                    ]}
                    format="money"
                    height={280}
                  />
                </ChartFrame>
              </Reveal>
              <Reveal>
                <ChartFrame
                  title="Pieces stitched per day"
                  subtitle="Whole sample room · weekly off skipped unless worked"
                  className="h-full"
                  table={
                    <DataTable
                      columns={[
                        { key: "label", label: "Day" },
                        { key: "present", label: "Tailors at work", format: "number" },
                        { key: "pieces", label: "Pieces", format: "number" },
                        { key: "efficiency", label: "Efficiency", format: "percent" },
                      ]}
                      rows={dailyRows}
                    />
                  }
                >
                  <LineChartX data={dailyRows} xKey="label" series={[{ key: "pieces", label: "Pieces", color: CATEGORICAL[0] }]} area />
                </ChartFrame>
              </Reveal>
              <Reveal delay={0.06}>
                <ChartFrame
                  title="Tailor-days by verdict"
                  subtitle="Each day a tailor was at work, judged on output value ÷ day wage"
                  className="h-full"
                  table={
                    <DataTable
                      columns={[
                        { key: "label", label: "Verdict" },
                        { key: "value", label: "Tailor-days", format: "number" },
                      ]}
                      rows={verdictCounts.map((v) => ({ label: v.label, value: v.value }))}
                    />
                  }
                >
                  {verdictCounts.length ? (
                    <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                      <DonutChart data={verdictCounts} centerLabel="tailor-days" />
                      <LegendList data={verdictCounts} />
                    </div>
                  ) : (
                    <p className="py-10 text-center text-sm text-ink-400">Only absences in this period.</p>
                  )}
                </ChartFrame>
              </Reveal>
            </div>
          )}

          <Explainer costPerMinute={settings.costPerMinute} workdayHours={settings.workdayHours} />
        </>
      )}
    </>
  );
}

function safePerDay(stats: TailorStat[]) {
  const days = stats.reduce((s, x) => s + x.daysPresent, 0);
  return days > 0 ? stats.reduce((s, x) => s + x.metrics.pieces, 0) / days : 0;
}

function SortTh({ k, sort, dir, href, align = "left" }: { k: SortKey; sort: SortKey; dir: "asc" | "desc"; href: string; align?: "left" | "right" }) {
  const on = k === sort;
  const Icon = on ? (dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <Th align={align}>
      <Link
        href={href}
        scroll={false}
        aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : undefined}
        className={cn("inline-flex items-center gap-1 hover:text-ink-900", on && "text-brand", align === "right" && "flex-row-reverse")}
      >
        {SORTS[k].label}
        <Icon className={cn("size-3", on ? "opacity-100" : "opacity-40")} aria-hidden />
      </Link>
    </Th>
  );
}

function Explainer({ costPerMinute, workdayHours }: { costPerMinute: number; workdayHours: number }) {
  const fullDay = workdayHours * 60 * costPerMinute;
  const items: Array<{ term: string; body: ReactNode }> = [
    {
      term: "Available minutes",
      body: (
        <>
          Hours at work × 60. A full day is {formatDecimal(workdayHours)} h ({formatNumber(workdayHours * 60)} min); a half day counts half; overtime hours are added.
        </>
      ),
    },
    {
      term: "Earned minutes",
      body: <>Every piece earns its sample&apos;s SAM (standard minutes to stitch one garment). 20 polo shirts at 24 SAM earn 480 minutes.</>,
    },
    {
      term: "Efficiency",
      body: <>Earned minutes ÷ available minutes. 85% or more is the sample-room target; 90%+ is excellent.</>,
    },
    {
      term: "Output value",
      body: (
        <>
          Pieces × the sample&apos;s stitch rate. When no rate is set, the rate is SAM × {formatRate(costPerMinute)} per minute, the standard value of a stitching minute
          (Settings).
        </>
      ),
    },
    {
      term: "Wage",
      body: <>Daily wage for a present day, half of it for a half day, nothing when absent, plus overtime hours at the daily wage ÷ {formatDecimal(workdayHours)} h.</>,
    },
    {
      term: "Coverage & verdict",
      body: (
        <>
          Output value ÷ wage. {formatPercent(COVERAGE_GOOD)} or more: the output justifies the salary (profitable). {formatPercent(COVERAGE_WARN)}–
          {formatPercent(COVERAGE_GOOD - 0.01)}: marginal. Below {formatPercent(COVERAGE_WARN)}: the output does not pay for the wage (loss).
        </>
      ),
    },
  ];
  return (
    <Reveal>
      <Card className="p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/30 [&_svg]:size-4">
            <BookOpenCheck aria-hidden />
          </span>
          <div>
            <h2 className="text-[15px] font-bold text-ink-900">How this is calculated</h2>
            <p className="text-xs text-ink-500">Does each tailor&apos;s stitched output justify what they are paid?</p>
          </div>
        </div>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((it) => (
            <div key={it.term} className="rounded-xl bg-ink-50/70 p-3.5 ring-1 ring-ink-100">
              <dt className="text-[13px] font-bold text-ink-900">{it.term}</dt>
              <dd className="mt-1 text-[13px] leading-relaxed text-ink-600">{it.body}</dd>
            </div>
          ))}
        </dl>
        {fullDay > 0 && (
          <p className="mt-4 rounded-xl border border-brand/15 bg-brand/[0.04] px-3.5 py-2.5 text-[13px] text-ink-700">
            <b className="text-ink-900">Rule of thumb:</b> a full {formatDecimal(workdayHours)}-hour day at 100% efficiency is worth {formatMoney(fullDay)} of output at
            standard rates. So a {formatMoney(550)}/day tailor covers the wage from {formatPercent(550 / fullDay)} efficiency, a {formatMoney(650)}/day tailor from{" "}
            {formatPercent(650 / fullDay)} and a {formatMoney(750)}/day tailor from {formatPercent(750 / fullDay)}.
          </p>
        )}
      </Card>
    </Reveal>
  );
}
