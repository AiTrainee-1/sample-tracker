import type { Metadata } from "next";
import { Building2, Shirt } from "lucide-react";
import { BarChartX, ChartFrame, DataTable } from "@/components/charts/charts";
import { BuyerCard } from "@/components/md/buyer-card";
import { groupCounts, STATUS_GROUPS } from "@/components/md/colors";
import { CountUp, Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { Card, EmptyState, PageHeader, SectionTitle, StatTile } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { getBuyerPortfolio } from "@/lib/server/analytics";

export const metadata: Metadata = { title: "Buyer Portfolio" };

export default async function MdBuyersPage() {
  await requirePermission("viewExecutive");
  const d = await getBuyerPortfolio();
  const t = d.totals;

  // Buyer order is fixed by name (rows come sorted by name), never by rank.
  const compare = d.rows
    .filter((r) => r.samples > 0)
    .map((r) => {
      const g = groupCounts(r.statusCounts);
      return { label: r.buyer.name, ...g, total: r.samples };
    });

  return (
    <div>
      <PageHeader
        eyebrow="MD Portal"
        title="Buyer Portfolio"
        subtitle="Every buyer's development load, approval record, dispatch discipline, conversion and spend"
        icon="Globe2"
        tone="sky"
      />

      <Stagger className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StaggerItem>
          <StatTile label="Active buyers" icon="Globe2" tone="sky" value={<CountUp value={t.activeBuyers} />} hint={`${d.rows.length} on file`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Styles" icon="FolderKanban" tone="indigo" value={<CountUp value={t.orders} />} hint="Orders not cancelled" />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Approval rate"
            icon="BadgeCheck"
            tone="emerald"
            value={t.approvalRate === null ? "—" : <CountUp value={t.approvalRate} format="percent" />}
            hint={t.fedBack ? `Of ${t.fedBack} samples with feedback` : "No buyer feedback yet"}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Sample spend" icon="IndianRupee" tone="amber" value={<CountUp value={t.spend} format="compact" />} hint="Material + stitching labour, all time" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Bulk PO value won" icon="TrendingUp" tone="emerald" value={<CountUp value={t.poValue} format="compact" />} hint="Converted styles" />
        </StaggerItem>
      </Stagger>

      <Reveal className="mt-6">
        <ChartFrame
          title="Samples per buyer"
          subtitle="Every sample by status group · buyers in alphabetical order"
          legend={STATUS_GROUPS.map((g) => ({ label: g.label, color: g.color }))}
          table={
            <DataTable
              columns={[
                { key: "label", label: "Buyer" },
                ...STATUS_GROUPS.map((g) => ({ key: g.key, label: g.label, format: "number" as const })),
                { key: "total", label: "Total", format: "number" as const },
              ]}
              rows={compare}
            />
          }
        >
          {compare.length ? (
            <BarChartX
              data={compare}
              xKey="label"
              horizontal
              stacked
              height={Math.max(200, compare.length * 40 + 40)}
              series={STATUS_GROUPS.map((g) => ({ key: g.key, label: g.label, color: g.color }))}
            />
          ) : (
            <EmptyState icon={<Shirt />} title="No samples yet" description="Samples planned for each buyer will be compared here." className="py-10" />
          )}
        </ChartFrame>
      </Reveal>

      <div className="mt-8">
        <SectionTitle>Buyers</SectionTitle>
        {d.rows.length ? (
          <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {d.rows.map((r) => (
              <StaggerItem key={r.buyer.id} className="h-full">
                <BuyerCard row={r} />
              </StaggerItem>
            ))}
          </Stagger>
        ) : (
          <Card>
            <EmptyState icon={<Building2 />} title="No buyers yet" description="Buyers added by merchandising will appear here with their portfolio metrics." />
          </Card>
        )}
      </div>
    </div>
  );
}
