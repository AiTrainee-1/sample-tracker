import type { Metadata } from "next";
import Link from "next/link";
import { createOrder } from "@/app/actions/orders";
import { OrderForm } from "@/components/forms/order-form";
import { Card, EmptyState, PageHeader, buttonStyles } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { listBuyers, listMerchandisers, getToday } from "@/lib/server/data";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "New style" };

export default async function NewOrderPage({ searchParams }: PageProps<"/orders/new">) {
  const user = await requirePermission("manageOrders");
  const sp = await searchParams;
  const [buyers, merchandisers] = await Promise.all([listBuyers(false), listMerchandisers()]);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Orders & styles" title="New style / enquiry" subtitle="Capture the buyer's enquiry. You will plan its first sample on the next screen." icon="FolderKanban" tone="violet" />
      <Card className="p-6">
        {buyers.length ? (
          <OrderForm
            action={createOrder}
            buyers={buyers}
            merchandisers={merchandisers}
            defaultBuyer={firstParam(sp.buyer)}
            today={getToday()}
            cancelHref="/orders"
            key={user.id}
          />
        ) : (
          <EmptyState
            title="Add a buyer first"
            description="Every style belongs to a buyer."
            action={
              <Link href="/buyers/new" className={buttonStyles()}>
                Add buyer
              </Link>
            }
          />
        )}
      </Card>
    </div>
  );
}
