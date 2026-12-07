import type { Metadata } from "next";
import { createBuyer } from "@/app/actions/buyers";
import { BuyerForm } from "@/components/forms/buyer-form";
import { Card, PageHeader } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";

export const metadata: Metadata = { title: "Add buyer" };

export default async function NewBuyerPage() {
  await requirePermission("manageBuyers");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Buyers" title="Add buyer" subtitle="The buyer's contact details. Sample orders are raised against a buyer." icon="Building2" tone="sky" />
      <Card className="p-6">
        <BuyerForm action={createBuyer} cancelHref="/buyers" />
      </Card>
    </div>
  );
}
