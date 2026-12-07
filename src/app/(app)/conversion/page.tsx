import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, X } from "lucide-react";
import { BarChartX, ChartFrame, DataTable, type Series } from "@/components/charts/charts";
import { SEQUENTIAL, STATUS } from "@/components/charts/palette";
import { Funnel } from "@/components/md/funnel";
import { BuyerTag, CategoryBadge, ConversionBadge } from "@/components/orders/badges";
import { ConversionActions } from "@/components/orders/stage-board-conversion";
import { ConversionDetails } from "@/components/orders/stage-board-conversion-summary";
import { DelayButton } from "@/components/orders/stage-board-dialogs";
import { FilterBar, FilterSelect, FilterTabs, SearchInput } from "@/components/ui/filters";
import { Card, CardHeader, EmptyState, PageHeader, ProgressBar, StatTile, Table, Td, Th, trHover } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import type { ConversionStatus } from "@/lib/domain";
import { cn, diffDays, formatDate, formatDateShort, formatNumber, formatPercent } from "@/lib/format";
import { can } from "@/lib/roles";
import { getToday } from "@/lib/server/data";
import { loadOrder, loadOrders } from "@/lib/server/orders";
import type { OrderView } from "@/lib/types";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Bulk Conversion" };

type Search = Record<string, string | string[] | undefined>;

const TABS = ["awaiting", "responded", "converted", "rejected", "all"] as const;
type Tab = (typeof TABS)[number];
const isTab = (v: string | undefined): v is Tab => !!v && (TABS as readonly string[]).includes(v);

/** Series colours for the buyer chart (always shown with the legend and labels). */
const SERIES: Series[] = [
  { key: "awaiting", label: "Awaiting response", color: STATUS.neutral },
  { key: "responded", label: "Response received", color: "#257de0" },
  { key: "converted", label: "Converted", color: STATUS.good },
  { key: "rejected", label: "Rejected", color: STATUS.critical },
];

const STATUS_RANK: Record<ConversionStatus, number> = { awaiting: 0, responded: 1, converted: 2, rejected: 3, not_reached: 4 };
const decided = (o: OrderView) => o.conversion.status === "converted" || o.conversion.status === "rejected";

/** Open responses: closest to (or furthest past) the window end first. Decided: latest first. */
function byUrgency(a: OrderView, b: OrderView) {
  const ca = a.conversion;
  const cb = b.conversion;
  return (
    STATUS_RANK[ca.status] - STATUS_RANK[cb.status] ||
    (decided(a) ? (cb.decidedAt ?? "").localeCompare(ca.decidedAt ?? "") : (ca.daysLeft ?? 9999) - (cb.daysLeft ?? 9999)) ||
    a.code.localeCompare(b.code)
  );
}

