import Link from "next/link";
import type { Metadata } from "next";
import { ArrowUpRight, Globe2, Plus } from "lucide-react";
import { seriesColor } from "@/components/charts/palette";
import { FilterBar, FilterTabs, SearchInput } from "@/components/ui/filters";
import { Stagger, StaggerItem } from "@/components/ui/motion";
import { ButtonLink, Card, EmptyState, PageHeader, ProgressBar } from "@/components/ui/primitives";
import { requireUser } from "@/lib/dal";
import { formatMoneyCompact, formatNumber, formatPercent } from "@/lib/format";
import { can } from "@/lib/roles";
import { listBuyers, loadOrders } from "@/lib/server/data";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Buyers" };

export default async function BuyersPage({ searchParams }: PageProps<"/buyers">) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab = firstParam(sp.tab) ?? "active";
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();

  const [buyers, orders] = await Promise.all([listBuyers(), loadOrders()]);
  const stats = new Map<string, { orders: number; live: number; samples: number; open: number; delayed: number; converted: number; decided: number; po: number }>();
  for (const o of orders) {
    const s = stats.get(o.buyer.id) ?? { orders: 0, live: 0, samples: 0, open: 0, delayed: 0, converted: 0, decided: 0, po: 0 };
    s.orders++;
    if (!o.cancelled && o.conversion.status === "open") s.live++;
    s.samples += o.sampleCount;
    s.open += o.openSamples;
    s.delayed += o.delayedSamples;
    if (o.conversion.status === "converted") {
      s.converted++;
      s.po += o.conversion.poValueInr ?? 0;
    }
    if (o.conversion.status !== "open" || o.conversion.bucket === "overdue") s.decided++;
    stats.set(o.buyer.id, s);
  }

  const visible = buyers
    .filter((b) => (tab === "archived" ? !b.active : tab === "all" ? true : b.active))
    .filter((b) => !q || `${b.name} ${b.code} ${b.country} ${b.contactPerson}`.toLowerCase().includes(q));
  const canManage = can(user.role, "manageBuyers");

  return (
    <>
      <PageHeader
        eyebrow="Sampling"
        title="Buyers"
        subtitle="Every brand you develop samples for, with their pipeline at a glance."
        icon="Building2"
        tone="indigo"
        actions={
          canManage && (
            <ButtonLink href="/buyers/new">
              <Plus /> Add buyer
            </ButtonLink>
          )
        }
      />

      <FilterBar>
        <FilterTabs
          param="tab"
          options={[
            { value: "active", label: "Active", count: buyers.filter((b) => b.active).length },
            { value: "archived", label: "Archived", count: buyers.filter((b) => !b.active).length },
            { value: "all", label: "All", count: buyers.length },
          ]}
        />
        <SearchInput placeholder="Search buyers…" className="w-full sm:ml-auto sm:w-64" />
      </FilterBar>

      {visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Globe2 />}
            title={buyers.length ? "No buyers match" : "No buyers yet"}
            description={buyers.length ? "Try another filter or search." : "Add the brands you develop samples for. Each buyer gets its own colour across every chart."}
            action={
              canManage && !buyers.length ? (
                <ButtonLink href="/buyers/new">
                  <Plus /> Add first buyer
                </ButtonLink>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((b) => {
            const s = stats.get(b.id);
            const color = seriesColor(b.colorIndex);
            const rate = s && s.decided ? s.converted / s.decided : null;
            return (
              <StaggerItem key={b.id}>
                <Link href={`/buyers/${b.id}`} className="glass-card group relative block overflow-hidden p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-lift">
                  <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />
                  <span aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-40 rounded-full opacity-10 blur-2xl transition-opacity group-hover:opacity-25" style={{ background: color }} />
                  <div className="relative flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-11 shrink-0 place-items-center rounded-2xl font-mono text-xs font-bold text-white shadow-lg" style={{ background: color }}>
                        {b.code.slice(0, 4)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-bold text-ink-900">{b.name}</p>
                        <p className="truncate text-xs text-ink-500">
                          {b.country || "—"} · {b.currency}
                          {!b.active && " · Archived"}
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="size-4 shrink-0 text-ink-300 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand" />
                  </div>
                  <dl className="relative mt-5 grid grid-cols-3 gap-2 text-center">
                    {[
                      { label: "Styles", value: formatNumber(s?.orders ?? 0) },
                      { label: "Open samples", value: formatNumber(s?.open ?? 0) },
                      { label: "Delayed", value: formatNumber(s?.delayed ?? 0), warn: (s?.delayed ?? 0) > 0 },
                    ].map((k) => (
                      <div key={k.label} className="rounded-xl bg-ink-50/80 px-2 py-2">
                        <dd className={`font-mono text-lg font-bold tabular-nums ${k.warn ? "text-rose-600" : "text-ink-900"}`}>{k.value}</dd>
                        <dt className="text-[10.5px] font-semibold text-ink-500">{k.label}</dt>
                      </div>
                    ))}
                  </dl>
                  <div className="relative mt-4">
                    <div className="mb-1 flex justify-between text-[11px] font-semibold text-ink-500">
                      <span>Bulk conversion</span>
                      <span className="text-ink-800">
                        {rate === null ? "No decisions yet" : `${formatPercent(rate)} · ${s!.converted}/${s!.decided}`}
                        {s && s.po > 0 ? ` · ${formatMoneyCompact(s.po)}` : ""}
                      </span>
                    </div>
                    <ProgressBar value={rate ?? 0} tone="emerald" label="Conversion rate" />
                  </div>
                </Link>
              </StaggerItem>
            );
          })}
        </Stagger>
      )}
    </>
  );
}
