import type { Metadata } from "next";
import { Building2, Plus } from "lucide-react";
import { createOrder } from "@/app/actions/orders";
import { OrderForm } from "@/components/orders/order-form";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { SAMPLE_CATEGORIES } from "@/lib/domain";
import { defaultStageConfig } from "@/lib/stages";
import { getToday, listBuyers } from "@/lib/server/data";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "New sample order" };

export default async function NewSampleOrderPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("createOrders");
  const sp = await searchParams;
  const buyers = await listBuyers(false);
  const today = getToday();
  const preset = firstParam(sp.buyer);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Sample Order Creation"
        title="New sample order"
        subtitle="Enter the order details, attach the tech pack and set up the stages this sample needs."
        icon="FilePlus2"
        tone="blue"
      />
      {buyers.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Building2 />}
            title="Add a buyer first"
            description="Every sample order belongs to a buyer. Create the buyer, then come back to raise the sample order."
            action={
              <ButtonLink href="/buyers/new">
                <Plus /> Add buyer
              </ButtonLink>
            }
          />
        </Card>
      ) : (
        <OrderForm
          mode="create"
          action={createOrder}
          cancelHref="/sample-orders"
          buyers={buyers.map((b) => ({ id: b.id, name: b.name, code: b.code }))}
          defaults={{
            name: "",
            buyer: buyers.some((b) => b.id === preset) ? preset! : "",
            ioNumber: "",
            color: "",
            style: "",
            description: "",
            season: "",
            category: "proto",
            quantity: SAMPLE_CATEGORIES.proto.min,
            fabricType: "regular",
            orderDate: today,
            deliveryDate: "",
            techPack: [],
            stages: defaultStageConfig("regular").map((s) => ({ ...s, lock: null })),
            merchandiserId: null,
          }}
        />
      )}
    </div>
  );
}
