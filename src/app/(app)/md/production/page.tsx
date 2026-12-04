import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardPen, IndianRupee, Users } from "lucide-react";
import { BarChartX, ChartFrame, DataTable, DonutChart, LegendList, LineChartX } from "@/components/charts/charts";
import { CATEGORICAL, seriesColor } from "@/components/charts/palette";
import { PeriodFilter } from "@/components/md/period-filter";
import { BuyerTag, SampleTypeBadge } from "@/components/samples/badges";
import { CountUp, Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { Avatar, Badge, Card, CardHeader, EmptyState, PageHeader, ProgressBar, StatTile, Table, Td, Th, trHover } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { requirePermission } from "@/lib/dal";
import { cn, diffDays, formatDate, formatDecimal, formatMoney, formatMoneyCompact, formatNumber, formatPercent, formatRate, formatSignedMoney } from "@/lib/format";
import { efficiencyTone, VERDICT_META } from "@/lib/production";
import { getProductionReport, periodPresets, resolvePeriod } from "@/lib/server/analytics";
import { getToday } from "@/lib/server/data";

export const metadata: Metadata = { title: "Production & Costs" };

const EFFICIENCY_TARGET = 0.85;
const GRADE_TONE = { A: "emerald", B: "sky", C: "amber" } as const;

export default async function MdProductionPage(props: PageProps<"/md/production">) {
  await requirePermission("viewExecutive");
  const today = getToday();
  const period = resolvePeriod(await props.searchParams, today);
  const d = await getProductionReport(period);
  const t = d.totals;
  const days = diffDays(period.from, period.to) + 1;
  const hasLogs = d.logs > 0;
  const unit = d.weekly ? "week" : "day";

  const spendSlices = d.spend.rows.map((r, i) => ({ label: r.label, value: Math.round(r.value), color: seriesColor(i) })).filter((r) => r.value > 0);
  const recoveredTotal = d.costliest.reduce((n, c) => n + c.sample.chargesRecovered, 0);

  return (
    <div>
      <PageHeader
        eyebrow="MD Portal"
        title="Production & Costs"
        subtitle={`Sample-room output, wages and sample spend · ${formatDate(period.from)} – ${formatDate(period.to)} (${days} ${days === 1 ? "day" : "days"})`}
        icon="IndianRupee"
        tone="emerald"
      />

      <div className="-mt-2 mb-6">
        <PeriodFilter basePath="/md/production" period={period} presets={periodPresets(today)} />
      </div>

      <Stagger className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StaggerItem>
          <StatTile label="Pieces stitched" icon="Shirt" tone="blue" value={<CountUp value={t.pieces} />} hint={`${d.logs} tailor-days logged`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Earned minutes" icon="Clock" tone="sky" value={<CountUp value={t.earnedMinutes} />} hint={`of ${formatNumber(t.availableMinutes)} available`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Efficiency"
            icon="Gauge"
            tone={hasLogs ? efficiencyTone(t.efficiency) : "slate"}
            value={hasLogs ? <CountUp value={t.efficiency} format="percent" /> : "—"}
            hint={`Target ${formatPercent(EFFICIENCY_TARGET)}`}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Wages paid" icon="Users" tone="violet" value={<CountUp value={t.wage} format="compact" />} hint={formatMoney(t.wage)} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Output value" icon="TrendingUp" tone="teal" value={<CountUp value={t.outputValue} format="compact" />} hint="Pieces × stitch rate" />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Net gain / loss"
            icon="IndianRupee"
            tone={t.gain >= 0 ? "emerald" : "rose"}
            value={<span className={cn("text-[24px]", t.gain >= 0 ? "text-emerald-600" : "text-rose-600")}>{hasLogs ? formatSignedMoney(t.gain) : "—"}</span>}
            hint={t.wage > 0 ? `Output covers ${formatPercent(t.coverage)} of wages` : "Output value − wages"}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Cost per piece" icon="Package" tone="amber" value={t.pieces > 0 ? formatRate(t.costPerPiece) : "—"} hint="Wages ÷ pieces" />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Sample spend"
            icon="Layers"
            tone="orange"
            value={<CountUp value={d.spend.total} format="compact" />}
            hint={`Material ${formatMoneyCompact(d.spend.material)} · Labour ${formatMoneyCompact(d.spend.labour)}`}
          />
        </StaggerItem>
      </Stagger>

      {/* ------------------------------------------------- output charts */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Reveal>
          <ChartFrame
            className="h-full"
            title={`Pieces stitched per ${unit}`}
            subtitle="All tailors, sample room"
            table={<DataTable columns={[{ key: "label", label: d.weekly ? "Week" : "Date" }, { key: "pieces", label: "Pieces", format: "number" }]} rows={d.daily.map((p) => ({ label: p.label, pieces: p.pieces }))} />}
          >
            {hasLogs ? (
              <BarChartX data={d.daily.map((p) => ({ label: p.label, pieces: p.pieces }))} xKey="label" height={240} series={[{ key: "pieces", label: "Pieces", color: CATEGORICAL[0], format: "pieces" }]} />
            ) : (
              <EmptyState icon={<ClipboardPen />} title="No production logged" description="Daily tailor output for this period will chart here." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>
        <Reveal delay={0.05}>
          <ChartFrame
            className="h-full"
            title={`Efficiency per ${unit}`}
            subtitle={`Earned ÷ available minutes · dashed line is the ${formatPercent(EFFICIENCY_TARGET)} target`}
            table={<DataTable columns={[{ key: "label", label: d.weekly ? "Week" : "Date" }, { key: "efficiency", label: "Efficiency", format: "percent" }]} rows={d.daily.map((p) => ({ label: p.label, efficiency: p.efficiency }))} />}
          >
            {hasLogs ? (
              <LineChartX
                data={d.daily.map((p) => ({ label: p.label, efficiency: p.efficiency }))}
                xKey="label"
                format="percent"
                height={240}
                area
                yDomain={[0, "auto"]}
                target={{ value: EFFICIENCY_TARGET, label: `Target ${formatPercent(EFFICIENCY_TARGET)}` }}
                series={[{ key: "efficiency", label: "Efficiency", color: CATEGORICAL[0] }]}
              />
            ) : (
              <EmptyState icon={<ClipboardPen />} title="No production logged" description="Efficiency needs attendance and output entries." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Reveal className="lg:col-span-2">
          <ChartFrame
            className="h-full"
            title={`Wages vs output value per ${unit}`}
            subtitle="Does the stitched output pay for the sample-room wage bill?"
            legend={[
              { label: "Wages paid", color: CATEGORICAL[0] },
              { label: "Output value", color: CATEGORICAL[1] },
            ]}
            table={
              <DataTable
                columns={[
                  { key: "label", label: d.weekly ? "Week" : "Date" },
                  { key: "wage", label: "Wages", format: "money" },
                  { key: "output", label: "Output value", format: "money" },
                  { key: "gain", label: "Gain / loss", format: "money" },
                ]}
                rows={d.daily.map((p) => ({ label: p.label, wage: p.wage, output: p.output, gain: p.output - p.wage }))}
              />
            }
          >
            {hasLogs ? (
              <BarChartX
                data={d.daily.map((p) => ({ label: p.label, wage: p.wage, output: p.output }))}
                xKey="label"
                format="compact"
                height={260}
                series={[
                  { key: "wage", label: "Wages paid", color: CATEGORICAL[0], format: "money" },
                  { key: "output", label: "Output value", color: CATEGORICAL[1], format: "money" },
                ]}
              />
            ) : (
              <EmptyState icon={<IndianRupee />} title="No wages or output yet" description="Log daily production to compare wages with output value." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>

        <Reveal delay={0.05}>
          <ChartFrame
            className="h-full"
            title="Where the money went"
            subtitle="Material costs booked + sample-room wages"
            table={<DataTable columns={[{ key: "label", label: "Category" }, { key: "value", label: "Amount", format: "money" }]} rows={d.spend.rows.map((r) => ({ label: r.label, value: Math.round(r.value) }))} />}
          >
            {spendSlices.length ? (
              <div className="grid items-center gap-4 sm:grid-cols-[170px_1fr] lg:grid-cols-1">
                <DonutChart data={spendSlices} format="compact" height={170} centerLabel="total spend" />
                <LegendList data={spendSlices} format="compact" />
              </div>
            ) : (
              <EmptyState icon={<IndianRupee />} title="No spend recorded" description="Sample costs and wages in this period will be broken down here." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>
      </div>

      {/* ---------------------------------------------------- tailor table */}
      <Reveal className="mt-4">
        <Card className="overflow-hidden">
          <CardHeader
            title="Tailor-wise output"
            subtitle="Attendance, output and whether each tailor's output covers their wage"
            icon="Users"
            tone="pink"
            action={<Link href="/sample-room/performance" className="text-xs font-semibold text-brand hover:underline">Performance board</Link>}
          />
          <div className="mt-4">
            {d.tailors.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Tailor</Th>
                    <Th align="right">Days</Th>
                    <Th align="right">Pieces</Th>
                    <Th>Efficiency</Th>
                    <Th align="right">Wage</Th>
                    <Th align="right">Output value</Th>
                    <Th align="right">Coverage</Th>
                    <Th>Verdict</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.tailors.map((row) => {
                    const m = row.metrics;
                    const tone = efficiencyTone(m.efficiency);
                    const v = VERDICT_META[m.verdict];
                    return (
                      <tr key={row.id} className={trHover}>
                        <Td>
                          <span className="flex items-center gap-2.5">
                            <Avatar name={row.name} tone={GRADE_TONE[row.grade]} size="sm" />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-ink-900">{row.name}</span>
                              <span className="block font-mono text-[11px] text-ink-400">
                                {row.code} · Grade {row.grade}
                              </span>
                            </span>
                          </span>
                        </Td>
                        <Td align="right" className="font-mono">{formatDecimal(row.daysPresent)}</Td>
                        <Td align="right" className="font-mono font-semibold text-ink-900">{formatNumber(m.pieces)}</Td>
                        <Td>
                          <span className="flex min-w-28 items-center gap-2">
                            <ProgressBar value={m.efficiency} tone={tone} className="w-16" label="Efficiency" />
                            <span className={cn("font-mono text-[13px] font-bold tabular-nums", TONE[tone].text)}>{formatPercent(m.efficiency)}</span>
                          </span>
                        </Td>
                        <Td align="right" className="font-mono">{formatMoney(m.wage)}</Td>
                        <Td align="right" className="font-mono">{formatMoney(m.outputValue)}</Td>
                        <Td align="right" className="font-mono font-semibold text-ink-900">{m.wage > 0 ? formatPercent(m.coverage) : "—"}</Td>
                        <Td>
                          <Badge tone={v.tone} dot title={v.label}>
                            {v.short}
                          </Badge>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-ink-50/70 font-semibold">
                    <Td className="text-ink-900">All tailors</Td>
                    <Td align="right" className="font-mono">{formatDecimal(d.tailors.reduce((n, r) => n + r.daysPresent, 0))}</Td>
                    <Td align="right" className="font-mono text-ink-900">{formatNumber(t.pieces)}</Td>
                    <Td className={cn("font-mono", TONE[efficiencyTone(t.efficiency)].text)}>{formatPercent(t.efficiency)}</Td>
                    <Td align="right" className="font-mono">{formatMoney(t.wage)}</Td>
                    <Td align="right" className="font-mono">{formatMoney(t.outputValue)}</Td>
                    <Td align="right" className="font-mono text-ink-900">{t.wage > 0 ? formatPercent(t.coverage) : "—"}</Td>
                    <Td>
                      <span className={cn("font-mono text-[13px] font-bold", t.gain >= 0 ? "text-emerald-600" : "text-rose-600")}>{formatSignedMoney(t.gain)}</span>
                    </Td>
                  </tr>
                </tfoot>
              </Table>
            ) : (
              <EmptyState icon={<Users />} title="No tailor entries in this period" description="Daily production entered by the sample room in-charge appears here." />
            )}
          </div>
        </Card>
      </Reveal>

      {/* ----------------------------------------------- costliest samples */}
      <Reveal className="mt-4">
        <Card className="overflow-hidden">
          <CardHeader
            title="Top 10 costliest samples"
            subtitle="Material dated in this period + stitching wages allocated by earned minutes"
            icon="IndianRupee"
            tone="amber"
            action={d.costliest.length ? <span className="text-xs text-ink-500">Recovered from buyers <b className="font-mono text-ink-800">{formatMoney(recoveredTotal)}</b></span> : null}
          />
          <div className="mt-4">
            {d.costliest.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Sample</Th>
                    <Th>Buyer · style</Th>
                    <Th align="right">Qty</Th>
                    <Th align="right">Material</Th>
                    <Th align="right">Labour</Th>
                    <Th align="right">Total</Th>
                    <Th align="right">Per piece</Th>
                    <Th align="right">Recovered</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.costliest.map((c, i) => (
                    <tr key={c.sample.id} className={trHover}>
                      <Td>
                        <span className="flex items-center gap-2.5">
                          <span className="w-5 font-mono text-[11px] text-ink-400 tabular-nums">{i + 1}</span>
                          <Link href={`/samples/${c.sample.id}`} className="font-mono font-bold text-ink-900 hover:text-brand hover:underline">
                            {c.sample.code}
                          </Link>
                          <SampleTypeBadge type={c.sample.type} round={c.sample.round} />
                        </span>
                      </Td>
                      <Td>
                        <BuyerTag buyer={c.sample.buyer} showCode={false} className="text-[13px]" />
                        <span className="mt-0.5 block text-[11px] text-ink-500">{c.sample.styleNo}</span>
                      </Td>
                      <Td align="right" className="font-mono">{formatNumber(c.sample.quantity)}</Td>
                      <Td align="right" className="font-mono">{formatMoney(c.material)}</Td>
                      <Td align="right" className="font-mono">{formatMoney(c.labour)}</Td>
                      <Td align="right" className="font-mono font-bold text-ink-900">{formatMoney(c.total)}</Td>
                      <Td align="right" className="font-mono">{formatRate(c.perPiece)}</Td>
                      <Td align="right" className={cn("font-mono", c.sample.chargesRecovered > 0 ? "text-emerald-700" : "text-ink-400")}>
                        {c.sample.chargesRecovered > 0 ? formatMoney(c.sample.chargesRecovered) : "—"}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <EmptyState icon={<IndianRupee />} title="No sample costs in this period" description="Costs booked against samples and stitching time will rank them here." />
            )}
          </div>
        </Card>
      </Reveal>
    </div>
  );
}
