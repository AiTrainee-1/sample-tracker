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
import { isConversionPending, type ConversionStatus } from "@/lib/domain";
import { cn, diffDays, formatDate, formatDateShort, formatNumber, formatPercent } from "@/lib/format";
import { can } from "@/lib/roles";
import { getToday } from "@/lib/server/data";
import { loadOrder, loadOrders } from "@/lib/server/orders";
import type { OrderView } from "@/lib/types";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Bulk Conversion" };

type Search = Record<string, string | string[] | undefined>;

/** Order Confirmation outcome as the merchandiser marks it. */
const TABS = ["pending", "done", "cancelled", "all"] as const;
type Tab = (typeof TABS)[number];
const isTab = (v: string | undefined): v is Tab => !!v && (TABS as readonly string[]).includes(v);
const IN_TAB: Record<Exclude<Tab, "all">, (s: ConversionStatus) => boolean> = {
  pending: isConversionPending,
  done: (s) => s === "converted",
  cancelled: (s) => s === "rejected",
};

/** Series colours for the buyer chart (always shown with the legend and labels). */
const SERIES: Series[] = [
  { key: "pending", label: "Pending", color: STATUS.warning },
  { key: "done", label: "Done (converted)", color: STATUS.good },
  { key: "cancelled", label: "Cancelled (not converted)", color: STATUS.critical },
];

