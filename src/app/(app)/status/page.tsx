import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, CalendarClock, MapPin, PackageCheck, UserRound } from "lucide-react";
import { BuyerTag, CategoryBadge, DelayChip, OrderProgress, OrderStateBadge, StageHealthBadge } from "@/components/orders/badges";
import { StageBoard, StageLegend } from "@/components/orders/stage-board";
import { FilterBar, FilterSelect, FilterTabs, SearchInput } from "@/components/ui/filters";
import { ButtonLink, Card, EmptyState, PageHeader, RingGauge } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { FABRIC_TYPES, type StageHealth } from "@/lib/domain";
import { cn, diffDays, formatDate, formatDateShort } from "@/lib/format";
import { getToday } from "@/lib/server/data";
import { loadOrder, loadOrders, OPEN_ORDER_FILTER } from "@/lib/server/orders";
import type { OrderView } from "@/lib/types";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Sample Order Status" };

type Search = Record<string, string | string[] | undefined>;

const RANK: Record<StageHealth, number> = { overdue: 6, due_today: 5, due_soon: 4, in_progress: 3, not_started: 2, upcoming: 1, done_delayed: 0, done_on_time: 0 };
const urgency = (a: OrderView, b: OrderView) =>
  (b.health ? RANK[b.health] : -1) - (a.health ? RANK[a.health] : -1) ||
  b.overdueCount - a.overdueCount ||
  (a.nextDue?.date ?? "9999").localeCompare(b.nextDue?.date ?? "9999") ||
  a.code.localeCompare(b.code);

const needsAttention = (o: OrderView) => o.overdueCount > 0 || o.health === "due_today";

