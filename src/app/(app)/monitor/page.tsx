import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, MessageSquareText } from "lucide-react";
import { AskMerchandiserButton } from "@/components/mail/ask-merchandiser";
import { BuyerTag, DelayChip, OrderProgress, StageHealthBadge } from "@/components/orders/badges";
import { FilterBar, FilterSelect, FilterTabs } from "@/components/ui/filters";
import { Avatar, Card, CardHeader, EmptyState, PageHeader, StatTile, Table, Td, Th, trHover } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { CONFIRMATION_STAGE, STALE_ORDER_DAYS, STALE_STAGE_DAYS } from "@/lib/domain";
import { cn, formatDate, timeAgo } from "@/lib/format";
import { getNow, getToday } from "@/lib/server/data";
import { getMonitorData, MONITOR_VIEWS, PENDING_WINDOW_DAYS, type MonitorView, type OrderRow, type StageRow } from "@/lib/server/monitor";
import type { OrderView, StageView } from "@/lib/types";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Monitor" };

type SP = Promise<Record<string, string | string[] | undefined>>;

const VIEW_HELP: Record<MonitorView, string> = {
  stale: `Open sample orders with nothing recorded for ${STALE_ORDER_DAYS}+ days: no stage done, delay or remark.`,
  not_updated: `Stages that should have started but have had no update for ${STALE_STAGE_DAYS}+ days.`,
  delayed: "Sample orders with a recorded delay or a stage that is overdue right now.",
  pending: `Open stages whose deadline is within the next ${PENDING_WINDOW_DAYS} days.`,
  overdue: "Stages past their deadline. The merchandiser has to record a delay before they can mark them done.",
};

