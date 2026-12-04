import type { Metadata } from "next";
import { Plus, Shirt } from "lucide-react";
import { SamplesTable } from "@/components/samples/samples-table";
import { FilterBar, FilterSelect, FilterTabs, Pager, SearchInput } from "@/components/ui/filters";
import { CountUp, Reveal } from "@/components/ui/motion";
import { ButtonLink, Card, EmptyState, PageHeader, StatTile } from "@/components/ui/primitives";
import { requireUser } from "@/lib/dal";
import { DEPARTMENT_KEYS, DEPARTMENTS, PAGE_SIZE, SAMPLE_TYPES } from "@/lib/domain";
import { can } from "@/lib/roles";
import { listBuyers, loadSamples } from "@/lib/server/data";
import type { SampleView } from "@/lib/types";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Samples" };

const isLive = (s: SampleView) => s.status === "planned" || s.status === "in_progress" || s.status === "on_hold";
const isLate = (s: SampleView) => isLive(s) && (s.delayDays > 0 || s.projectedSlipDays > 0);

const TABS: Array<{ value: string; label: string; test: (s: SampleView) => boolean }> = [
  { value: "active", label: "In work", test: isLive },
  { value: "delayed", label: "Delayed", test: isLate },
  { value: "hold", label: "On hold", test: (s) => s.status === "on_hold" },
  { value: "awaiting", label: "Awaiting feedback", test: (s) => s.status === "submitted" },
  { value: "approved", label: "Approved", test: (s) => s.status === "approved" },
  { value: "revision", label: "Revision / rejected", test: (s) => s.status === "revision" || s.status === "rejected" },
  { value: "all", label: "All", test: () => true },
];

export default async function SamplesPage({ searchParams }: PageProps<"/samples">) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab = TABS.find((t) => t.value === firstParam(sp.tab)) ?? TABS[0]!;
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();
  const buyer = firstParam(sp.buyer) ?? "";
  const dept = firstParam(sp.dept) ?? "";
  const type = firstParam(sp.type) ?? "";
  const page = Math.max(1, Number(firstParam(sp.page)) || 1);

  const [samples, buyers] = await Promise.all([loadSamples(), listBuyers()]);
  const scoped = samples.filter((s) => (!buyer || s.buyer.id === buyer) && (!type || s.type === type) && (!dept || s.current?.department === dept));
  const searched = q
    ? scoped.filter((s) => `${s.code} ${s.styleNo} ${s.styleName} ${s.buyer.name} ${s.buyer.code} ${s.orderCode} ${s.color}`.toLowerCase().includes(q))
    : scoped;
  // A search across everything ignores the default tab so codes are always found.
  const effective = q && !firstParam(sp.tab) ? TABS.at(-1)! : tab;
  const filtered = searched.filter(effective.test).sort((a, b) => (effective.value === "delayed" ? Math.max(b.delayDays, b.projectedSlipDays) - Math.max(a.delayDays, a.projectedSlipDays) : 0));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const live = samples.filter(isLive);
  const late = samples.filter(isLate);
  const awaiting = samples.filter((s) => s.status === "submitted");
  const dueWeek = live.filter((s) => s.current && s.current.dueInDays >= 0 && s.current.dueInDays <= 7);

  return (
    <>
      <PageHeader
        eyebrow="Sampling"
        title="Samples"
        subtitle="Every sample with its live stage, location and schedule."
        icon="Shirt"
        tone="blue"
        actions={
          can(user.role, "manageSamples") && (
            <ButtonLink href="/samples/new">
              <Plus /> Plan sample
            </ButtonLink>
          )
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="In work" value={<CountUp value={live.length} />} icon="Shirt" tone="blue" hint={`${live.filter((s) => s.status === "on_hold").length} on hold`} />
        <StatTile label="Delayed" value={<CountUp value={late.length} />} icon="CalendarClock" tone="rose" hint="Behind plan or dispatch slipping" />
        <StatTile label="Awaiting feedback" value={<CountUp value={awaiting.length} />} icon="Plane" tone="violet" hint="With buyer" />
        <StatTile label="Stage due ≤ 7 days" value={<CountUp value={dueWeek.length} />} icon="Clock" tone="amber" hint="Current stage finishing soon" />
      </div>

      <FilterBar>
        <FilterTabs param="tab" options={TABS.map((t) => ({ value: t.value, label: t.label, count: scoped.filter(t.test).length }))} />
      </FilterBar>
      <FilterBar>
        <FilterSelect param="buyer" label="Buyer" placeholder="All buyers" options={buyers.map((b) => ({ value: b.id, label: b.name }))} />
        <FilterSelect param="dept" label="Department" placeholder="All departments" options={DEPARTMENT_KEYS.map((d) => ({ value: d, label: DEPARTMENTS[d].label }))} />
        <FilterSelect param="type" label="Sample type" placeholder="All types" options={SAMPLE_TYPES.map((t) => ({ value: t.key, label: t.label }))} />
        <SearchInput placeholder="Code, style, buyer, colour…" className="w-full sm:ml-auto sm:w-72" />
      </FilterBar>

      <Reveal>
        <Card className="overflow-hidden">
          {rows.length ? (
            <>
              <SamplesTable samples={rows} />
              <div className="px-4 py-3">
                <Pager page={page} pages={pages} total={filtered.length} label="samples" />
              </div>
            </>
          ) : (
            <EmptyState
              icon={<Shirt />}
              title={samples.length ? "No samples in this view" : "No samples yet"}
              description={samples.length ? "Try another tab, filter or search." : "Plan a sample against a style to start tracking its stages."}
              action={
                !samples.length && can(user.role, "manageSamples") ? (
                  <ButtonLink href="/samples/new">
                    <Plus /> Plan first sample
                  </ButtonLink>
                ) : undefined
              }
            />
          )}
        </Card>
      </Reveal>
    </>
  );
}
