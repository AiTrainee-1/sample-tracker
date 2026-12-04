import type { Metadata } from "next";
import { CircleCheck, Hourglass, Repeat2 } from "lucide-react";
import { BarChartX, ChartFrame, DataTable } from "@/components/charts/charts";
import { CATEGORICAL, seriesColor } from "@/components/charts/palette";
import { OpenWindowsList, OverdueWindowsList } from "@/components/md/windows-list";
import { BuyerTag } from "@/components/samples/badges";
import { CountUp, Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { Badge, Card, CardHeader, EmptyState, PageHeader, ProgressBar, StatTile, Table, Td, Th, trHover } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { requirePermission } from "@/lib/dal";
import { CONVERSION_BUCKET_META, type ConversionBucket } from "@/lib/domain";
import { cn, formatDecimal, formatMoneyCompact, formatNumber, formatPercent, safeRatio } from "@/lib/format";
import { getConversionAnalytics } from "@/lib/server/analytics";

export const metadata: Metadata = { title: "Conversion Analytics" };

const BUCKETS: ConversionBucket[] = ["not_submitted", "in_window", "overdue", "converted_on_time", "converted_late", "lost"];
const BUCKET_HINT: Record<ConversionBucket, string> = {
  not_submitted: "Final sample not yet submitted",
  in_window: "Clock running, PO awaited",
  overdue: "Window closed without a PO",
  converted_on_time: "Bulk PO inside the window",
  converted_late: "Bulk PO after the window",
  lost: "Buyer dropped the style",
};

export default async function MdConversionPage() {
  await requirePermission("viewExecutive");
  const d = await getConversionAnalytics();
  const o = d.overall;
  const closingSoon = d.openWindows.filter((w) => w.daysLeft < 10).length;

  const buyerRates = d.buyers
    .filter((b) => b.tally.decided > 0)
    .map((b) => ({ label: b.buyer.name, rate: b.tally.rate ?? 0, color: seriesColor(b.buyer.colorIndex), decided: b.tally.decided, onTime: b.tally.counts.converted_on_time }));
  const anyMonthly = d.monthly.some((m) => m.submissions + m.conversions > 0);

  return (
    <div>
      <PageHeader
        eyebrow="MD Portal"
        title="Conversion Analytics"
        subtitle={`How sample development turns into bulk orders · ${d.windowDays}-day clock from final sample submission to bulk PO`}
        icon="TrendingUp"
        tone="teal"
      />

      <Stagger className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StaggerItem>
          <StatTile
            label={`${d.windowDays}-day conversion rate`}
            icon="Repeat2"
            tone="teal"
            value={o.rate === null ? "—" : <CountUp value={o.rate} format="percent" />}
            hint={o.decided ? `${o.counts.converted_on_time} of ${o.decided} closed or decided` : "No closed windows yet"}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Avg days to bulk PO"
            icon="Clock"
            tone="sky"
            value={o.avgDaysToPo === null ? "—" : <><CountUp value={o.avgDaysToPo} format="decimal" /><span className="ml-1 text-base text-ink-400">d</span></>}
            hint="From final submission to PO date"
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Bulk PO value won" icon="TrendingUp" tone="emerald" value={<CountUp value={o.poValue} format="compact" />} hint={`${o.converted} converted ${o.converted === 1 ? "style" : "styles"}`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Awaiting bulk PO"
            icon="CalendarClock"
            tone={closingSoon > 0 ? "amber" : "indigo"}
            value={<CountUp value={o.counts.in_window} />}
            hint={closingSoon > 0 ? `${closingSoon} closing within 10 days` : "No window closing within 10 days"}
          />
        </StaggerItem>
      </Stagger>

      {/* ------------------------------------------------------ buckets */}
      <Stagger className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {BUCKETS.map((b) => {
          const meta = CONVERSION_BUCKET_META[b];
          const n = o.counts[b];
          const share = safeRatio(n, o.orders);
          return (
            <StaggerItem key={b}>
              <div className="glass-card group h-full p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift">
                <p className="flex items-center gap-2 text-[12px] font-semibold text-ink-600">
                  <span className={cn("size-2 shrink-0 rounded-full", TONE[meta.tone].dot)} aria-hidden />
                  <span className="truncate">{meta.label}</span>
                </p>
                <p className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-2xl leading-none font-bold text-ink-900 tabular-nums">
                    <CountUp value={n} />
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-ink-400">{o.orders ? formatPercent(share) : "—"}</span>
                </p>
                <ProgressBar value={share} tone={meta.tone} className="mt-3" label={`${meta.label} share of styles`} />
                <p className="mt-2 truncate text-[11px] text-ink-500">{BUCKET_HINT[b]}</p>
              </div>
            </StaggerItem>
          );
        })}
      </Stagger>

      {/* ------------------------------------------------------- charts */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Reveal>
          <ChartFrame
            className="h-full"
            title={`${d.windowDays}-day conversion rate by buyer`}
            subtitle="Converted on time ÷ styles whose window closed or was decided"
            table={
              <DataTable
                columns={[
                  { key: "label", label: "Buyer" },
                  { key: "decided", label: "Closed / decided", format: "number" },
                  { key: "onTime", label: "On time", format: "number" },
                  { key: "rate", label: "Rate", format: "percent" },
                ]}
                rows={buyerRates.map((r) => ({ label: r.label, decided: r.decided, onTime: r.onTime, rate: r.rate }))}
              />
            }
          >
            {buyerRates.length ? (
              <BarChartX
                data={buyerRates}
                xKey="label"
                horizontal
                format="percent"
                colorByRow="color"
                height={Math.max(200, buyerRates.length * 38 + 40)}
                series={[{ key: "rate", label: "Conversion rate", color: CATEGORICAL[0] }]}
              />
            ) : (
              <EmptyState icon={<Repeat2 />} title="No closed windows yet" description="Buyer rates appear once a conversion window closes or a style is decided." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>

        <Reveal delay={0.05}>
          <ChartFrame
            className="h-full"
            title="Final submissions vs bulk POs"
            subtitle="Last 6 months · styles per month"
            legend={[
              { label: "Final submissions", color: CATEGORICAL[0] },
              { label: "Bulk POs", color: CATEGORICAL[1] },
            ]}
            table={
              <DataTable
                columns={[
                  { key: "label", label: "Month" },
                  { key: "submissions", label: "Final submissions", format: "number" },
                  { key: "conversions", label: "Bulk POs", format: "number" },
                ]}
                rows={d.monthly.map((m) => ({ label: m.label, submissions: m.submissions, conversions: m.conversions }))}
              />
            }
          >
            {anyMonthly ? (
              <BarChartX
                data={d.monthly.map((m) => ({ label: m.label, submissions: m.submissions, conversions: m.conversions }))}
                xKey="label"
                height={260}
                series={[
                  { key: "submissions", label: "Final submissions", color: CATEGORICAL[0] },
                  { key: "conversions", label: "Bulk POs", color: CATEGORICAL[1] },
                ]}
              />
            ) : (
              <EmptyState icon={<Hourglass />} title="Nothing in the last 6 months" description="Final submissions and bulk POs will be compared month by month." className="py-10" />
            )}
          </ChartFrame>
        </Reveal>
      </div>

      {/* --------------------------------------------------- buyer table */}
      <Reveal className="mt-4">
        <Card className="overflow-hidden">
          <CardHeader title="Buyer-wise conversion" subtitle="Styles in development and how each buyer's windows ended" icon="Building2" tone="indigo" />
          <div className="mt-4">
            {d.buyers.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Buyer</Th>
                    <Th align="right">Styles</Th>
                    <Th align="right">Final submitted</Th>
                    <Th align="right">Awaiting PO</Th>
                    <Th align="right">≤ {d.windowDays}d</Th>
                    <Th align="right">Late</Th>
                    <Th align="right">Not converted</Th>
                    <Th align="right">Lost</Th>
                    <Th align="right">Avg days</Th>
                    <Th>Rate</Th>
                    <Th align="right">PO value</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.buyers.map(({ buyer, tally: t }) => (
                    <tr key={buyer.id} className={trHover}>
                      <Td>
                        <BuyerTag buyer={buyer} />
                      </Td>
                      <Td align="right" className="font-mono">{formatNumber(t.orders)}</Td>
                      <Td align="right" className="font-mono">{formatNumber(t.finalSubmitted)}</Td>
                      <Td align="right" className="font-mono">{formatNumber(t.counts.in_window)}</Td>
                      <Td align="right" className="font-mono font-semibold text-emerald-700">{formatNumber(t.counts.converted_on_time)}</Td>
                      <Td align="right" className="font-mono">{formatNumber(t.counts.converted_late)}</Td>
                      <Td align="right" className={cn("font-mono", t.counts.overdue > 0 ? "font-semibold text-rose-700" : "")}>{formatNumber(t.counts.overdue)}</Td>
                      <Td align="right" className="font-mono">{formatNumber(t.counts.lost)}</Td>
                      <Td align="right" className="font-mono">{t.avgDaysToPo === null ? "—" : `${formatDecimal(t.avgDaysToPo)}d`}</Td>
                      <Td>
                        {t.rate === null ? (
                          <span className="text-ink-400">—</span>
                        ) : (
                          <span className="flex min-w-28 items-center gap-2">
                            <ProgressBar value={t.rate} tone={t.rate >= 0.5 ? "emerald" : t.rate >= 0.25 ? "amber" : "rose"} className="w-16" label="Conversion rate" />
                            <span className="font-mono text-[13px] font-bold text-ink-900 tabular-nums">{formatPercent(t.rate)}</span>
                          </span>
                        )}
                      </Td>
                      <Td align="right" className="font-mono font-semibold text-ink-900">{t.poValue > 0 ? formatMoneyCompact(t.poValue) : "—"}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <EmptyState icon={<Repeat2 />} title="No styles yet" description="Once orders are created, each buyer's conversion record shows here." />
            )}
          </div>
        </Card>
      </Reveal>

      {/* ------------------------------------------------------- windows */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Reveal>
          <Card className="h-full overflow-hidden">
            <CardHeader
              title="Open conversion windows"
              subtitle="Final sample submitted, bulk PO awaited · soonest deadline first"
              icon="CalendarClock"
              tone="sky"
              action={d.openWindows.length ? <Badge tone="sky">{d.openWindows.length} open</Badge> : null}
            />
            <div className="mt-3 border-t border-ink-100">
              {d.openWindows.length ? (
                <OpenWindowsList rows={d.openWindows} />
              ) : (
                <EmptyState icon={<Hourglass />} title="No open windows" description="The clock starts when a final sample is dispatched to the buyer." className="py-12" />
              )}
            </div>
          </Card>
        </Reveal>
        <Reveal delay={0.05}>
          <Card className="h-full overflow-hidden">
            <CardHeader
              title={`Not converted within ${d.windowDays} days`}
              subtitle="Window closed with no bulk PO and no decision recorded"
              icon="XCircle"
              tone="rose"
              action={d.overdue.length ? <Badge tone="rose" dot pulse>{d.overdue.length} overdue</Badge> : null}
            />
            <div className="mt-3 border-t border-ink-100">
              {d.overdue.length ? (
                <OverdueWindowsList rows={d.overdue} />
              ) : (
                <EmptyState icon={<CircleCheck />} title="Nothing overdue" description="Every closed window has a bulk PO or a recorded decision." className="py-12" />
              )}
            </div>
          </Card>
        </Reveal>
      </div>
    </div>
  );
}
