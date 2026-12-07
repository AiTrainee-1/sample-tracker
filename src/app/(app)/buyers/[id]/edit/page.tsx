import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { updateBuyer } from "@/app/actions/buyers";
import { BuyerForm } from "@/components/forms/buyer-form";
import { Card, PageHeader } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { getBuyer } from "@/lib/server/data";

export const metadata: Metadata = { title: "Edit buyer" };

export default async function EditBuyerPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("manageBuyers");
  const { id } = await params;
  const buyer = await getBuyer(id);
  if (!buyer) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow={`Buyers · ${buyer.code}`} title={`Edit ${buyer.name}`} icon="Building2" tone="sky" />
      <Card className="p-6">
        <BuyerForm action={updateBuyer.bind(null, buyer.id)} buyer={buyer} cancelHref={`/buyers/${buyer.id}`} />
      </Card>
    </div>
  );
}
