import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Types } from "mongoose";
import { AlertTriangle, ArrowUpRight, Ban, CalendarClock, ListChecks, MapPin, Pencil, UserRound } from "lucide-react";
import { ActivityFeed } from "@/components/activity-feed";
import { FileList } from "@/components/files/file-list";
import { AskMerchandiserButton } from "@/components/mail/ask-merchandiser";
import { BuyerTag, CategoryBadge, DelayChip, OrderStateBadge, StageHealthBadge } from "@/components/orders/badges";
import { StageBoard, StageLegend } from "@/components/orders/stage-board";
import { ConversionDetails, Quote } from "@/components/orders/stage-board-conversion-summary";
import { OrderPanel } from "@/components/orders/order-panel";
import { OrderManageActions } from "@/components/orders/stage-board-order-actions";
import { ButtonLink, Card, CardHeader, KeyValue, PageHeader, RingGauge } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { CONVERSION_META, FABRIC_TYPES, SAMPLE_CATEGORIES } from "@/lib/domain";
import { cn, diffDays, formatDate, formatDateTime, formatNumber, relativeDays } from "@/lib/format";
import { can } from "@/lib/roles";
import { getNow, getToday, loadActivity } from "@/lib/server/data";
import { loadOrder } from "@/lib/server/orders";
import type { OrderView } from "@/lib/types";
import { isObjectId } from "@/lib/validations";

export const metadata: Metadata = { title: "Sample order" };

export default async function SampleOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("viewOrders");
  const { id } = await params;
  if (!isObjectId(id)) notFound();
  const [order, activity] = await Promise.all([loadOrder(id), loadActivity({ order: new Types.ObjectId(id) }, 40)]);
  if (!order) notFound();
  const today = getToday();
  const now = getNow();

  const canEdit = can(user.role, "editOrders");
  const canUpdate = can(user.role, "updateStages");
  const canConvert = can(user.role, "manageConversion");
  const canAsk = can(user.role, "queryMerchandiser");
  const closed = order.cancelled || order.conversion.status === "converted" || order.conversion.status === "rejected";

  const deliveryRisk = !order.cancelled && !!order.deliveryDate && !!order.plannedFinish && order.plannedFinish > order.deliveryDate;

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        eyebrow={
          <Link href="/sample-orders" className="hover:underline">
            Sample Orders
          </Link>
        }
        title={order.name}
        icon="Shirt"
        tone="blue"
        actions={
          <>
            {canUpdate && !closed && (
              <ButtonLink href={`/status?o=${order.id}`} size="sm">
                <ListChecks /> Update stages
              </ButtonLink>
            )}
            <OrderPanel label="Order details" icon="ClipboardList" tone="blue" title="Order details" subtitle={`${order.code} · ${order.name}`}>
              <OrderDetails order={order} />
            </OrderPanel>
            <OrderPanel label="Activity" icon="History" tone="slate" title="Activity" subtitle="Everything recorded on this sample order" count={activity.length}>
              <ActivityFeed items={activity} now={now} empty="No activity recorded yet." />
            </OrderPanel>
            {canAsk && <AskMerchandiserButton orderId={order.id} orderCode={order.code} orderName={order.name} merchandiserName={order.merchandiser?.name ?? null} />}
            {canEdit && (
              <>
                <ButtonLink href={`/sample-orders/${order.id}/edit`} variant="secondary" size="sm">
                  <Pencil /> Edit
                </ButtonLink>
                <OrderManageActions order={order} />
              </>
            )}
          </>
        }
      >
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-600">
          <span className="font-mono text-xs font-bold text-ink-500">{order.code}</span>
          <OrderStateBadge state={order.state} />
          <CategoryBadge category={order.category} quantity={order.quantity} />
          <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold text-ink-600">{FABRIC_TYPES[order.fabricType].label}</span>
          <BuyerTag buyer={order.buyer} />
          {order.isDemo && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-600/20">Demo data</span>}
        </div>
      </PageHeader>

      {order.cancelled && (
        <Alert tone="slate" icon={<Ban />} title="This sample order is cancelled">
          {order.cancelReason || "No reason was recorded."} Stages are frozen until the order is reopened.
        </Alert>
      )}
      {deliveryRisk && (
        <Alert tone="rose" icon={<AlertTriangle />} title="Delivery date at risk">
          Sampling is now planned to finish on <b>{formatDate(order.plannedFinish)}</b>, {diffDays(order.deliveryDate!, order.plannedFinish!)} day
          {diffDays(order.deliveryDate!, order.plannedFinish!) === 1 ? "" : "s"} after the delivery date ({formatDate(order.deliveryDate)}).
        </Alert>
      )}

      {/* Summary and bulk conversion side by side; the stages get the full width below. */}
      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <ProgressSummary order={order} today={today} />
        <ConversionCard order={order} today={today} canConvert={canConvert} />
      </div>

      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-bold text-ink-900">Stages</h2>
            <p className="text-xs text-ink-500">
              {canUpdate ? "Mark stages done, record delays and add remarks here or on the Sample Order Status page." : "Read-only view of every stage, its plan and its history."}
            </p>
          </div>
          <StageLegend />
        </div>
        <StageBoard order={order} today={today} mode={canUpdate ? "edit" : "view"} />
      </Card>
    </div>
  );
}