export default async function ConversionPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission("viewOrders");
  const sp = await searchParams;
  const today = getToday();
  const canManage = can(user.role, "manageConversion");

  const rawTab = firstParam(sp.tab);
  const tab: Tab = isTab(rawTab) ? rawTab : "awaiting";
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();
  const buyerId = firstParam(sp.buyer) ?? "";
  const selectedId = firstParam(sp.o);

  const orders = await loadOrders({ cancelled: false });
  const count = (s: ConversionStatus) => orders.filter((o) => o.conversion.status === s).length;
  const development = count("not_reached");
  const awaiting = count("awaiting");
  const responded = count("responded");
  const converted = count("converted");
  const rejected = count("rejected");
  const reached = orders.filter((o) => o.conversion.status !== "not_reached");
  const answered = responded + converted + rejected;
  const decidedCount = converted + rejected;
  const overdueWindow = orders.filter((o) => o.conversion.status === "awaiting" && (o.conversion.daysLeft ?? 0) < 0).length;
  const poQty = orders.reduce((sum, o) => sum + (o.conversion.status === "converted" ? (o.conversion.poQty ?? 0) : 0), 0);

  // Buyer-wise split of the orders that reached Order Confirmation.
  const byBuyer = new Map<string, { buyer: string; awaiting: number; responded: number; converted: number; rejected: number; total: number }>();
  for (const o of reached) {
    const row = byBuyer.get(o.buyer.id) ?? { buyer: o.buyer.name, awaiting: 0, responded: 0, converted: 0, rejected: 0, total: 0 };
    const s = o.conversion.status as Exclude<ConversionStatus, "not_reached">;
    row[s] += 1;
    row.total += 1;
    byBuyer.set(o.buyer.id, row);
  }
  const buyerRows = [...byBuyer.values()].sort((a, b) => b.total - a.total || a.buyer.localeCompare(b.buyer));
  const chartRows = buyerRows.slice(0, 10);
  const tableRows = buyerRows.map((r) => ({ ...r, rate: r.converted + r.rejected ? r.converted / (r.converted + r.rejected) : null }));

  // Table rows.
  const matches = (o: OrderView) =>
    (!buyerId || o.buyer.id === buyerId) &&
    (!q || [o.code, o.name, o.ioNumber, o.style, o.buyer.name, o.buyer.code, o.merchandiser?.name ?? "", o.conversion.poNumber].some((v) => v.toLowerCase().includes(q)));
  const inTab = tab === "all" ? reached : reached.filter((o) => o.conversion.status === tab);
  const shown = inTab.filter(matches).sort(byUrgency);

  let selected: OrderView | null = null;
  if (selectedId) selected = orders.find((o) => o.id === selectedId) ?? (await loadOrder(selectedId));

  const buyers = [...new Map(reached.map((o) => [o.buyer.id, o.buyer])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const clearSelected = (() => {
    const p = new URLSearchParams();
    for (const k of ["tab", "q", "buyer"] as const) {
      const v = firstParam(sp[k]);
      if (v) p.set(k, v);
    }
    const s = p.toString();
    return s ? `/conversion?${s}` : "/conversion";
  })();

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        eyebrow={canManage ? "Merchandiser Portal" : "Monitoring"}
        title="Bulk Conversion"
        subtitle="Sample orders that reached Order Confirmation: the 45-day buyer-response window, responses and bulk decisions."
        icon="Repeat2"
        tone="emerald"
      />

      {/* KPIs */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatTile label="In development" value={formatNumber(development)} hint="Not at order confirmation yet" icon="CircleDashed" tone="slate" />
        <StatTile
          label="Awaiting response"
          value={formatNumber(awaiting)}
          hint={overdueWindow ? `${overdueWindow} past the 45-day window` : "Within the 45-day window"}
          icon="Clock"
          tone="sky"
          href="/conversion"
        />
        <StatTile label="Response received" value={formatNumber(responded)} hint="Decision pending" icon="Inbox" tone="violet" href="/conversion?tab=responded" />
        <StatTile
          label="Converted"
          value={formatNumber(converted)}
          hint={poQty ? `${formatNumber(poQty)} pcs on bulk POs` : "Bulk orders placed"}
          icon="BadgeCheck"
          tone="emerald"
          href="/conversion?tab=converted"
        />
        <StatTile label="Rejected" value={formatNumber(rejected)} hint="No bulk order" icon="CircleX" tone="rose" href="/conversion?tab=rejected" />
        <StatTile
          label="Conversion rate"
          value={decidedCount ? formatPercent(converted / decidedCount) : "—"}
          hint={decidedCount ? `${converted} of ${decidedCount} decided` : "No decisions yet"}
          icon="TrendingUp"
          tone="teal"
          href="/conversion?tab=all"
        />
      </div>

      {/* Funnel + buyer split */}
      <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Conversion funnel" subtitle={`${formatNumber(orders.length)} open and closed sample orders (cancelled excluded)`} icon="Route" tone="blue" />
          <div className="px-5 pt-4 pb-5">
            <Funnel
              steps={[
                {
                  label: "Reached order confirmation",
                  hint: "of all sample orders",
                  value: reached.length,
                  color: SEQUENTIAL[3],
                  share: orders.length ? reached.length / orders.length : null,
                },
                { label: "Buyer responded", hint: "of reached", value: answered, color: SEQUENTIAL[4], share: reached.length ? answered / reached.length : null },
                { label: "Converted to bulk", hint: "of responded", value: converted, color: SEQUENTIAL[6], share: answered ? converted / answered : null },
              ]}
            />
          </div>
        </Card>

        <ChartFrame
          title="Buyer-wise conversion"
          subtitle={buyerRows.length > 10 ? "Top 10 buyers by sample orders at order confirmation" : "Sample orders at order confirmation, by buyer"}
          legend={SERIES.map((s) => ({ label: s.label, color: s.color }))}
          table={
            <DataTable
              columns={[
                { key: "buyer", label: "Buyer" },
                { key: "awaiting", label: "Awaiting", format: "number" },
                { key: "responded", label: "Responded", format: "number" },
                { key: "converted", label: "Converted", format: "number" },
                { key: "rejected", label: "Rejected", format: "number" },
                { key: "total", label: "Total", format: "number" },
                { key: "rate", label: "Conversion", format: "percent" },
              ]}
              rows={tableRows}
            />
          }
        >
          {chartRows.length ? (
            <BarChartX data={chartRows} xKey="buyer" series={SERIES} stacked horizontal height={Math.max(180, chartRows.length * 36 + 40)} />
          ) : (
            <EmptyState className="py-10" title="No buyer responses to chart yet" description="Orders appear here once their costing sheet is done." />
          )}
        </ChartFrame>
      </div>

      {/* Pinned order (from ?o=) */}
      {selected && (
        <Card className="mb-5 ring-2 ring-brand/15">
          <CardHeader
            title={
              <span className="flex min-w-0 items-center gap-2">
                <span className="font-mono text-xs font-bold text-ink-500">{selected.code}</span>
                <span className="truncate">{selected.name}</span>
              </span>
            }
            subtitle={
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <BuyerTag buyer={selected.buyer} />
                {selected.merchandiser && <span>{selected.merchandiser.name}</span>}
              </span>
            }
            icon="Repeat2"
            tone="emerald"
            action={
              <>
                <Link href={`/sample-orders/${selected.id}`} className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand hover:underline">
                  Full page <ArrowUpRight className="size-3.5" />
                </Link>
                <Link
                  href={clearSelected}
                  scroll={false}
                  aria-label="Close"
                  title="Close"
                  className="grid size-7 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                >
                  <X className="size-4" />
                </Link>
              </>
            }
          />
          <div className="grid gap-5 px-5 pt-3 pb-5 md:grid-cols-[minmax(0,1fr)_220px]">
            <ConversionDetails order={selected} today={today} canConvert={canManage} />
            <div className="space-y-3">
              <p className="text-[11px] font-semibold tracking-wide text-ink-400 uppercase">Response window</p>
              <WindowCell order={selected} today={today} wide />
              {canManage && <OcDelay order={selected} today={today} size="sm" />}
            </div>
          </div>
        </Card>
      )}

      <FilterBar>
        <FilterTabs
          param="tab"
          options={[
            { value: "awaiting", label: "Awaiting response", count: awaiting },
            { value: "responded", label: "Response received", count: responded },
            { value: "converted", label: "Converted", count: converted },
            { value: "rejected", label: "Rejected", count: rejected },
            { value: "all", label: "Overall", count: reached.length },
          ]}
        />
        <SearchInput placeholder="Search order, PO no., buyer…" className="w-full sm:w-64" />
        <FilterSelect param="buyer" label="Buyer" placeholder="All buyers" options={buyers.map((b) => ({ value: b.id, label: b.name }))} />
      </FilterBar>

      <Card className="overflow-hidden">
        {shown.length ? (
          <Table stack>
            <thead>
              <tr>
                <Th>Sample order</Th>
                <Th>Buyer</Th>
                <Th>Merchandiser</Th>
                <Th>Reached</Th>
                <Th>Response window</Th>
                <Th>Response / outcome</Th>
                {canManage && <Th align="right">Actions</Th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o.id} id={`o-${o.id}`} className={cn(trHover, o.id === selected?.id && "bg-brand/[0.06]")}>
                  <Td className="max-w-[280px]">
                    <Link href={`/sample-orders/${o.id}`} className="group block min-w-0">
                      <span className="font-mono text-[11px] font-bold text-ink-500">{o.code}</span>
                      <span className="block truncate font-semibold text-ink-900 group-hover:text-brand group-hover:underline">{o.name}</span>
                    </Link>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <CategoryBadge category={o.category} quantity={o.quantity} />
                      {tab === "all" && <ConversionBadge status={o.conversion.status} />}
                    </div>
                  </Td>
                  <Td label="Buyer">
                    <BuyerTag buyer={o.buyer} />
                  </Td>
                  <Td label="Merchandiser" className="text-[13px]">
                    {o.merchandiser?.name ?? "—"}
                  </Td>
                  <Td label="Reached" className="font-mono text-[12.5px] whitespace-nowrap">
                    {formatDate(o.conversion.reachedAt)}
                  </Td>
                  <Td label="Response window">
                    <WindowCell order={o} today={today} />
                  </Td>
                  <Td label="Response / outcome" className="max-w-[320px] max-md:col-span-2">
                    <Outcome order={o} />
                  </Td>
                  {canManage && (
                    <Td align="right">
                      <div className="flex flex-wrap justify-end gap-1.5 max-md:justify-start">
                        <ConversionActions order={o} today={today} size="xs" />
                        <OcDelay order={o} today={today} size="xs" />
                      </div>
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState
            title={reached.length ? "Nothing in this list" : "No sample order has reached order confirmation yet"}
            description={
              reached.length ? "Try another tab or clear the search." : "An order arrives here when its costing sheet is done and the 45-day buyer-response window starts."
            }
          />
        )}
      </Card>
    </div>
  );
}

/** 45-day response window: elapsed share and days left, or how long the decision took. */
function WindowCell({ order: o, today, wide = false }: { order: OrderView; today: string; wide?: boolean }) {
  const c = o.conversion;
  if (!c.reachedAt) return <span className="text-[12px] text-ink-400">Not reached yet</span>;
  if (c.status === "converted" || c.status === "rejected") {
    const took = c.decidedAt ? diffDays(c.reachedAt, c.decidedAt) : null;
    return (
      <span className="text-[12px] text-ink-600">
        {took === null ? "Decided" : `Decided in ${took} day${took === 1 ? "" : "s"}`}
        {c.decidedAt && <span className="block text-[11px] text-ink-400">{formatDate(c.decidedAt)}</span>}
      </span>
    );
  }
  const total = c.dueAt ? Math.max(1, diffDays(c.reachedAt, c.dueAt)) : 45;
  const elapsed = Math.max(0, diffDays(c.reachedAt, today));
  const left = c.daysLeft ?? total - elapsed;
  const tone = left < 0 ? "rose" : left <= 7 ? "amber" : "blue";
  const text = left < 0 ? `${-left}d overdue` : left === 0 ? "ends today" : `${left}d left`;
  return (
    <div className={wide ? "w-full" : "w-40 max-md:w-full"}>
      <ProgressBar value={elapsed / total} tone={tone} label={`Response window: ${text}`} />
      <p className="mt-1 flex justify-between gap-2 text-[11px]">
        <span className={cn(left < 0 ? "font-semibold text-rose-700" : left <= 7 ? "font-semibold text-amber-700" : "text-ink-600")}>{text}</span>
        {c.dueAt && <span className="text-ink-400">ends {formatDateShort(c.dueAt)}</span>}
      </p>
    </div>
  );
}

function Outcome({ order: o }: { order: OrderView }) {
  const c = o.conversion;
  if (c.status === "converted")
    return (
      <span className="text-[13px] text-ink-700">
        PO <b className="font-mono">{c.poNumber || "—"}</b>
        {c.poQty ? <span className="text-ink-500"> · {formatNumber(c.poQty)} pcs</span> : null}
      </span>
    );
  if (c.status === "rejected")
    return (
      <p className="line-clamp-2 text-[12.5px] text-rose-800" title={c.reason}>
        {c.reason || "Rejected"}
      </p>
    );
  if (c.response)
    return (
      <div className="min-w-0">
        <p className="line-clamp-2 text-[12.5px] text-ink-700" title={c.response}>
          {c.response}
        </p>
        {c.respondedAt && <p className="mt-0.5 text-[11px] text-ink-400">{formatDate(c.respondedAt)}</p>}
      </div>
    );
  return <span className="text-[12px] text-ink-400">No response yet</span>;
}

/** Delay on the Order Confirmation stage (extends the window) once it is overdue. */
function OcDelay({ order, today, size }: { order: OrderView; today: string; size: "xs" | "sm" }) {
  const oc = order.stages.find((s) => s.role === "confirmation");
  if (!oc || !oc.canDelay || decided(order) || order.cancelled) return null;
  return <DelayButton order={order} stage={oc} today={today} size={size} />;
}
