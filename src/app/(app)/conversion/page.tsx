import type { Metadata } from "next";
import Link from "next/link";
import { Repeat2 } from "lucide-react";
import { RankBars } from "@/components/charts/charts";
import { seriesColor } from "@/components/charts/palette";
import { BuyerTag, ConversionBadge, SampleTypeBadge } from "@/components/samples/badges";
import { FilterBar, FilterSelect, FilterTabs } from "@/components/ui/filters";
import { CountUp, Reveal } from "@/components/ui/motion";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader, ProgressBar, StatTile, Table, Td, Th, trHover } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { CONVERSION_BUCKET_META, type ConversionBucket } from "@/lib/domain";
import { cn, formatDate, formatMoneyCompact, formatNumber, formatPercent } from "@/lib/format";
import { getSettings } from "@/lib/server/core";
import { listBuyers, loadOrders, loadSamples } from "@/lib/server/data";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Bulk conversion" };

const BUCKETS: ConversionBucket[] = ["in_window", "overdue", "converted_on_time", "converted_late", "lost", "not_submitted"];

export default async function ConversionPage({ searchParams }: PageProps<"/conversion">) {
  const user = await requirePermission("viewConversion");
  const sp = await searchParams;
  const bucketParam = firstParam(sp.bucket) ?? "running";
  const buyer = firstParam(sp.buyer) ?? "";

  const samples = await loadSamples({}, { sort: { createdAt: 1 } });
  const [orders, buyers, settings] = await Promise.all([loadOrders({ cancelled: { $ne: true } }, samples), listBuyers(), getSettings()]);
  const sampleById = new Map(samples.map((s) => [s.id, s]));
  const scoped = orders.filter((o) => !buyer || o.buyer.id === buyer);
  const count = (b: ConversionBucket) => scoped.filter((o) => o.conversion.bucket === b).length;

  const onTime = count("converted_on_time");
  const late = count("converted_late");
  const lost = count("lost");
  const overdue = count("overdue");
  const closed = onTime + late + lost + overdue;
  const rate = closed ? onTime / closed : null;
  const converted = scoped.filter((o) => o.conversion.status === "converted");
  const avgDays = converted.filter((o) => o.conversion.elapsedDays !== null).reduce((s, o, _, a) => s + (o.conversion.elapsedDays ?? 0) / a.length, 0);
  const poValue = converted.reduce((s, o) => s + (o.conversion.poValueInr ?? 0), 0);

  const rows = scoped
    .filter((o) => (bucketParam === "running" ? o.conversion.bucket === "in_window" || o.conversion.bucket === "overdue" : bucketParam === "all" ? true : o.conversion.bucket === bucketParam))
    .sort((a, b) => (a.conversion.daysLeft ?? 9999) - (b.conversion.daysLeft ?? 9999) || (b.conversion.finalSubmittedAt ?? "").localeCompare(a.conversion.finalSubmittedAt ?? ""));

  // Buyer-wise conversion (colour follows the buyer).
  const perBuyer = buyers
    .map((b) => {
      const list = orders.filter((o) => o.buyer.id === b.id);
      const win = list.filter((o) => o.conversion.bucket === "converted_on_time").length;
      const done = list.filter((o) => ["converted_on_time", "converted_late", "lost", "overdue"].includes(o.conversion.bucket)).length;
      return { label: b.name, value: done ? win / done : 0, color: seriesColor(b.colorIndex), hint: `${win}/${done}`, done };
    })
    .filter((r) => r.done > 0)
    .sort((a, b) => b.value - a.value);

  return (
    <>
      <PageHeader
        eyebrow="Sample → bulk"
        title="Bulk conversion tracker"
        subtitle={`Every final sample submission has ${settings.conversionWindowDays} days to turn into a bulk PO.`}
        icon="Repeat2"
        tone="emerald"
        actions={
          user.role !== "merchandiser" && (
            <ButtonLink href="/md/conversion" variant="secondary">
              Analytics
            </ButtonLink>
          )
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Awaiting bulk PO" value={<CountUp value={count("in_window")} />} icon="Clock" tone="sky" />
        <StatTile label={`Not converted (${settings.conversionWindowDays}d+)`} value={<CountUp value={overdue} />} icon="CalendarClock" tone="rose" />
        <StatTile label={`Converted ≤ ${settings.conversionWindowDays}d`} value={<CountUp value={onTime} />} icon="BadgeCheck" tone="emerald" />
        <StatTile label="Converted late" value={<CountUp value={late} />} icon="Repeat2" tone="teal" />
        <StatTile label="On-time conversion rate" value={rate === null ? "—" : <CountUp value={rate} format="percent" />} icon="TrendingUp" tone="violet" hint={`${onTime} of ${closed} closed`} />
        <StatTile label="Bulk PO value" value={<CountUp value={poValue} format="compact" />} icon="IndianRupee" tone="amber" hint={converted.length ? `avg ${Math.round(avgDays)} days to PO` : undefined} />
      </div>

      <FilterBar>
        <FilterTabs
          param="bucket"
          options={[
            { value: "running", label: "Clock running", count: count("in_window") + overdue },
            ...BUCKETS.map((b) => ({ value: b, label: CONVERSION_BUCKET_META[b].label, count: count(b) })),
            { value: "all", label: "All", count: scoped.length },
          ]}
        />
        <FilterSelect param="buyer" label="Buyer" placeholder="All buyers" options={buyers.map((b) => ({ value: b.id, label: b.name }))} className="sm:ml-auto" />
      </FilterBar>

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Reveal>
          <Card className="overflow-hidden">
            {rows.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Style</Th>
                    <Th>Buyer</Th>
                    <Th>Final sample</Th>
                    <Th className="min-w-[200px]">{settings.conversionWindowDays}-day window</Th>
                    <Th>Status</Th>
                    <Th align="right">Bulk PO</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o) => {
                    const c = o.conversion;
                    const fs = c.finalSampleId ? sampleById.get(c.finalSampleId) : undefined;
                    const used = c.elapsedDays !== null ? Math.min(1, c.elapsedDays / settings.conversionWindowDays) : 0;
                    return (
                      <tr key={o.id} className={trHover}>
                        <Td>
                          <Link href={`/orders/${o.id}`} className="block hover:text-brand">
                            <span className="block text-[13px] font-bold text-ink-900">{o.styleNo}</span>
                            <span className="block max-w-[200px] truncate text-[11px] text-ink-500">{o.styleName}</span>
                          </Link>
                        </Td>
                        <Td>
                          <BuyerTag buyer={o.buyer} showCode={false} className="max-w-[160px]" />
                        </Td>
                        <Td>
                          {fs ? (
                            <Link href={`/samples/${fs.id}`} className="block hover:opacity-80">
                              <span className="font-mono text-xs font-bold text-ink-800">{fs.code}</span>
                              <span className="mt-0.5 block">
                                <SampleTypeBadge type={fs.type} round={fs.round} />
                              </span>
                            </Link>
                          ) : (
                            <span className="text-xs text-ink-400">{c.finalSubmittedAt ? "Manual" : "Not sent"}</span>
                          )}
                        </Td>
                        <Td>
                          {c.finalSubmittedAt ? (
                            <>
                              <ProgressBar
                                value={c.status === "open" ? used : 1}
                                tone={c.bucket === "overdue" ? "rose" : c.status === "converted" ? "emerald" : c.status === "lost" ? "slate" : (c.daysLeft ?? 0) <= 10 ? "amber" : "sky"}
                                label="Window used"
                              />
                              <p className="mt-1 text-[11px] text-ink-500">
                                Sent {formatDate(c.finalSubmittedAt)} ·{" "}
                                <b className={cn(c.bucket === "overdue" ? "text-rose-600" : "text-ink-700")}>
                                  {c.bucket === "in_window" ? `${c.daysLeft}d left` : c.bucket === "overdue" ? `${-(c.daysLeft ?? 0)}d over` : `${c.elapsedDays ?? "—"}d to decision`}
                                </b>
                              </p>
                            </>
                          ) : (
                            <span className="text-xs text-ink-400">Clock not started</span>
                          )}
                        </Td>
                        <Td>
                          <ConversionBadge bucket={c.bucket} />
                        </Td>
                        <Td align="right">
                          {c.status === "converted" ? (
                            <span className="block">
                              <span className="font-mono text-xs font-bold text-ink-800">{c.poNumber}</span>
                              <span className="block text-[11px] text-ink-500">
                                {c.poQty ? `${formatNumber(c.poQty)} pcs` : ""} {c.poValueInr ? `· ${formatMoneyCompact(c.poValueInr)}` : ""}
                              </span>
                            </span>
                          ) : (
                            <Link href={`/orders/${o.id}`} className="text-xs font-semibold text-brand hover:underline">
                              Update →
                            </Link>
                          )}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            ) : (
              <EmptyState icon={<Repeat2 />} title="Nothing in this view" description="The clock starts when a sample marked final is dispatched to the buyer." />
            )}
          </Card>
        </Reveal>
        <Reveal>
          <Card>
            <CardHeader title="On-time conversion by buyer" subtitle={`Converted ≤ ${settings.conversionWindowDays}d ÷ closed windows`} icon="Globe2" tone="sky" />
            <div className="p-5">
              <RankBars rows={perBuyer} format="percent" max={1} emptyLabel="No closed windows yet" />
              {rate !== null && <p className="mt-4 rounded-xl bg-ink-50 p-3 text-xs text-ink-600">Overall: <b className="text-ink-900">{formatPercent(rate)}</b> of closed windows converted on time.</p>}
            </div>
          </Card>
        </Reveal>
      </div>
    </>
  );
}
