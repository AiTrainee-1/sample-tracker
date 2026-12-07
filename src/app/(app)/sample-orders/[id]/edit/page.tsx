import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { updateOrder } from "@/app/actions/orders";
import { OrderForm } from "@/components/orders/order-form";
import type { EditorStage } from "@/components/orders/stage-editor";
import { PageHeader } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { listBuyers, listMerchandisers } from "@/lib/server/data";
import { loadOrder } from "@/lib/server/orders";
import type { StageView } from "@/lib/types";

export const metadata: Metadata = { title: "Edit sample order" };

function lockOf(s: StageView): string | null {
  if (s.status === "done") return "Done";
  if (s.status === "in_progress") return "In progress";
  if (s.delays.length) return "Has delays";
  if (s.remarks.length) return "Has remarks";
  if (s.files.length) return "Has files";
  return null;
}

export default async function EditSampleOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("editOrders");
  const { id } = await params;
  const order = await loadOrder(id);
  if (!order) notFound();

  const [buyers, merchandisers] = await Promise.all([listBuyers(true), user.role === "admin" ? listMerchandisers() : Promise.resolve(undefined)]);
  // Archived buyers stay selectable only for the order that already uses them.
  const buyerOptions = buyers.filter((b) => b.active || b.id === order.buyer.id).map((b) => ({ id: b.id, name: b.active ? b.name : `${b.name} (archived)`, code: b.code }));
  // Keep the current owner in the list even if they were switched off.
  const owners =
    merchandisers && order.merchandiser && !merchandisers.some((m) => m.id === order.merchandiser!.id)
      ? [...merchandisers, { id: order.merchandiser.id, name: `${order.merchandiser.name} (inactive)` }]
      : merchandisers;

  const stages: EditorStage[] = order.stages.map((s) => ({
    key: s.key,
    name: s.name,
    parent: s.parent,
    role: s.role,
    after: s.after,
    days: s.days,
    minDays: s.minDays,
    delayDays: s.delayDays,
    lock: lockOf(s),
  }));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={`${order.code} · ${order.buyer.name}`}
        title="Edit sample order"
        subtitle="Stages that already have updates are locked against removal; their recorded dates, delays and remarks are kept."
        icon="Shirt"
        tone="blue"
      />
      <OrderForm
        mode="edit"
        action={updateOrder.bind(null, order.id)}
        cancelHref={`/sample-orders/${order.id}`}
        buyers={buyerOptions}
        merchandisers={owners}
        defaults={{
          name: order.name,
          buyer: order.buyer.id,
          ioNumber: order.ioNumber,
          color: order.color,
          style: order.style,
          description: order.description,
          season: order.season,
          category: order.category,
          quantity: order.quantity,
          fabricType: order.fabricType,
          orderDate: order.orderDate,
          deliveryDate: order.deliveryDate ?? "",
          techPack: order.techPack,
          stages,
          merchandiserId: order.merchandiser?.id ?? null,
        }}
      />
    </div>
  );
}