export default async function MonitorPage({ searchParams }: { searchParams: SP }) {
  await requirePermission("monitor");
  const sp = await searchParams;
  const today = getToday();
  const now = getNow();
  const merch = firstParam(sp.merch) ?? "";
  const buyer = firstParam(sp.buyer) ?? "";
  const viewParam = firstParam(sp.view);
  const view: MonitorView = MONITOR_VIEWS.some((v) => v.value === viewParam) ? (viewParam as MonitorView) : "stale";

  const data = await getMonitorData({ merch: merch || undefined, buyer: buyer || undefined, today, now });
  const counts: Record<MonitorView, number> = {
    stale: data.stale.length,
    not_updated: data.notUpdated.length,
    delayed: data.delayed.length,
    pending: data.pending.length,
    overdue: data.overdue.length,
  };
  const overdueBuyerWindows = data.overdue.filter((r) => r.stage.key === CONFIRMATION_STAGE).length;
  const href = (v: MonitorView, m = merch) => {
    const q = new URLSearchParams();
    if (v !== "stale") q.set("view", v);
    if (m) q.set("merch", m);
    if (buyer) q.set("buyer", buyer);
    const s = q.toString();
    return s ? `/monitor?${s}` : "/monitor";
  };

  return (
    <div>
      <PageHeader
        eyebrow="Monitoring"
        title="Monitor"
        subtitle="Sample orders that are not being followed up: stale orders, stages without updates, delays and deadlines. Ask the merchandiser directly from any row."
        icon="Radar"
        tone="rose"
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatTile label="Not followed up" value={counts.stale} hint={`${STALE_ORDER_DAYS}+ days without update`} icon="History" tone="slate" href={href("stale")} />
        <StatTile label="Stages not updated" value={counts.not_updated} hint={`${STALE_STAGE_DAYS}+ days silent`} icon="Clock" tone="violet" href={href("not_updated")} />
        <StatTile label="Delayed orders" value={counts.delayed} hint={`of ${data.orders.length} open`} icon="AlarmClock" tone="orange" href={href("delayed")} />
        <StatTile label="Pending stages" value={counts.pending} hint={`due in ≤ ${PENDING_WINDOW_DAYS} days`} icon="CalendarClock" tone="amber" href={href("pending")} />
        <StatTile
          label="Overdue stages"
          value={counts.overdue}
          hint={overdueBuyerWindows ? `incl. ${overdueBuyerWindows} buyer response${overdueBuyerWindows === 1 ? "" : "s"} past 45 days` : "past deadline"}
          icon="AlarmClock"
          tone="rose"
          href={href("overdue")}
        />
      </div>

      {/* Merchandiser scorecard */}
      <Card className="mb-6 overflow-hidden">
        <CardHeader title="Merchandiser follow-up" subtitle="Who needs a nudge. Click a number to see those rows." icon="UsersRound" tone="indigo" />
        {data.scorecard.length ? (
          <Table stack className="mt-4">
            <thead>
              <tr>
                <Th>Merchandiser</Th>
                <Th align="right">Open orders</Th>
                <Th align="right">Overdue stages</Th>
                <Th align="right">Not followed up</Th>
                <Th align="right">Stages not updated</Th>
                <Th align="right">Delays recorded</Th>
                <Th>Last activity</Th>
              </tr>
            </thead>
            <tbody>
              {data.scorecard.map((r) => (
                <tr key={r.merch.id} className={cn(trHover, merch === r.merch.id && "bg-brand/[0.04]")}>
                  <Td>
                    <Link href={href("stale", r.merch.id)} className="flex items-center gap-2.5 font-semibold text-ink-900 hover:text-brand">
                      <Avatar name={r.merch.name} tone="indigo" size="sm" />
                      {r.merch.name}
                    </Link>
                  </Td>
                  <Td label="Open orders" align="right">
                    {r.open}
                  </Td>
                  <Td label="Overdue stages" align="right">
                    <Count n={r.overdue} href={href("overdue", r.merch.id)} tone="rose" />
                  </Td>
                  <Td label="Not followed up" align="right">
                    <Count n={r.stale} href={href("stale", r.merch.id)} tone="slate" />
                  </Td>
                  <Td label="Stages not updated" align="right">
                    <Count n={r.notUpdated} href={href("not_updated", r.merch.id)} tone="violet" />
                  </Td>
                  <Td label="Delays recorded" align="right">
                    <Count n={r.delays} href={href("delayed", r.merch.id)} tone="orange" />
                  </Td>
                  <Td label="Last activity" className="text-[13px] whitespace-nowrap text-ink-600">
                    {r.lastActivity ? timeAgo(r.lastActivity, now) : "—"}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState title="No merchandisers yet" description="The admin creates merchandiser accounts in Users & Access." />
        )}
      </Card>

      <FilterBar>
        <FilterTabs param="view" options={MONITOR_VIEWS.map((v) => ({ value: v.value, label: v.label, count: counts[v.value] }))} />
        <FilterSelect param="merch" label="Merchandiser" placeholder="All merchandisers" options={data.merchandisers.map((m) => ({ value: m.id, label: m.name }))} />
        <FilterSelect param="buyer" label="Buyer" placeholder="All buyers" options={data.buyers.map((b) => ({ value: b.id, label: b.name }))} />
      </FilterBar>

      <Card className="overflow-hidden">
        <p className="border-b border-ink-100 px-5 py-3 text-[13px] text-ink-500">{VIEW_HELP[view]}</p>
        {view === "stale" || view === "delayed" ? (
          <OrderTable
            rows={view === "stale" ? data.stale : data.delayed}
            now={now}
            empty={view === "stale" ? "Every open sample order was updated recently." : "No delays recorded and nothing overdue."}
          />
        ) : (
          <StageTable
            rows={view === "overdue" ? data.overdue : view === "pending" ? data.pending : data.notUpdated}
            now={now}
            empty={view === "overdue" ? "No overdue stages." : view === "pending" ? "Nothing due in the next few days." : "Every started stage has a recent update."}
          />
        )}
      </Card>
    </div>
  );
}

function Count({ n, href, tone }: { n: number; href: string; tone: "rose" | "slate" | "violet" | "orange" }) {
  if (!n) return <span className="text-ink-300">0</span>;
  const cls = { rose: "bg-rose-50 text-rose-700", slate: "bg-slate-100 text-slate-700", violet: "bg-violet-50 text-violet-700", orange: "bg-orange-50 text-orange-700" }[tone];
  return (
    <Link href={href} className={cn("inline-flex min-w-8 justify-center rounded-md px-1.5 py-0.5 font-mono text-[12px] font-bold hover:underline", cls)}>
      {n}
    </Link>
  );
}

function OrderCell({ o }: { o: OrderView }) {
  return (
    <div className="min-w-[200px]">
      <Link href={`/sample-orders/${o.id}`} className="group inline-flex items-center gap-1 font-semibold text-ink-900 hover:text-brand">
        <span className="font-mono text-[12px] text-brand">{o.code}</span>
        <span className="max-w-[220px] truncate">{o.name}</span>
        <ArrowUpRight className="size-3.5 text-ink-300 group-hover:text-brand" aria-hidden />
      </Link>
      <div className="mt-0.5 flex items-center gap-2 text-[12px]">
        <BuyerTag buyer={o.buyer} showCode={false} />
        {o.ioNumber && <span className="font-mono text-[11px] text-ink-400">IO {o.ioNumber}</span>}
      </div>
    </div>
  );
}

function Note({ stage }: { stage: StageView | null }) {
  if (!stage) return <span className="text-ink-300">—</span>;
  const delay = stage.delays.at(-1);
  const items: ReactNode[] = [];
  if (delay)
    items.push(
      <p key="d" className="line-clamp-2 text-[12px] text-rose-700" title={stage.delays.map((d) => `+${d.days}d: ${d.reason}`).join("\n")}>
        <b>+{delay.days}d:</b> {delay.reason}
        {stage.delays.length > 1 && <span className="text-ink-400"> (+{stage.delays.length - 1} more)</span>}
      </p>,
    );
  if (stage.lastRemark)
    items.push(
      <p key="r" className="line-clamp-2 text-[12px] text-ink-600" title={stage.lastRemark.text}>
        <MessageSquareText className="mr-1 inline size-3 text-ink-400" aria-hidden />“{stage.lastRemark.text}”
      </p>,
    );
  if (stage.queries.length)
    items.push(
      <p key="q" className="text-[11px] text-violet-600">
        Asked {stage.queries.length}× by MD
      </p>,
    );
  return items.length ? <div className="max-w-[280px] space-y-0.5">{items}</div> : <span className="text-[12px] text-ink-300">No remarks</span>;
}

function deadline(s: StageView) {
  return (
    <div className="whitespace-nowrap">
      <p className="text-[13px] font-medium text-ink-800">{formatDate(s.plannedEnd)}</p>
      <p className={cn("text-[11px] font-semibold", s.dueInDays < 0 ? "text-rose-600" : s.dueInDays <= 1 ? "text-amber-600" : "text-ink-400")}>
        {s.dueInDays < 0 ? `${-s.dueInDays}d overdue` : s.dueInDays === 0 ? "due today" : `in ${s.dueInDays}d`}
      </p>
    </div>
  );
}

function StageTable({ rows, now, empty }: { rows: StageRow[]; now: number; empty: string }) {
  if (!rows.length) return <EmptyState title="All clear" description={empty} />;
  return (
    <Table stack>
      <thead>
        <tr>
          <Th>Sample order</Th>
          <Th>Stage</Th>
          <Th>Merchandiser</Th>
          <Th>Deadline</Th>
          <Th>Delays &amp; remarks</Th>
          <Th>Last update</Th>
          <Th align="right">Ask</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ order: o, stage: s, lastUpdate }) => (
          <tr key={`${o.id}:${s.key}`} className={trHover}>
            <Td>
              <OrderCell o={o} />
            </Td>
            <Td label="Stage">
              <p className="font-semibold text-ink-900">
                <span className="mr-1 font-mono text-[11px] text-ink-400">{s.number}</span>
                {s.name}
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <StageHealthBadge health={s.health} />
                <DelayChip days={s.delayDays} />
              </div>
            </Td>
            <Td label="Merchandiser" className="text-[13px] whitespace-nowrap">
              {o.merchandiser?.name ?? "—"}
            </Td>
            <Td label="Deadline">{deadline(s)}</Td>
            <Td label="Delays & remarks" className="max-md:col-span-2">
              <Note stage={s} />
            </Td>
            <Td label="Last update" className="text-[12px] whitespace-nowrap text-ink-600">
              {lastUpdate ? timeAgo(lastUpdate, now) : <span className="font-semibold text-rose-600">never</span>}
            </Td>
            <Td align="right">
              <AskMerchandiserButton
                orderId={o.id}
                orderCode={o.code}
                orderName={o.name}
                stageKey={s.key}
                stageName={s.name}
                merchandiserName={o.merchandiser?.name ?? null}
                label="Ask"
                size="xs"
              />
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function OrderTable({ rows, now, empty }: { rows: OrderRow[]; now: number; empty: string }) {
  if (!rows.length) return <EmptyState title="All clear" description={empty} />;
  return (
    <Table stack>
      <thead>
        <tr>
          <Th>Sample order</Th>
          <Th>Currently at</Th>
          <Th>Merchandiser</Th>
          <Th>Progress</Th>
          <Th>Delays &amp; remarks</Th>
          <Th>Last update</Th>
          <Th align="right">Ask</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ order: o, focus }) => (
          <tr key={o.id} className={trHover}>
            <Td>
              <OrderCell o={o} />
            </Td>
            <Td label="Currently at">
              <p className="max-w-[200px] truncate text-[13px] font-medium text-ink-800" title={o.location}>
                {o.location}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {o.overdueCount > 0 && <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-bold text-rose-700">{o.overdueCount} overdue</span>}
                <DelayChip days={o.delayDays} />
              </div>
            </Td>
            <Td label="Merchandiser" className="text-[13px] whitespace-nowrap">
              {o.merchandiser?.name ?? "—"}
            </Td>
            <Td label="Progress">
              <OrderProgress progress={o.progress} health={o.health} done={o.doneCount} total={o.totalCount} />
            </Td>
            <Td label="Delays & remarks" className="max-md:col-span-2">
              <Note stage={focus} />
            </Td>
            <Td label="Last update" className="text-[12px] whitespace-nowrap text-ink-600">
              {timeAgo(o.lastActivityAt, now)}
            </Td>
            <Td align="right">
              <AskMerchandiserButton
                orderId={o.id}
                orderCode={o.code}
                orderName={o.name}
                stageKey={focus?.key}
                stageName={focus?.name}
                merchandiserName={o.merchandiser?.name ?? null}
                label="Ask"
                size="xs"
              />
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