export default async function StatusPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission("updateStages");
  const sp = await searchParams;
  const today = getToday();

  const scope = firstParam(sp.scope) === "all" ? "all" : "mine";
  const tab = firstParam(sp.tab) === "attention" ? "attention" : "all";
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();
  const buyerId = firstParam(sp.buyer) ?? "";
  const selectedId = firstParam(sp.o);

  const orders = await loadOrders(OPEN_ORDER_FILTER);
  const mine = orders.filter((o) => o.merchandiser?.id === user.id);
  const scoped = scope === "mine" ? mine : orders;
  const matches = (o: OrderView) =>
    (!buyerId || o.buyer.id === buyerId) &&
    (!q || [o.code, o.name, o.ioNumber, o.style, o.color, o.season, o.buyer.name, o.buyer.code, o.location].some((v) => v.toLowerCase().includes(q)));
  const filtered = scoped.filter(matches);
  const shown = (tab === "attention" ? filtered.filter(needsAttention) : filtered).sort(urgency);

  let selected: OrderView | null = null;
  if (selectedId) selected = orders.find((o) => o.id === selectedId) ?? (await loadOrder(selectedId));
  selected ??= shown[0] ?? null;

  const buyers = [...new Map(orders.map((o) => [o.buyer.id, o.buyer])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const keep = { scope: firstParam(sp.scope), tab: firstParam(sp.tab), q: firstParam(sp.q), buyer: firstParam(sp.buyer) };
  const hrefFor = (id: string) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(keep)) if (v) p.set(k, v);
    p.set("o", id);
    return `/status?${p.toString()}`;
  };

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        eyebrow="Merchandiser Portal"
        title="Sample Order Status"
        subtitle="Update every stage: Done and forward to the next stage, record a Delay once a stage is overdue, and add Remarks."
        icon="ListChecks"
        tone="teal"
        actions={
          <ButtonLink href="/sample-orders/new" size="sm">
            New sample order
          </ButtonLink>
        }
      />

      <FilterBar>
        <FilterTabs
          param="scope"
          options={[
            { value: "mine", label: "My orders", count: mine.length },
            { value: "all", label: "All merchandisers", count: orders.length },
          ]}
        />
        <FilterTabs
          param="tab"
          options={[
            { value: "all", label: "All open", count: filtered.length },
            { value: "attention", label: "Needs attention", count: filtered.filter(needsAttention).length },
          ]}
        />
        <SearchInput placeholder="Search order, IO no., style, buyer…" className="w-full sm:w-64" />
        <FilterSelect param="buyer" label="Buyer" placeholder="All buyers" options={buyers.map((b) => ({ value: b.id, label: b.name }))} />
      </FilterBar>

      {!orders.length ? (
        <Card>
          <EmptyState
            title="No open sample orders"
            description="Create a sample order and its stages appear here for daily updates."
            action={<ButtonLink href="/sample-orders/new">New sample order</ButtonLink>}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
          {/* Order list */}
          <aside className="glass-card scroll-thin max-h-[42dvh] overflow-y-auto p-2 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-7rem)]" aria-label="Open sample orders">
            {shown.length ? (
              <ul className="space-y-1.5">
                {shown.map((o) => (
                  <li key={o.id}>
                    <OrderCard order={o} href={hrefFor(o.id)} active={o.id === selected?.id} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                className="py-10"
                title={scope === "mine" && !mine.length ? "You have no open orders" : "Nothing matches"}
                description={scope === "mine" && !mine.length ? "Switch to All merchandisers to see the team's orders." : "Clear the filters to see more orders."}
              />
            )}
          </aside>

          {/* Selected order */}
          <section className="min-w-0">
            {selected ? (
              <SelectedOrder order={selected} today={today} />
            ) : (
              <Card>
                <EmptyState title="Pick a sample order" description="Choose an order on the left to update its stages." />
              </Card>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function OrderCard({ order: o, href, active }: { order: OrderView; href: string; active: boolean }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={cn(
        "block rounded-xl border px-3 py-2.5 transition-all",
        active ? "border-brand/40 bg-brand/[0.06] shadow-sm ring-2 ring-brand/15" : "border-transparent hover:border-ink-200 hover:bg-white/80",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-bold text-ink-500">{o.code}</span>
        {o.overdueCount > 0 ? (
          <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10.5px] font-bold text-rose-700 ring-1 ring-rose-600/15">{o.overdueCount} overdue</span>
        ) : o.health ? (
          <StageHealthBadge health={o.health} />
        ) : null}
      </div>
      <p className="mt-0.5 truncate text-[13.5px] font-semibold text-ink-900">{o.name}</p>
      <div className="mt-0.5 flex min-w-0 items-center gap-2 text-[12px]">
        <BuyerTag buyer={o.buyer} showCode={false} className="min-w-0 text-[12px]" />
      </div>
      <p className="mt-1 flex min-w-0 items-center gap-1 text-[11.5px] text-ink-600">
        <MapPin className="size-3 shrink-0 text-brand" aria-hidden />
        <span className="truncate">{o.location}</span>
      </p>
      <div className="mt-2 flex items-end gap-3">
        <OrderProgress progress={o.progress} health={o.health} done={o.doneCount} total={o.totalCount} className="flex-1" />
        {o.nextDue && (
          <span className="shrink-0 text-right text-[10.5px] leading-tight text-ink-500">
            next due
            <br />
            <b className="font-mono text-ink-700">{formatDateShort(o.nextDue.date)}</b>
          </span>
        )}
      </div>
    </Link>
  );
}

function SelectedOrder({ order: o, today }: { order: OrderView; today: string }) {
  const deliveryRisk = o.deliveryDate && o.plannedFinish && o.plannedFinish > o.deliveryDate;
  const daysToDelivery = o.deliveryDate ? diffDays(today, o.deliveryDate) : null;
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <RingGauge value={o.progress} tone={o.overdueCount ? "rose" : o.progress >= 1 ? "emerald" : "blue"} size={76} stroke={8}>
            <span className="font-mono text-base font-bold text-ink-900">{Math.round(o.progress * 100)}%</span>
          </RingGauge>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-ink-500">{o.code}</span>
              <OrderStateBadge state={o.state} />
              <CategoryBadge category={o.category} quantity={o.quantity} />
              <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold text-ink-600">{FABRIC_TYPES[o.fabricType].label}</span>
            </div>
            <h2 className="mt-1 truncate text-xl font-extrabold tracking-tight text-ink-900">{o.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-600">
              <BuyerTag buyer={o.buyer} />
              {o.ioNumber && <span>IO {o.ioNumber}</span>}
              {o.style && <span>Style {o.style}</span>}
              {o.color && <span>{o.color}</span>}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px]">
              <span className="flex items-center gap-1.5 text-ink-700">
                <MapPin className="size-3.5 text-brand" aria-hidden /> <b className="font-semibold">{o.location}</b>
              </span>
              <span className="flex items-center gap-1.5 text-ink-600">
                <PackageCheck className="size-3.5 text-ink-400" aria-hidden />
                Sampling finish {o.plannedFinish ? formatDate(o.plannedFinish) : "—"}
                {o.slipDays > 0 && <DelayChip days={o.slipDays} label="later than the original plan" />}
              </span>
              <span className={cn("flex items-center gap-1.5", deliveryRisk ? "font-semibold text-rose-700" : "text-ink-600")}>
                <CalendarClock className="size-3.5" aria-hidden />
                Delivery {o.deliveryDate ? formatDate(o.deliveryDate) : "not set"}
                {daysToDelivery !== null && daysToDelivery >= 0 && !deliveryRisk && <span className="text-ink-400">({daysToDelivery}d)</span>}
                {deliveryRisk && <span>· at risk</span>}
              </span>
              {o.merchandiser && (
                <span className="flex items-center gap-1.5 text-ink-600">
                  <UserRound className="size-3.5 text-ink-400" aria-hidden /> {o.merchandiser.name}
                </span>
              )}
            </div>
          </div>
          <Link href={`/sample-orders/${o.id}`} className="inline-flex shrink-0 items-center gap-1 self-start text-sm font-semibold text-brand hover:underline">
            Full page <ArrowUpRight className="size-4" />
          </Link>
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-ink-900">Stages</h3>
          <StageLegend />
        </div>
        <StageBoard order={o} today={today} mode="edit" />
      </Card>
    </div>
  );
}
