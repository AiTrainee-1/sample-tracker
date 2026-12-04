import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { createSample } from "@/app/actions/samples";
import { SampleForm } from "@/components/forms/sample-form";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { loadSampleFormData } from "@/lib/server/sample-form-data";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Plan sample" };

export default async function NewSamplePage({ searchParams }: PageProps<"/samples/new">) {
  await requirePermission("manageSamples");
  const sp = await searchParams;
  const orderId = firstParam(sp.order);
  const data = await loadSampleFormData();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Samples"
        title="Plan a sample"
        subtitle="Pick the style and sample type; the stage plan is laid out on working days automatically."
        icon="Shirt"
        tone="blue"
      />
      <Card className="p-6">
        {data.orderOptions.length ? (
          <SampleForm
            action={createSample}
            mode="create"
            orders={data.orderOptions}
            orderId={orderId && data.orderOptions.some((o) => o.id === orderId) ? orderId : undefined}
            templates={data.templateOptions}
            merchandisers={data.merchandisers}
            today={data.today}
            weeklyOff={data.settings.weeklyOff}
            feedbackDays={data.settings.feedbackDays}
            costPerMinute={data.settings.costPerMinute}
            cancelHref={orderId ? `/orders/${orderId}` : "/samples"}
          />
        ) : (
          <EmptyState
            title="Create a style first"
            description="Samples are planned against a buyer's style / enquiry."
            action={
              <ButtonLink href="/orders/new">
                <Plus /> New style
              </ButtonLink>
            }
          />
        )}
      </Card>
    </div>
  );
}
