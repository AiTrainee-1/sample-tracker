import type { Metadata } from "next";
import Link from "next/link";
import { Building2, ChevronRight, MapPin, Pencil, Plus } from "lucide-react";
import { OrderProgress, OrderStateBadge, StageHealthBadge, buyerColor } from "@/components/orders/badges";
import { buyerStats, type BuyerStats } from "@/components/orders/buyer-stats";
import { FilterBar, FilterTabs, SearchInput } from "@/components/ui/filters";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatTile } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { cn, formatPercent } from "@/lib/format";
import { can, ROLE_INFO } from "@/lib/roles";
import { listBuyers } from "@/lib/server/data";
import { loadOrders } from "@/lib/server/orders";
import type { BuyerView, OrderView } from "@/lib/types";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Buyers" };

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="min-w-[64px] text-center">
      <p className={cn("font-mono text-lg leading-none font-bold tabular-nums", tone)}>{value}</p>
      <p className="mt-1 text-[10.5px] font-semibold tracking-wide text-ink-400 uppercase">{label}</p>
    </div>
  );
}

function BuyerRow({ buyer, orders, stats, canManage }: { buyer: BuyerView; orders: OrderView[]; stats: BuyerStats; canManage: boolean }) {
  return (
    <details className="group glass-card overflow-hidden">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-5 gap-y-3 p-4 transition-colors hover:bg-brand/[0.03] [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 text-ink-400 transition-transform group-open:rotate-90" aria-hidden />
        <span
          className="grid size-10 shrink-0 place-items-center rounded-xl font-mono text-[11px] font-bold text-white shadow-md"
          style={{ background: buyerColor(buyer) }}
          aria-hidden
        >
          {buyer.code}
        </span>
        <div className="min-w-0 flex-1 basis-48">
          <p className="flex flex-wrap items-center gap-2 font-bold text-ink-900">
            {buyer.name}
            {!buyer.active && <Badge tone="slate">Archived</Badge>}
            {stats.overdue > 0 && (
              <Badge tone="rose" dot>
                {stats.overdue} overdue stage{stats.overdue === 1 ? "" : "s"}
              </Badge>
            )}
          </p>
          <p className="truncate text-xs text-ink-500">{[buyer.country, buyer.contactPerson, buyer.email].filter(Boolean).join(" · ") || "No contact details"}</p>
        </div>
        <div className="flex items-center gap-2 sm:gap-4">
          <Stat label="Orders" value={stats.total} tone="text-ink-900" />
          <Stat label="Pending" value={stats.pending} tone="text-blue-700" />
          <Stat label="Bulk done" value={stats.converted} tone="text-emerald-700" />
          <Stat label="Bulk cancelled" value={stats.rejected} tone="text-rose-700" />
        </div>
      </summary>
      <div className="border-t border-ink-100 bg-white/60 px-4 py-3">
        {orders.length ? (
          <ul className="divide-y divide-ink-100">
            {orders.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/sample-orders/${o.id}`}
                  className="grid gap-2 py-2.5 hover:bg-brand/[0.03] sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_9rem_8rem] sm:items-center sm:gap-4 sm:px-2"
                >
                  <span className="min-w-0">
                    <span className="font-mono text-[11px] font-bold text-brand">{o.code}</span>
                    <span className="block truncate text-sm font-semibold text-ink-900">{o.name}</span>
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-ink-600">
                    <MapPin className="size-3.5 shrink-0 text-ink-400" aria-hidden />
                    <span className="truncate">{o.location}</span>
                  </span>
                  <OrderProgress progress={o.progress} health={o.health} done={o.doneCount} total={o.totalCount} />
                  <span>{o.health && o.state === "development" ? <StageHealthBadge health={o.health} /> : <OrderStateBadge state={o.state} />}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-3 text-sm text-ink-400">No sample orders for this buyer yet.</p>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-ink-100 pt-3">
          {stats.rate !== null && <span className="mr-auto text-xs text-ink-500">Conversion rate {formatPercent(stats.rate)} of decided orders</span>}
          {canManage && (
            <ButtonLink href={`/buyers/${buyer.id}/edit`} variant="ghost" size="sm">
              <Pencil /> Edit
            </ButtonLink>
          )}
          {canManage && buyer.active && (
            <ButtonLink href={`/sample-orders/new?buyer=${buyer.id}`} variant="soft" size="sm">
              <Plus /> Sample order
            </ButtonLink>
          )}
          <ButtonLink href={`/buyers/${buyer.id}`} variant="secondary" size="sm">
            Open buyer <ChevronRight />
          </ButtonLink>
        </div>
      </div>
    </details>
  );
}

export default async function BuyersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("viewOrders");
  const sp = await searchParams;
  const status = firstParam(sp.status) ?? "active";
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();
  const [buyers, orders] = await Promise.all([listBuyers(true), loadOrders({})]);
  const canManage = can(user.role, "manageBuyers");

  const byBuyer = new Map<string, OrderView[]>();
  for (const o of orders) byBuyer.set(o.buyer.id, [...(byBuyer.get(o.buyer.id) ?? []), o]);

  const matching = buyers.filter((b) => !q || [b.name, b.code, b.country, b.contactPerson, b.email].some((v) => v.toLowerCase().includes(q)));
  const shown = matching.filter((b) => (status === "all" ? true : status === "archived" ? !b.active : b.active));
  const total = buyerStats(orders);

  return (
    <div>
      <PageHeader
        eyebrow={ROLE_INFO[user.role].portal}
        title="Buyers"
        subtitle="Every buyer with the sample orders raised for them and how many turned into bulk orders."
        icon="Building2"
        tone="sky"
        actions={
          canManage && (
            <ButtonLink href="/buyers/new">
              <Plus /> Add buyer
            </ButtonLink>
          )
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Active buyers" value={buyers.filter((b) => b.active).length} hint={`${buyers.length} in total`} icon="Building2" tone="sky" />
        <StatTile label="Sample orders" value={total.total} icon="Shirt" tone="blue" href="/sample-orders" />
        <StatTile label="Still pending" value={total.pending} hint="in development or with buyer" icon="Clock" tone="amber" />
        <StatTile
          label="Converted to bulk"
          value={total.converted}
          hint={total.rate !== null ? `${formatPercent(total.rate)} of decided` : "none decided yet"}
          icon="BadgeCheck"
          tone="emerald"
          href="/conversion"
        />
      </div>

      <FilterBar>
        <FilterTabs
          param="status"
          options={[
            { value: "active", label: "Active", count: matching.filter((b) => b.active).length },
            { value: "archived", label: "Archived", count: matching.filter((b) => !b.active).length },
            { value: "all", label: "All", count: matching.length },
          ]}
        />
        <SearchInput placeholder="Search buyer, code, country…" className="w-full sm:w-72" />
      </FilterBar>

      {shown.length ? (
        <div className="space-y-3">
          {shown.map((b) => {
            const list = byBuyer.get(b.id) ?? [];
            return <BuyerRow key={b.id} buyer={b} orders={list} stats={buyerStats(list)} canManage={canManage} />;
          })}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<Building2 />}
            title={buyers.length ? "No buyers match" : "No buyers yet"}
            description={
              buyers.length
                ? "Try another search or filter."
                : canManage
                  ? "Add your first buyer to start raising sample orders."
                  : "Buyers appear here once merchandisers add them."
            }
            action={
              canManage &&
              !buyers.length && (
                <ButtonLink href="/buyers/new">
                  <Plus /> Add buyer
                </ButtonLink>
              )
            }
          />
        </Card>
      )}
      {shown.length > 0 && <p className="mt-3 text-xs text-ink-400">Click a buyer to see its sample orders.</p>}
    </div>
  );
}
