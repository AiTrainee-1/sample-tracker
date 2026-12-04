import type { Metadata } from "next";
import { FolderKanban, Plus } from "lucide-react";
import { OrdersTable } from "@/components/orders/orders-table";
import { FilterBar, FilterSelect, FilterTabs, Pager, SearchInput } from "@/components/ui/filters";
import { Reveal } from "@/components/ui/motion";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { requireUser } from "@/lib/dal";
import { PAGE_SIZE } from "@/lib/domain";
import { can } from "@/lib/roles";
import { listBuyers, loadOrders } from "@/lib/server/data";
import type { OrderView } from "@/lib/types";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Orders & styles" };

const TABS: Array<{ value: string; label: string; test: (o: OrderView) => boolean }> = [
  { value: "active", label: "In development", test: (o) => !o.cancelled && o.conversion.status === "open" },
  { value: "awaiting", label: "Awaiting bulk PO", test: (o) => !o.cancelled && o.conversion.bucket === "in_window" },
  { value: "overdue", label: "45d+ not converted", test: (o) => !o.cancelled && o.conversion.bucket === "overdue" },
  { value: "converted", label: "Converted", test: (o) => o.conversion.status === "converted" },
  { value: "lost", label: "Lost / dropped", test: (o) => o.cancelled || o.conversion.status === "lost" },
  { value: "all", label: "All", test: () => true },
];

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab = TABS.find((t) => t.value === firstParam(sp.tab)) ?? TABS[0]!;
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();
  const buyer = firstParam(sp.buyer) ?? "";
  const mine = firstParam(sp.mine) === "1";
  const page = Math.max(1, Number(firstParam(sp.page)) || 1);

  const [orders, buyers] = await Promise.all([loadOrders(), listBuyers()]);
  const scoped = orders.filter((o) => (!buyer || o.buyer.id === buyer) && (!mine || o.merchandiserId === user.id));
  const filtered = scoped
    .filter(tab.test)
    .filter((o) => !q || `${o.code} ${o.styleNo} ${o.styleName} ${o.buyer.name} ${o.fabric} ${o.season}`.toLowerCase().includes(q));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <PageHeader
        eyebrow="Sampling"
        title="Orders & styles"
        subtitle="Buyer enquiries developed through samples towards a bulk order."
        icon="FolderKanban"
        tone="violet"
        actions={
          can(user.role, "manageOrders") && (
            <ButtonLink href="/orders/new">
              <Plus /> New style
            </ButtonLink>
          )
        }
      />
      <FilterBar>
        <FilterTabs param="tab" options={TABS.map((t) => ({ value: t.value, label: t.label, count: scoped.filter(t.test).length }))} />
      </FilterBar>
      <FilterBar>
        <FilterSelect param="buyer" label="Buyer" placeholder="All buyers" options={buyers.map((b) => ({ value: b.id, label: b.name }))} />
        {user.role === "merchandiser" && (
          <FilterSelect
            param="mine"
            label="Owner"
            placeholder="Everyone's styles"
            options={[{ value: "1", label: "My styles only" }]}
          />
        )}
        <SearchInput placeholder="Style, code, fabric…" className="w-full sm:ml-auto sm:w-72" />
      </FilterBar>
      <Reveal>
        <Card className="overflow-hidden">
          {rows.length ? (
            <>
              <OrdersTable orders={rows} />
              <div className="px-4 py-3">
                <Pager page={page} pages={pages} total={filtered.length} label="styles" />
              </div>
            </>
          ) : (
            <EmptyState
              icon={<FolderKanban />}
              title={orders.length ? "No styles in this view" : "No styles yet"}
              description={orders.length ? "Try another tab, buyer or search." : "Create a style for a buyer, then plan its proto sample."}
              action={
                !orders.length && can(user.role, "manageOrders") ? (
                  <ButtonLink href="/orders/new">
                    <Plus /> Create first style
                  </ButtonLink>
                ) : undefined
              }
            />
          )}
        </Card>
      </Reveal>
    </>
  );
}
