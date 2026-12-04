import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardPen, Gauge, PartyPopper, Shirt, UserPlus, Users } from "lucide-react";
import { BarChartX, ChartFrame, DataTable, LineChartX, RankBars } from "@/components/charts/charts";
import { CATEGORICAL } from "@/components/charts/palette";
import { GainText, QuickLink, TailorAvatar, VerdictBadge } from "@/components/sample-room/bits";
import { VERDICT_COLOR } from "@/components/sample-room/calc";
import { BuyerTag, DelayChip, PriorityBadge, SampleTypeBadge, StageHealthBadge } from "@/components/samples/badges";
import { CountUp, Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader, ProgressBar, StatTile, Table, Td, Th, trHover } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { addDaysISO, formatDateShort, formatMoney, formatNumber, formatPercent, formatWeekday } from "@/lib/format";
import { COVERAGE_GOOD, VERDICT_META, sumDays } from "@/lib/production";
import { getSettings } from "@/lib/server/core";
import { getToday, labourBySample, loadOpenSamples, loadProductionLogs } from "@/lib/server/data";
import { loadTailorsWithColors, ratio, statsByDay, statsByTailor, workingDays } from "@/lib/server/sample-room";

export const metadata: Metadata = { title: "Sample Room" };

export default async function SampleRoomPage() {
  await requirePermission("manageProduction");
  const today = getToday();
  const weekFrom = addDaysISO(today, -6);

  const [settings, { tailors, colors }, logs, open] = await Promise.all([
    getSettings(),
    loadTailorsWithColors(),
    loadProductionLogs(weekFrom, today),
    loadOpenSamples(),
  ]);

  const queue = open
    .filter((s) => s.current?.key === "stitching")
    .sort((a, b) => b.delayDays - a.delayDays || a.current!.plannedEnd.localeCompare(b.current!.plannedEnd));
  const labour = queue.length ? await labourBySample(queue.map((s) => s.id)) : new Map<string, { pieces: number }>();

  // Today
  const active = tailors.filter((t) => t.active);
  const todayLogs = logs.filter((l) => l.date === today);
  const present = todayLogs.filter((l) => l.attendance !== "absent").length;
  const entered = todayLogs.length;
  const t = sumDays(todayLogs.map((l) => l.metrics));
  const tVerdict = VERDICT_META[t.verdict];

  // Week
  const daily = statsByDay(workingDays(weekFrom, today, settings.weeklyOff, logs), logs);
  const dailyRows = daily.map((d) => ({
    label: formatWeekday(d.date),
    pieces: d.metrics.pieces,
    efficiency: d.metrics.availableMinutes ? ratio(d.metrics.efficiency) : null,
    present: d.present,
  }));
  const weekStats = statsByTailor(tailors, logs, colors).filter((s) => s.daysPresent > 0);
  const week = sumDays(logs.map((l) => l.metrics));
  const top = [...weekStats].sort((a, b) => b.metrics.efficiency - a.metrics.efficiency).slice(0, 6);
  const topRows = top.map((s) => ({
    label: s.tailor.name,
    value: ratio(s.metrics.efficiency),
    pieces: s.metrics.pieces,
    color: s.color,
    hint: `${formatNumber(s.metrics.pieces)} pcs`,
    href: `/sample-room/tailors/${s.tailor.id}`,
  }));
  const below = weekStats.filter((s) => s.metrics.wage > 0 && s.metrics.coverage < COVERAGE_GOOD).sort((a, b) => a.metrics.coverage - b.metrics.coverage);

  return (
    <>
      <PageHeader
        eyebrow={formatWeekday(today)}
        title="Sample Room"
        subtitle="Today's floor, the stitching queue and whether the room's output is paying for its wages."
        icon="Factory"
        tone="blue"
        actions={
          <ButtonLink href="/sample-room/production">
            <ClipboardPen aria-hidden /> {entered ? "Update today's production" : "Enter today's production"}
          </ButtonLink>
        }
      />

      {tailors.length === 0 && (
        <Reveal>
          <Card className="mb-6">
            <EmptyState
              icon={<UserPlus />}
              title="Add your first tailor"
              description="The sample room dashboard comes alive once your tailors are set up with their grade and daily wage and you log a day's production."
              action={<ButtonLink href="/sample-room/tailors/new">Add a tailor</ButtonLink>}
            />
          </Card>
        </Reveal>
      )}

      {/* Today */}
      <Stagger className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StaggerItem>
          <StatTile
            label="Tailors present today"
            icon="Users"
            tone="pink"
            value={
              <>
                <CountUp value={present} />
                <span className="text-lg text-ink-400">/{active.length}</span>
              </>
            }
            hint={entered < active.length ? `${active.length - entered} not entered yet` : "all entered"}
            href="/sample-room/production"
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Pieces stitched today" icon="Shirt" tone="blue" value={<CountUp value={t.pieces} />} hint={`${formatNumber(t.earnedMinutes)} std. minutes`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Today's wage bill" icon="IndianRupee" tone="violet" value={<CountUp value={t.wage} format="money" />} hint={t.pieces ? `${formatMoney(t.costPerPiece)} per piece` : "no pieces yet"} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Today's output value" icon="PackageCheck" tone="teal" value={<CountUp value={t.outputValue} format="money" />} hint={<GainText value={t.gain} className="text-xs" />} />
        </StaggerItem>
        <StaggerItem className="col-span-2 md:col-span-1">
          <StatTile
            label="Wage coverage today"
            icon={t.verdict === "profit" ? "BadgeCheck" : t.verdict === "loss" ? "CircleX" : "Gauge"}
            tone={tVerdict.tone}
            value={t.wage > 0 ? <CountUp value={t.coverage} format="percent" /> : "—"}
            hint={entered ? tVerdict.label : "Nothing logged today yet"}
          />
        </StaggerItem>
      </Stagger>

      {active.length > 0 && (
        <Reveal>
          <div className="glass-card mb-6 flex flex-wrap items-center gap-4 px-4 py-3">
            <div className="min-w-[200px] flex-1">
              <div className="mb-1.5 flex items-baseline justify-between text-xs">
                <span className="font-semibold text-ink-600">Today&apos;s sheet</span>
                <span className="font-mono font-semibold text-ink-900 tabular-nums">
                  {entered}/{active.length} tailors entered
                </span>
              </div>
              <ProgressBar value={active.length ? entered / active.length : 0} tone={entered >= active.length ? "emerald" : "sky"} label="Tailors entered today" />
            </div>
            <span className="text-xs text-ink-500">
              Efficiency today <b className="font-mono text-ink-800">{t.availableMinutes ? formatPercent(t.efficiency) : "—"}</b>
            </span>
            <Link href="/sample-room/production" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
              Open sheet <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        </Reveal>
      )}

      {/* Week trend */}
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Reveal>
          <ChartFrame
            title="Pieces per day"
            subtitle={`Last 7 days · ${formatNumber(week.pieces)} pcs in total`}
            className="h-full"
            table={
              <DataTable
                columns={[
                  { key: "label", label: "Day" },
                  { key: "present", label: "At work", format: "number" },
                  { key: "pieces", label: "Pieces", format: "number" },
                ]}
                rows={dailyRows}
              />
            }
          >
            <BarChartX data={dailyRows} xKey="label" series={[{ key: "pieces", label: "Pieces", color: CATEGORICAL[0] }]} height={240} />
          </ChartFrame>
        </Reveal>
        <Reveal delay={0.06}>
          <ChartFrame
            title="Efficiency per day"
            subtitle={`Last 7 days · ${week.availableMinutes ? formatPercent(week.efficiency) : "—"} overall · dashed line is the 85% target`}
            className="h-full"
            table={
              <DataTable
                columns={[
                  { key: "label", label: "Day" },
                  { key: "efficiency", label: "Efficiency", format: "percent" },
                ]}
                rows={dailyRows}
              />
            }
          >
            <LineChartX data={dailyRows} xKey="label" series={[{ key: "efficiency", label: "Efficiency", color: CATEGORICAL[0] }]} format="percent" height={240} target={{ value: 0.85, label: "85% target" }} yDomain={[0, "auto"]} />
          </ChartFrame>
        </Reveal>
      </div>

      {/* Stitching queue */}
      <Reveal>
        <Card className="mb-6 overflow-hidden">
          <CardHeader
            title="Stitching queue"
            subtitle="Open samples at the stitching stage now, or next in line for it. Most delayed first."
            icon="Shirt"
            tone="blue"
            action={<span className="rounded-full bg-blue-50 px-2.5 py-1 font-mono text-xs font-bold text-blue-700 tabular-nums">{queue.length}</span>}
          />
          <div className="mt-4">
            {queue.length === 0 ? (
              <EmptyState
                icon={<Shirt />}
                title="Nothing waiting for stitching"
                description="Samples show up here once cutting (and any print or embroidery) is done and stitching is the next stage."
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Sample</Th>
                    <Th>Buyer</Th>
                    <Th>Style</Th>
                    <Th>Type · Qty</Th>
                    <Th>Planned stitching</Th>
                    <Th>Status</Th>
                    <Th>Pieces logged</Th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((s) => {
                    const st = s.current!;
                    const done = labour.get(s.id)?.pieces ?? 0;
                    return (
                      <tr key={s.id} className={trHover}>
                        <Td>
                          <div className="flex items-center gap-2">
                            <Link href={`/samples/${s.id}`} className="font-mono text-[13px] font-semibold text-brand hover:underline">
                              {s.code}
                            </Link>
                            <PriorityBadge priority={s.priority} />
                          </div>
                        </Td>
                        <Td>
                          <BuyerTag buyer={s.buyer} />
                        </Td>
                        <Td>
                          <p className="font-medium text-ink-800">{s.styleNo}</p>
                          <p className="max-w-[200px] truncate text-[11px] text-ink-500">{s.styleName}</p>
                        </Td>
                        <Td>
                          <div className="flex items-center gap-2">
                            <SampleTypeBadge type={s.type} round={s.round} isFinal={s.isFinal} />
                            <span className="font-mono text-[13px] text-ink-700 tabular-nums">× {s.quantity}</span>
                          </div>
                        </Td>
                        <Td className="whitespace-nowrap">
                          <span className="font-mono text-[13px] text-ink-800">
                            {formatDateShort(st.plannedStart)} → {formatDateShort(st.plannedEnd)}
                          </span>
                          {st.actualStart && <p className="text-[11px] text-ink-500">started {formatDateShort(st.actualStart)}</p>}
                        </Td>
                        <Td>
                          <div className="flex flex-col items-start gap-1">
                            <StageHealthBadge health={st.health} />
                            <DelayChip days={st.delayDays} />
                          </div>
                        </Td>
                        <Td>
                          <div className="w-32">
                            <p className="mb-1 font-mono text-[13px] font-semibold text-ink-900 tabular-nums">
                              {formatNumber(done)}
                              <span className="font-normal text-ink-400"> / {formatNumber(s.quantity)}</span>
                            </p>
                            <ProgressBar value={s.quantity ? done / s.quantity : 0} tone={done >= s.quantity ? "emerald" : "blue"} label={`${s.code} pieces logged`} />
                          </div>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </div>
        </Card>
      </Reveal>

      {/* Week performers */}
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Reveal>
          <ChartFrame
            title="Top performers this week"
            subtitle="Efficiency over the last 7 days (earned ÷ available minutes)"
            className="h-full"
            action={
              <Link href="/sample-room/performance?preset=week" className="text-[13px] font-semibold text-brand hover:underline">
                Leaderboard
              </Link>
            }
            table={
              <DataTable
                columns={[
                  { key: "label", label: "Tailor" },
                  { key: "pieces", label: "Pieces", format: "number" },
                  { key: "value", label: "Efficiency", format: "percent" },
                ]}
                rows={topRows}
              />
            }
          >
            <RankBars rows={topRows} format="percent" max={Math.max(1, ...top.map((s) => s.metrics.efficiency))} emptyLabel="No production logged in the last 7 days" />
          </ChartFrame>
        </Reveal>
        <Reveal delay={0.06}>
          <Card className="h-full p-0">
            <CardHeader title="Below wage coverage this week" subtitle="Output value under 100% of the wage paid in the last 7 days" icon="CircleX" tone="rose" />
            <div className="p-5">
              {weekStats.length === 0 ? (
                <p className="py-8 text-center text-sm text-ink-400">No production logged in the last 7 days</p>
              ) : below.length === 0 ? (
                <div className="flex flex-col items-center py-6 text-center">
                  <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-lg shadow-emerald-500/30">
                    <PartyPopper className="size-6" aria-hidden />
                  </span>
                  <p className="font-bold text-ink-800">Every tailor covered their wage</p>
                  <p className="mt-1 text-sm text-ink-500">Each tailor&apos;s output this week was worth at least what they were paid.</p>
                </div>
              ) : (
                <ul className="divide-y divide-ink-100">
                  {below.map((s) => (
                    <li key={s.tailor.id}>
                      <Link href={`/sample-room/tailors/${s.tailor.id}`} className="group flex items-center gap-3 py-2.5">
                        <TailorAvatar name={s.tailor.name} color={s.color} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-ink-800 group-hover:text-brand">{s.tailor.name}</span>
                          <span className="mt-1 flex items-center gap-2">
                            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100">
                              <span className="block h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, s.metrics.coverage * 100))}%`, background: VERDICT_COLOR[s.metrics.verdict] }} />
                            </span>
                            <span className="w-10 text-right font-mono text-[12px] font-semibold text-ink-700 tabular-nums">{formatPercent(s.metrics.coverage)}</span>
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <GainText value={s.metrics.gain} className="text-[13px]" />
                          <VerdictBadge verdict={s.metrics.verdict} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </Reveal>
      </div>

      {/* Quick links */}
      <Stagger className="grid gap-3 md:grid-cols-3">
        <StaggerItem>
          <QuickLink href="/sample-room/production" title="Daily Production" description="Attendance, overtime and pieces per tailor" icon={<ClipboardPen />} tone="sky" />
        </StaggerItem>
        <StaggerItem>
          <QuickLink href="/sample-room/tailors" title="Tailors" description={`${active.length} active · grades, skills and wages`} icon={<Users />} tone="pink" />
        </StaggerItem>
        <StaggerItem>
          <QuickLink href="/sample-room/performance" title="Tailor Performance" description="Leaderboard, efficiency and wage coverage" icon={<Gauge />} tone="amber" />
        </StaggerItem>
      </Stagger>
    </>
  );
}
