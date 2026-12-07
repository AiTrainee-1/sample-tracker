import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Archive, ArchiveRestore, Pencil, Plus, Shirt, Trash2 } from "lucide-react";
import { deleteBuyer, toggleBuyerActive } from "@/app/actions/buyers";
import { buyerColor } from "@/components/orders/badges";
import { buyerStats } from "@/components/orders/buyer-stats";
import { OrdersTable } from "@/components/orders/orders-table";
import { ActionButton } from "@/components/ui/dialog";
import { Badge, ButtonLink, Card, CardHeader, EmptyState, KeyValue, PageHeader, StatTile } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { formatDate, formatPercent } from "@/lib/format";
import { can } from "@/lib/roles";
import { getBuyer, getToday } from "@/lib/server/data";
import { loadOrders } from "@/lib/server/orders";

export const metadata: Metadata = { title: "Buyer" };

export default async function BuyerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("viewOrders");
  const { id } = await params;
  const buyer = await getBuyer(id);
  if (!buyer) notFound();
  const orders = await loadOrders({ buyer: buyer.id });
  const today = getToday();
  const stats = buyerStats(orders);
  const canManage = can(user.role, "manageBuyers");

  return (
    <div>
      <PageHeader
        eyebrow="Buyers"
        title={
          <span className="flex items-center gap-3">
            <span className="size-3.5 shrink-0 rounded-[4px] ring-2 ring-white" style={{ background: buyerColor(buyer) }} aria-hidden />
            {buyer.name}
            <span className="font-mono text-base font-bold text-ink-400">{buyer.code}</span>
            {!buyer.active && <Badge tone="slate">Archived</Badge>}
          </span>
        }
        subtitle={[buyer.country, buyer.contactPerson].filter(Boolean).join(" · ") || undefined}
        actions={
          canManage && (
            <>
              {buyer.active && (
                <ButtonLink href={`/sample-orders/new?buyer=${buyer.id}`}>
                  <Plus /> New sample order
                </ButtonLink>
              )}
              <ButtonLink href={`/buyers/${buyer.id}/edit`} variant="secondary">
                <Pencil /> Edit
              </ButtonLink>
              <ActionButton
                action={toggleBuyerActive.bind(null, buyer.id)}
                variant="ghost"
                size="md"
                successMessage={buyer.active ? "Buyer archived" : "Buyer reactivated"}
                confirm={buyer.active ? `Archive ${buyer.name}? It will no longer be offered for new sample orders.` : undefined}
              >
                {buyer.active ? <Archive /> : <ArchiveRestore />} {buyer.active ? "Archive" : "Reactivate"}
              </ActionButton>
              {orders.length === 0 && (
                <ActionButton action={deleteBuyer.bind(null, buyer.id)} variant="danger" size="md" confirm={`Delete ${buyer.name} permanently?`}>
                  <Trash2 /> Delete
                </ActionButton>
              )}
            </>
          )
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="Sample orders" value={stats.total} icon="Shirt" tone="blue" />
        <StatTile
          label="Still pending"
          value={stats.pending}
          hint={stats.overdue ? `${stats.overdue} overdue stages` : "on plan"}
          icon="Clock"
          tone={stats.overdue ? "rose" : "amber"}
        />
        <StatTile label="Bulk done" value={stats.converted} hint="converted to bulk" icon="BadgeCheck" tone="emerald" />
        <StatTile label="Bulk cancelled" value={stats.rejected} hint="not converted" icon="XCircle" tone="rose" />
        <StatTile label="Conversion rate" value={stats.rate === null ? "—" : formatPercent(stats.rate)} hint="of decided orders" icon="TrendingUp" tone="violet" />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="overflow-hidden">
          <CardHeader title="Sample orders" subtitle={`${orders.length} raised for ${buyer.name}`} icon="Shirt" tone="blue" className="pb-4" />
          {orders.length ? (
            <OrdersTable orders={orders} today={today} showBuyer={false} />
          ) : (
            <EmptyState icon={<Shirt />} title="No sample orders yet" description={canManage ? "Raise the first sample order for this buyer." : undefined} />
          )}
        </Card>

        <Card className="h-fit p-5">
          <h2 className="mb-4 text-[15px] font-bold text-ink-900">Contact</h2>
          <dl className="grid gap-3.5">
            <KeyValue label="Contact person">{buyer.contactPerson || "—"}</KeyValue>
            <KeyValue label="Email">
              {buyer.email ? (
                <a href={`mailto:${buyer.email}`} className="text-brand hover:underline">
                  {buyer.email}
                </a>
              ) : (
                "—"
              )}
            </KeyValue>
            <KeyValue label="Phone">{buyer.phone || "—"}</KeyValue>
            <KeyValue label="Country">{buyer.country || "—"}</KeyValue>
            <KeyValue label="Currency">{buyer.currency}</KeyValue>
            <KeyValue label="Added">{formatDate(buyer.createdAt)}</KeyValue>
          </dl>
          {buyer.notes && (
            <div className="mt-4 border-t border-ink-100 pt-4">
              <p className="mb-1 text-[11px] font-semibold tracking-wide text-ink-400 uppercase">Notes</p>
              <p className="text-sm whitespace-pre-line text-ink-700">{buyer.notes}</p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
