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
      <PageHeader eyebrow="Buyers" title="Add a buyer" subtitle="The brand or importer you develop samples for." icon="Building2" tone="indigo" />
      <Card className="p-6">
        <BuyerForm action={createBuyer} cancelHref="/buyers" />
      </Card>
    </div>
  );
}