const STATUS_RANK: Record<ConversionStatus, number> = { awaiting: 0, responded: 0, converted: 2, rejected: 3, not_reached: 4 };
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
  const tab: Tab = isTab(rawTab) ? rawTab : "pending";
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();
  const buyerId = firstParam(sp.buyer) ?? "";
  const selectedId = firstParam(sp.o);

  const orders = await loadOrders({ cancelled: false });
  const count = (s: ConversionStatus) => orders.filter((o) => o.conversion.status === s).length;
  const development = count("not_reached");
  const pending = count("awaiting") + count("responded");
  const converted = count("converted");
  const rejected = count("rejected");
  const reached = orders.filter((o) => o.conversion.status !== "not_reached");
  const decidedCount = converted + rejected;
  const overdueWindow = orders.filter((o) => isConversionPending(o.conversion.status) && (o.conversion.daysLeft ?? 0) < 0).length;
  const poQty = orders.reduce((sum, o) => sum + (o.conversion.status === "converted" ? (o.conversion.poQty ?? 0) : 0), 0);

  // Buyer-wise split of the orders that reached Order Confirmation.
  const byBuyer = new Map<string, { buyer: string; pending: number; done: number; cancelled: number; total: number }>();
  for (const o of reached) {
    const row = byBuyer.get(o.buyer.id) ?? { buyer: o.buyer.name, pending: 0, done: 0, cancelled: 0, total: 0 };
    const s = o.conversion.status;
    if (s === "converted") row.done += 1;
    else if (s === "rejected") row.cancelled += 1;
    else row.pending += 1;
    row.total += 1;
    byBuyer.set(o.buyer.id, row);
  }
  const buyerRows = [...byBuyer.values()].sort((a, b) => b.total - a.total || a.buyer.localeCompare(b.buyer));
  const chartRows = buyerRows.slice(0, 10);
  const tableRows = buyerRows.map((r) => ({ ...r, rate: r.done + r.cancelled ? r.done / (r.done + r.cancelled) : null }));

  // Table rows.
  const matches = (o: OrderView) =>
    (!buyerId || o.buyer.id === buyerId) &&
    (!q || [o.code, o.name, o.ioNumber, o.style, o.buyer.name, o.buyer.code, o.merchandiser?.name ?? "", o.conversion.poNumber].some((v) => v.toLowerCase().includes(q)));
  const inTab = tab === "all" ? reached : reached.filter((o) => IN_TAB[tab](o.conversion.status));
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
        subtitle="Order Confirmation opens when the Costing Sheet is done. Each sample order is then Pending, Done (converted to bulk) or Cancelled (not converted)."
        icon="Repeat2"
        tone="emerald"
      />

      {/* KPIs */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <StatTile label="In development" value={formatNumber(development)} hint="Costing Sheet not done yet" icon="CircleDashed" tone="slate" />
        <StatTile
          label="Pending"
          value={formatNumber(pending)}
          hint={overdueWindow ? `${overdueWindow} past the 45-day window` : "Bulk decision not confirmed"}
          icon="Hourglass"
          tone={overdueWindow ? "rose" : "amber"}
          href="/conversion"
        />
        <StatTile
          label="Done"
          value={formatNumber(converted)}
          hint={poQty ? `Converted · ${formatNumber(poQty)} pcs on bulk POs` : "Converted to bulk orders"}
          icon="BadgeCheck"
          tone="emerald"
          href="/conversion?tab=done"
        />
        <StatTile label="Cancelled" value={formatNumber(rejected)} hint="Not converted to bulk" icon="CircleX" tone="rose" href="/conversion?tab=cancelled" />
        <StatTile
          label="Conversion rate"
          value={decidedCount ? formatPercent(converted / decidedCount) : "—"}
          hint={decidedCount ? `${converted} done of ${decidedCount} decided` : "Nothing decided yet"}
          icon="TrendingUp"
          tone="teal"
          href="/conversion?tab=all"
          className="max-sm:col-span-2"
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
                {
                  label: "Decided (Done or Cancelled)",
                  hint: "of reached",
                  value: decidedCount,
                  color: SEQUENTIAL[4],
                  share: reached.length ? decidedCount / reached.length : null,
                },
                { label: "Done: converted to bulk", hint: "of decided", value: converted, color: SEQUENTIAL[6], share: decidedCount ? converted / decidedCount : null },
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
                { key: "pending", label: "Pending", format: "number" },
                { key: "done", label: "Done", format: "number" },
                { key: "cancelled", label: "Cancelled", format: "number" },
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
            <EmptyState className="py-10" title="Nothing at Order Confirmation yet" description="Orders appear here once their Costing Sheet is done." />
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
            { value: "pending", label: "Pending", count: pending },
            { value: "done", label: "Done", count: converted },
            { value: "cancelled", label: "Cancelled", count: rejected },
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
                <Th>Status / details</Th>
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
                      <ConversionBadge status={o.conversion.status} />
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
                  <Td label="Status / details" className="max-w-[320px] max-md:col-span-2">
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
            title={reached.length ? "Nothing in this list" : "No sample order has reached Order Confirmation yet"}
            description={reached.length ? "Try another tab or clear the search." : "An order arrives here when its Costing Sheet is done and the 45-day window starts."}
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
        Converted · PO <b className="font-mono">{c.poNumber || "—"}</b>
        {c.poQty ? <span className="text-ink-500"> · {formatNumber(c.poQty)} pcs</span> : null}
      </span>
    );
  if (c.status === "rejected")
    return (
      <p className="line-clamp-2 text-[12.5px] text-rose-800" title={c.reason}>
        Not converted{c.reason ? `: ${c.reason}` : ""}
      </p>
    );
  if (c.response)
    return (
      <div className="min-w-0">
        <p className="line-clamp-2 text-[12.5px] text-ink-700" title={c.response}>
          {c.response}
        </p>
        {c.respondedAt && <p className="mt-0.5 text-[11px] text-ink-400">Updated {formatDate(c.respondedAt)}</p>}
      </div>
    );
  return <span className="text-[12px] text-ink-400">No update yet</span>;
}

/** Delay on the Order Confirmation stage (extends the window) once it is overdue. */
function OcDelay({ order, today, size }: { order: OrderView; today: string; size: "xs" | "sm" }) {
  const oc = order.stages.find((s) => s.role === "confirmation");
  if (!oc || !oc.canDelay || decided(order) || order.cancelled) return null;
  return <DelayButton order={order} stage={oc} today={today} size={size} />;
}
