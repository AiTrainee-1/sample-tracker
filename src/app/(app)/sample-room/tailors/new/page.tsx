import type { Metadata } from "next";
import { createTailor } from "@/app/actions/tailors";
import { TailorForm } from "@/components/sample-room/tailor-form";
import { ButtonLink, Card, PageHeader } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { getToday } from "@/lib/server/data";

export const metadata: Metadata = { title: "Add tailor" };

export default async function NewTailorPage() {
  await requirePermission("manageProduction");
  const today = getToday();
  return (
    <>
      <PageHeader
        eyebrow="Sample Room · Tailors"
        title="Add a tailor"
        subtitle="The tailor joins the daily production sheet straight away. A code (TLR-…) is assigned automatically."
        icon="Users"
        tone="pink"
        actions={
          <ButtonLink href="/sample-room/tailors" variant="secondary" size="sm">
            All tailors
          </ButtonLink>
        }
      />
      <Card className="mx-auto max-w-2xl p-6 sm:p-7">
        <TailorForm action={createTailor} today={today} />
      </Card>
    </>
  );
}
