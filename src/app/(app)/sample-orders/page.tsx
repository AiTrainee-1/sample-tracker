import type { Metadata } from "next";
import { Plus, Shirt } from "lucide-react";
import { OrdersTable } from "@/components/orders/orders-table";
import { FilterBar, FilterSelect, FilterTabs, Pager, SearchInput } from "@/components/ui/filters";
import { ButtonLink, Card, EmptyState, PageHeader, StatTile } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { ORDER_STATE_META, ORDER_STATES, type OrderState } from "@/lib/domain";
import { can, ROLE_INFO } from "@/lib/roles";
import { getToday } from "@/lib/server/data";
import { loadOrders } from "@/lib/server/orders";
import type { OrderView } from "@/lib/types";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Sample Orders" };

const PER_PAGE = 40;

function matches(o: OrderView, q: string) {
  return [o.code, o.name, o.ioNumber, o.style, o.color, o.season, o.buyer.name, o.buyer.code, o.merchandiser?.name ?? ""].some((v) => v.toLowerCase().includes(q));
}

export default async function SampleOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("viewOrders");
  const sp = await searchParams;
  const isMerch = user.role === "merchandiser";
  const scope = isMerch && firstParam(sp.scope) !== "all" ? "mine" : "all";
  const stateParam = firstParam(sp.state);
  const state = (ORDER_STATES as readonly string[]).includes(stateParam ?? "") ? (stateParam as OrderState) : null;
  const buyerId = firstParam(sp.buyer) ?? "";
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();
  const page = Math.max(1, Number(firstParam(sp.page)) || 1);

  const scoped = await loadOrders(scope === "mine" ? { merchandiser: user.id } : {});
  const today = getToday();

  const buyers = [...new Map(scoped.map((o) => [o.buyer.id, o.buyer])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const base = scoped.filter((o) => (!buyerId || o.buyer.id === buyerId) && (!q || matches(o, q)));
  const counts = Object.fromEntries(ORDER_STATES.map((s) => [s, base.filter((o) => o.state === s).length])) as Record<OrderState, number>;
  const shown = state ? base.filter((o) => o.state === state) : base;
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const rows = shown.slice((Math.min(page, pages) - 1) * PER_PAGE, Math.min(page, pages) * PER_PAGE);

  const open = scoped.filter((o) => o.state === "development" || o.state === "pending");
  const overdueStages = open.reduce((n, o) => n + o.overdueCount, 0);
  const lateOrders = open.filter((o) => o.overdueCount > 0).length;
  const waiting = scoped.filter((o) => o.state === "pending").length;
  const converted = scoped.filter((o) => o.state === "converted").length;
  const canCreate = can(user.role, "createOrders");

  return (
    <div>
      <PageHeader
        eyebrow={ROLE_INFO[user.role].portal}
        title="Sample Orders"
        subtitle={isMerch ? "Every sample order with its current stage. Open one to see the full plan." : "Every sample order across all merchandisers."}
        icon="Shirt"
        tone="blue"
        actions={
          canCreate && (
            <ButtonLink href="/sample-orders/new">
              <Plus /> New sample order
            </ButtonLink>
          )
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Open sample orders" value={open.length} hint={scope === "mine" ? "yours" : "all merchandisers"} icon="Shirt" tone="blue" />
        <StatTile
          label="Overdue stages"
          value={overdueStages}
          hint={lateOrders ? `in ${lateOrders} order${lateOrders === 1 ? "" : "s"}` : "none, all on plan"}
          icon="AlarmClock"
          tone={overdueStages ? "rose" : "emerald"}
          href={can(user.role, "updateStages") ? "/status" : undefined}
        />
        <StatTile label="Bulk pending" value={waiting} hint="at Order Confirmation" icon="Hourglass" tone="amber" href="/conversion" />
        <StatTile label="Bulk done" value={converted} hint="converted to bulk" icon="BadgeCheck" tone="emerald" href="/conversion?tab=done" />
      </div>

      <FilterBar>
        {isMerch && (
          <FilterTabs
            param="scope"
            options={[
              { value: "mine", label: "My orders" },
              { value: "all", label: "All merchandisers" },
            ]}
          />
        )}
        <SearchInput placeholder="Search code, name, IO no., style, color…" className="w-full sm:w-72" />
        {buyers.length > 1 && <FilterSelect param="buyer" label="Buyer" placeholder="All buyers" options={buyers.map((b) => ({ value: b.id, label: b.name }))} />}
      </FilterBar>

      <FilterTabs
        param="state"
        className="mb-4"
        options={[{ value: "all", label: "All", count: base.length }, ...ORDER_STATES.map((s) => ({ value: s, label: ORDER_STATE_META[s].label, count: counts[s] }))]}
      />

      <Card className="overflow-hidden">
        {rows.length ? (
          <OrdersTable orders={rows} today={today} showMerchandiser={!isMerch || scope === "all"} />
        ) : (
          <EmptyState
            icon={<Shirt />}
            title={scoped.length ? "No sample orders match" : isMerch && scope === "mine" ? "You have no sample orders yet" : "No sample orders yet"}
            description={
              scoped.length
                ? "Try another filter or search."
                : canCreate
                  ? "Create the first one: details, tech pack and the stages it needs."
                  : "Sample orders appear here as merchandisers create them."
            }
            action={
              canCreate &&
              !scoped.length && (
                <ButtonLink href="/sample-orders/new">
                  <Plus /> New sample order
                </ButtonLink>
              )
            }
          />
        )}
      </Card>
      <div className="mt-3">
        <Pager page={Math.min(page, pages)} pages={pages} total={shown.length} label="sample orders" />
      </div>
    </div>
  );
}
