import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { updateSample } from "@/app/actions/samples";
import { SampleForm } from "@/components/forms/sample-form";
import { Card, PageHeader } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { loadSample } from "@/lib/server/data";
import { loadSampleFormData } from "@/lib/server/sample-form-data";

export const metadata: Metadata = { title: "Edit sample" };

export default async function EditSamplePage({ params }: PageProps<"/samples/[id]/edit">) {
  await requirePermission("manageSamples");
  const { id } = await params;
  const [sample, data] = await Promise.all([loadSample(id), loadSampleFormData()]);
  if (!sample) notFound();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow={`${sample.styleNo} · ${sample.buyer.name}`} title={`Edit ${sample.code}`} subtitle="Stage dates are changed from the sample page (start / complete / re-plan)." icon="Shirt" tone="blue" />
      <Card className="p-6">
        <SampleForm
          action={updateSample.bind(null, sample.id)}
          mode="edit"
          sample={sample}
          orders={data.orderOptions}
          orderId={sample.orderId}
          templates={data.templateOptions}
          merchandisers={data.merchandisers}
          today={data.today}
          weeklyOff={data.settings.weeklyOff}
          feedbackDays={data.settings.feedbackDays}
          costPerMinute={data.settings.costPerMinute}
          cancelHref={`/samples/${sample.id}`}
        />
      </Card>
    </div>
  );
}
