import type { Metadata } from "next";
import Link from "next/link";
import { AlarmClock, ArrowUpRight, Hourglass, LayoutDashboard } from "lucide-react";
import { BarChartX, ChartFrame, DataTable } from "@/components/charts/charts";
import { STATUS } from "@/components/charts/palette";
import { Funnel } from "@/components/md/funnel";
import { MdHero } from "@/components/md/md-hero";
import { Stagger, StaggerItem } from "@/components/ui/motion";
import { ButtonLink, Card, CardHeader, EmptyState, StatTile } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { formatDateShort, formatPercent } from "@/lib/format";
import { getOverview, greetingFor } from "@/lib/server/analytics";
import { getNow, getToday } from "@/lib/server/data";

export const metadata: Metadata = { title: "Overview" };

const IN_PROGRESS = "#257de0";
const RESPONDED = "#6a4ce2";

export default async function OverviewPage() {
  const user = await requirePermission("monitor");
  const today = getToday();
  const now = getNow();
  const ov = await getOverview(today, now);
  const t = ov.totals;
  const firstName = user.isSystemAdmin ? "Admin" : (user.name.split(/\s+/)[0] ?? user.name);
  const waiting = t.awaiting + t.responded;

  const hero = (
    <MdHero
      greeting={greetingFor(now)}
      firstName={firstName}
      today={today}
      chips={[
        { label: t.overdueStages === 1 ? "stage overdue" : "stages overdue", value: t.overdueStages, tone: "rose", href: "/monitor?view=overdue" },
        { label: "due this week", value: t.dueThisWeek, tone: "amber", href: "/md/tna" },
        { label: "awaiting buyer", value: waiting, tone: "violet", href: "/conversion" },
        { label: "converted to bulk", value: t.converted, tone: "emerald", href: "/conversion" },
      ]}
    />
  );

  if (t.all === 0)
    return (
      <div>
        {hero}
        <Card>
          <EmptyState
            icon={<LayoutDashboard />}
            title="No sample orders yet"
            description={
              user.role === "admin"
                ? "When merchandisers create sample orders, this overview fills in. To explore it now, load the demo data from the admin page."
                : "When merchandisers create sample orders, this overview fills in automatically."
            }
            action={user.role === "admin" ? <ButtonLink href="/admin">Open admin</ButtonLink> : undefined}
          />
        </Card>
      </div>
    );

  const legendState = [
    { label: "In development", color: IN_PROGRESS },
    { label: "Awaiting response", color: STATUS.warning },
    { label: "Response received", color: RESPONDED },
    { label: "Converted", color: STATUS.good },
    { label: "Rejected", color: STATUS.critical },
  ];
  const rowsHeight = (n: number) => Math.max(160, n * 36 + 44);

  return (
    <div>
      {hero}

      <Stagger className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StaggerItem>
          <StatTile label="Open sample orders" value={t.open} hint={`${t.development} in development`} icon="Shirt" tone="blue" href="/md/tna" />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Running late"
            value={t.runningLate}
            hint={`${t.onTrack} on track`}
            icon="Clock"
            tone={t.runningLate ? "rose" : "emerald"}
            href="/md/tna?scope=late"
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Overdue stages" value={t.overdueStages} hint="past their planned end" icon="CircleX" tone={t.overdueStages ? "rose" : "emerald"} href="/monitor" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Due this week" value={t.dueThisWeek} hint="stage completions in 7 days" icon="CalendarClock" tone="amber" href="/md/tna" />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Awaiting buyer response"
            value={waiting}
            hint={t.windowOverdue ? `${t.windowOverdue} past the 45-day window` : `${t.responded} replied, decision pending`}
            icon="Inbox"
            tone={t.windowOverdue ? "rose" : "violet"}
            href="/conversion"
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Conversion rate"
            value={t.conversionRate === null ? "—" : formatPercent(t.conversionRate)}
            hint={`${t.converted} converted · ${t.rejected} rejected`}
            icon="TrendingUp"
            tone="emerald"
            href="/conversion"
          />
        </StaggerItem>
      </Stagger>

      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <ChartFrame
          className="xl:col-span-2"
          title="Sample orders by buyer"
          subtitle="Every sample order (cancelled excluded), split by where it stands"
          legend={legendState}
          table={
            <DataTable
              columns={[
                { key: "buyer", label: "Buyer" },
                { key: "development", label: "Development", align: "right" },
                { key: "awaiting", label: "Awaiting", align: "right" },
                { key: "responded", label: "Responded", align: "right" },
                { key: "converted", label: "Converted", align: "right" },
                { key: "rejected", label: "Rejected", align: "right" },
                { key: "total", label: "Total", align: "right" },
              ]}
              rows={ov.byBuyer}
            />
          }
        >
          <BarChartX
            data={ov.byBuyer}
            xKey="buyer"
            horizontal
            stacked
            height={rowsHeight(ov.byBuyer.length)}
            series={[
              { key: "development", label: "In development", color: IN_PROGRESS },
              { key: "awaiting", label: "Awaiting response", color: STATUS.warning },
              { key: "responded", label: "Response received", color: RESPONDED },
              { key: "converted", label: "Converted", color: STATUS.good },
              { key: "rejected", label: "Rejected", color: STATUS.critical },
            ]}
          />
        </ChartFrame>

        <Card className="p-5">
          <h3 className="text-[15px] font-bold tracking-tight text-ink-900">Sample to bulk</h3>
          <p className="mt-0.5 mb-4 text-xs text-ink-500">How far sample orders have travelled towards a bulk order</p>
          <Funnel
            steps={[
              { label: "Sample orders", value: ov.funnel.created, color: IN_PROGRESS },
              { label: "Reached order confirmation", hint: "sampling done", value: ov.funnel.reachedOc, color: "#5294e6", share: ov.funnel.created ? ov.funnel.reachedOc / ov.funnel.created : null },
              { label: "Buyer responded", value: ov.funnel.responded, color: RESPONDED, share: ov.funnel.reachedOc ? ov.funnel.responded / ov.funnel.reachedOc : null },
              { label: "Converted to bulk", value: ov.funnel.converted, color: STATUS.good, share: ov.funnel.responded ? ov.funnel.converted / ov.funnel.responded : null },
            ]}
          />
          <p className="mt-4 text-[11px] text-ink-400">Percentages are of the step above.</p>
        </Card>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <ChartFrame
          title="Where orders are now"
          subtitle="Orders in development by their current stage, plus those waiting on the buyer"
          legend={[
            { label: "On track", color: IN_PROGRESS },
            { label: "Overdue", color: STATUS.critical },
          ]}
          table={
            <DataTable
              columns={[
                { key: "stage", label: "Stage" },
                { key: "onTrack", label: "On track", align: "right" },
                { key: "overdue", label: "Overdue", align: "right" },
              ]}
              rows={ov.whereNow}
            />
          }
        >
          {ov.whereNow.length ? (
            <BarChartX
              data={ov.whereNow}
              xKey="stage"
              horizontal
              stacked
              height={rowsHeight(ov.whereNow.length)}
              series={[
                { key: "onTrack", label: "On track", color: IN_PROGRESS },
                { key: "overdue", label: "Overdue", color: STATUS.critical },
              ]}
            />
          ) : (
            <p className="py-10 text-center text-sm text-ink-400">No order is in development or waiting on a buyer.</p>
          )}
        </ChartFrame>

        <ChartFrame
          title="Where the days are lost"
          subtitle="Delay days recorded per stage (top 8), all sample orders"
          table={
            <DataTable
              columns={[
                { key: "stage", label: "Stage" },
                { key: "days", label: "Delay days", align: "right" },
                { key: "count", label: "Delays", align: "right" },
                { key: "topReason", label: "Most common reason" },
              ]}
              rows={ov.delaysByStage}
            />
          }
        >
          {ov.delaysByStage.length ? (
            <BarChartX
              data={ov.delaysByStage}
              xKey="stage"
              horizontal
              format="days"
              height={rowsHeight(ov.delaysByStage.length)}
              series={[{ key: "days", label: "Delay days", color: STATUS.serious, format: "days" }]}
            />
          ) : (
            <p className="py-10 text-center text-sm text-ink-400">No delays recorded yet.</p>
          )}
        </ChartFrame>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <ChartFrame
          title="Merchandiser workload"
          subtitle="Open sample orders and overdue stages per merchandiser"
          legend={[
            { label: "Open orders", color: IN_PROGRESS },
            { label: "Overdue stages", color: STATUS.critical },
          ]}
          action={
            <Link href="/team" className="text-xs font-semibold text-brand hover:underline">
              Team
            </Link>
          }
          table={
            <DataTable
              columns={[
                { key: "name", label: "Merchandiser" },
                { key: "open", label: "Open orders", align: "right" },
                { key: "late", label: "Running late", align: "right" },
                { key: "overdue", label: "Overdue stages", align: "right" },
              ]}
              rows={ov.workload}
            />
          }
        >
          {ov.workload.length ? (
            <BarChartX
              data={ov.workload}
              xKey="name"
              height={260}
              series={[
                { key: "open", label: "Open orders", color: IN_PROGRESS },
                { key: "overdue", label: "Overdue stages", color: STATUS.critical },
              ]}
            />
          ) : (
            <p className="py-10 text-center text-sm text-ink-400">No merchandisers yet.</p>
          )}
        </ChartFrame>

        <ChartFrame
          title="New sample orders vs converted"
          subtitle="Last 6 months · by order date and by bulk decision date"
          legend={[
            { label: "New sample orders", color: IN_PROGRESS },
            { label: "Converted to bulk", color: STATUS.good },
          ]}
          table={
            <DataTable
              columns={[
                { key: "month", label: "Month" },
                { key: "created", label: "New sample orders", align: "right" },
                { key: "converted", label: "Converted", align: "right" },
              ]}
              rows={ov.monthly}
            />
          }
        >
          <BarChartX
            data={ov.monthly}
            xKey="month"
            height={260}
            series={[
              { key: "created", label: "New sample orders", color: IN_PROGRESS },
              { key: "converted", label: "Converted to bulk", color: STATUS.good },
            ]}
          />
        </ChartFrame>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 xl:items-start">
        <Card className="pb-2">
          <CardHeader
            title="Overdue right now"
            subtitle="Open stages past their planned end, longest first"
            icon="AlarmClock"
            tone="rose"
            action={
              <Link href="/monitor" className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand hover:underline">
                Monitor <ArrowUpRight className="size-3.5" />
              </Link>
            }
          />
          {ov.overdueNow.length ? (
            <ul className="mt-3 divide-y divide-ink-100">
              {ov.overdueNow.map((r) => (
                <li key={`${r.orderId}-${r.stage}`}>
                  <Link href={`/sample-orders/${r.orderId}`} className="flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-brand/[0.035]">
                    <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: r.buyerColor }} title={r.buyerName} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="font-mono text-[12.5px] font-bold text-ink-900">{r.code}</span>
                        <span className="truncate text-[13px] font-semibold text-ink-800">{r.stage}</span>
                      </span>
                      <span className="block truncate text-[11.5px] text-ink-500">
                        {r.name} · {r.buyerName} · {r.merchandiser}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-mono text-[13px] font-bold text-rose-600">{r.daysOverdue}d late</span>
                      <span className={r.delayRecorded ? "text-[10.5px] text-ink-500" : "text-[10.5px] font-semibold text-amber-700"}>
                        {r.delayRecorded ? "delay recorded" : "no delay recorded"}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center justify-center gap-2 px-5 py-10 text-sm text-emerald-700">
              <AlarmClock className="size-4" aria-hidden /> Nothing is overdue right now.
            </p>
          )}
        </Card>

        <Card className="pb-2">
          <CardHeader title="Recent delays" subtitle="The latest delays merchandisers recorded, with their reasons" icon="History" tone="amber" />
          {ov.recentDelays.length ? (
            <ul className="mt-3 divide-y divide-ink-100">
              {ov.recentDelays.map((d, i) => (
                <li key={`${d.orderId}-${d.at}-${i}`}>
                  <Link href={`/sample-orders/${d.orderId}`} className="flex items-start gap-3 px-5 py-2.5 transition-colors hover:bg-brand/[0.035]">
                    <span className="mt-1.5 size-2.5 shrink-0 rounded-[3px]" style={{ background: d.buyerColor }} title={d.buyerName} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="font-mono text-[12.5px] font-bold text-ink-900">{d.code}</span>
                        <span className="truncate text-[13px] font-semibold text-ink-800">{d.stage}</span>
                      </span>
                      <span className="line-clamp-2 text-[12px] text-ink-600">{d.reason}</span>
                      <span className="block text-[10.5px] text-ink-400">
                        {d.byName} · {formatDateShort(d.at)} · {d.buyerName}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-md bg-orange-50 px-1.5 py-0.5 font-mono text-[11.5px] font-bold text-orange-700 ring-1 ring-orange-200">+{d.days}d</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center justify-center gap-2 px-5 py-10 text-sm text-ink-400">
              <Hourglass className="size-4" aria-hidden /> No delays recorded yet.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