/* ----------------------------------------------------------------- alerts */

const ALERT_TONE = {
  rose: "border-rose-200 bg-rose-50/80 text-rose-800 [&_svg]:text-rose-600",
  slate: "border-ink-200 bg-ink-50 text-ink-700 [&_svg]:text-ink-500",
} as const;

function Alert({ tone, icon, title, children }: { tone: keyof typeof ALERT_TONE; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div role={tone === "rose" ? "alert" : "status"} className={cn("mb-4 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm", ALERT_TONE[tone])}>
      <span className="mt-0.5 shrink-0 [&_svg]:size-4.5">{icon}</span>
      <div className="min-w-0">
        <p className="font-bold">{title}</p>
        <p className="mt-0.5">{children}</p>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- progress */

function ProgressSummary({ order: o, today }: { order: OrderView; today: string }) {
  const daysToDelivery = o.deliveryDate ? diffDays(today, o.deliveryDate) : null;
  return (
    <Card className="h-full p-5">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <RingGauge value={o.progress} tone={o.overdueCount ? "rose" : o.progress >= 1 ? "emerald" : "blue"} size={92} stroke={9}>
          <span className="leading-tight">
            <span className="block font-mono text-lg font-bold text-ink-900">{Math.round(o.progress * 100)}%</span>
            <span className="block text-[10.5px] text-ink-500">
              {o.doneCount}/{o.totalCount} done
            </span>
          </span>
        </RingGauge>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="size-4 text-brand" aria-hidden />
            <span className="text-[11px] font-semibold tracking-wide text-ink-400 uppercase">Now at</span>
            <span className="text-[15px] font-bold text-ink-900">{o.location}</span>
            {o.health && <StageHealthBadge health={o.health} />}
          </div>
          <dl className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-4">
            <Metric label="Overdue stages" value={o.overdueCount} tone={o.overdueCount ? "text-rose-700" : undefined} />
            <Metric
              label="Delays recorded"
              value={o.delayCount}
              hint={o.delayDays ? `+${o.delayDays} days in total` : undefined}
              tone={o.delayCount ? "text-orange-700" : undefined}
            />
            <div className="min-w-0">
              <dt className="text-[11px] font-semibold tracking-wide text-ink-400 uppercase">Sampling finish</dt>
              <dd className="mt-0.5 text-sm font-semibold text-ink-800">{o.plannedFinish ? formatDate(o.plannedFinish) : "—"}</dd>
              <dd className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-ink-500">
                {o.slipDays > 0 ? (
                  <>
                    plan {formatDate(o.baselineFinish)} <DelayChip days={o.slipDays} label="later than the original plan" />
                  </>
                ) : (
                  "on the original plan"
                )}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-semibold tracking-wide text-ink-400 uppercase">Next due</dt>
              <dd className="mt-0.5 truncate text-sm font-semibold text-ink-800">{o.nextDue ? o.nextDue.name : "—"}</dd>
              {o.nextDue && (
                <dd className="mt-0.5 text-[11px] text-ink-500">
                  {formatDate(o.nextDue.date)} · {relativeDays(diffDays(today, o.nextDue.date))}
                </dd>
              )}
            </div>
          </dl>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-500">
            <span className="flex items-center gap-1.5">
              <CalendarClock className="size-3.5" aria-hidden />
              Delivery {o.deliveryDate ? formatDate(o.deliveryDate) : "not set"}
              {daysToDelivery !== null && !o.cancelled && <span>({relativeDays(daysToDelivery)})</span>}
            </span>
            {o.merchandiser && (
              <span className="flex items-center gap-1.5">
                <UserRound className="size-3.5" aria-hidden /> {o.merchandiser.name}
              </span>
            )}
          </p>
        </div>
      </div>
    </Card>
  );
}

function Metric({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold tracking-wide text-ink-400 uppercase">{label}</dt>
      <dd className={cn("mt-0.5 font-mono text-lg font-bold text-ink-900 tabular-nums", tone)}>{formatNumber(value)}</dd>
      {hint && <dd className="text-[11px] text-ink-500">{hint}</dd>}
    </div>
  );
}

/* ------------------------------------------------------------- conversion */

function ConversionCard({ order: o, today, canConvert }: { order: OrderView; today: string; canConvert: boolean }) {
  return (
    <Card className="h-full">
      <CardHeader
        title="Bulk conversion"
        subtitle={CONVERSION_META[o.conversion.status].hint}
        icon="Repeat2"
        tone="emerald"
        action={
          <Link href={`/conversion?o=${o.id}`} className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand hover:underline">
            Open <ArrowUpRight className="size-3.5" />
          </Link>
        }
      />
      <div className="px-5 pt-3 pb-5">
        <ConversionDetails order={o} today={today} canConvert={canConvert} />
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------------- details */

/** Body of the "Order details" panel. */
function OrderDetails({ order: o }: { order: OrderView }) {
  const cat = SAMPLE_CATEGORIES[o.category];
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5">
        <KeyValue label="Buyer">{o.buyer.name}</KeyValue>
        <KeyValue label="IO number">{o.ioNumber || "—"}</KeyValue>
        <KeyValue label="Style">{o.style || "—"}</KeyValue>
        <KeyValue label="Colour">{o.color || "—"}</KeyValue>
        <KeyValue label="Season">{o.season || "—"}</KeyValue>
        <KeyValue label="Sample">
          {cat.label} · {formatNumber(o.quantity)} pcs
        </KeyValue>
        <KeyValue label="Fabric">{FABRIC_TYPES[o.fabricType].label}</KeyValue>
        <KeyValue label="Merchandiser">{o.merchandiser?.name ?? "Unassigned"}</KeyValue>
        <KeyValue label="Order date">{formatDate(o.orderDate)}</KeyValue>
        <KeyValue label="Delivery date">{o.deliveryDate ? formatDate(o.deliveryDate) : "Not set"}</KeyValue>
        <KeyValue label="Created">{formatDateTime(o.createdAt)}</KeyValue>
        <KeyValue label="Last activity">{formatDateTime(o.lastActivityAt)}</KeyValue>
      </dl>
      {o.description && <Quote label="Description">{o.description}</Quote>}
      <div>
        <p className="mb-2 text-[11px] font-semibold tracking-wide text-ink-400 uppercase">Tech pack</p>
        <FileList files={o.techPack} empty="No tech pack uploaded." />
      </div>
    </div>
  );
}
