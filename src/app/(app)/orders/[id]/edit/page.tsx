import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { updateOrder } from "@/app/actions/orders";
import { OrderForm } from "@/components/forms/order-form";
import { Card, PageHeader } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { getToday, listBuyers, listMerchandisers, loadOrder } from "@/lib/server/data";

export const metadata: Metadata = { title: "Edit style" };

export default async function EditOrderPage({ params }: PageProps<"/orders/[id]/edit">) {
  await requirePermission("manageOrders");
  const { id } = await params;
  const [data, buyers, merchandisers] = await Promise.all([loadOrder(id), listBuyers(), listMerchandisers()]);
  if (!data) notFound();
  const { order } = data;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow={order.code} title={`Edit ${order.styleNo}`} icon="FolderKanban" tone="violet" />
      <Card className="p-6">
        <OrderForm action={updateOrder.bind(null, order.id)} order={order} buyers={buyers} merchandisers={merchandisers} today={getToday()} cancelHref={`/orders/${order.id}`} />
      </Card>
    </div>
  );
}
