import type { Metadata } from "next";
import { CalendarRange } from "lucide-react";
import { isDoneHealth } from "@/components/md/tna/model";
import { TnaWorkspace } from "@/components/md/tna/tna-workspace";
import { FilterBar, FilterSelect, FilterTabs, SearchInput } from "@/components/ui/filters";
import { Stagger, StaggerItem } from "@/components/ui/motion";
import { Card, EmptyState, PageHeader, StatTile } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { addDaysISO, formatDate } from "@/lib/format";
import { loadTnaSheet, TNA_SCOPES, type TnaScope } from "@/lib/server/tna-sheet";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "TNA Sheet" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function TnaPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("monitor");
  const sp = await searchParams;
  const scopeParam = firstParam(sp.scope);
  const scope: TnaScope = TNA_SCOPES.some((t) => t.value === scopeParam) ? (scopeParam as TnaScope) : "development";
  const view = firstParam(sp.view) === "sheet" ? "sheet" : "timeline";
  const buyerId = firstParam(sp.buyer) || undefined;
  const merchandiserId = firstParam(sp.merch) || undefined;
  const q = firstParam(sp.q) || undefined;

  const { data, counts, buyers, merchandisers } = await loadTnaSheet({ scope, buyerId, merchandiserId, q });
  const rows = data.orders;
  const today = data.today;
  const weekEnd = addDaysISO(today, 6);
  const leaves = rows.flatMap((o) => o.stages.filter((st) => st.isLeaf));
  const overdueNow = leaves.filter((st) => st.health === "overdue").length;
  const dueThisWeek = leaves.filter((st) => !st.ae && st.pe >= today && st.pe <= weekEnd).length;
  const late = rows.filter((o) => o.state === "development" && (o.overdue > 0 || o.slip > 0)).length;
  const inDevelopment = rows.filter((o) => o.state === "development").length;
  const avgProgress = rows.length ? rows.reduce((a, o) => a + o.progress, 0) / rows.length : 0;
  const doneStages = leaves.filter((st) => isDoneHealth(st.health));
  const onTimeShare = doneStages.length ? doneStages.filter((st) => st.health === "done_on_time").length / doneStages.length : null;
  const scopeLabel = TNA_SCOPES.find((t) => t.value === scope)!.label;

  return (
    <div>
      <PageHeader
        eyebrow="MD Portal"
        title="TNA Sheet"
        subtitle={`Time & Action for every sample order: original plan vs current plan vs actual, delays with reasons, remarks and progress, stage by stage. As of ${formatDate(today)}.`}
        icon="CalendarClock"
        tone="teal"
      />

      <Stagger className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StaggerItem>
          <StatTile label="Sample orders" value={rows.length} hint={scopeLabel} icon="Shirt" tone="blue" />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Running late"
            value={late}
            hint={inDevelopment ? `of ${inDevelopment} in development` : "none in development"}
            icon="Clock"
            tone={late ? "rose" : "emerald"}
            href={scope === "late" ? undefined : "/md/tna?scope=late"}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Stages overdue now" value={overdueNow} hint="past their planned end" icon="CircleX" tone={overdueNow ? "rose" : "emerald"} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Due in 7 days" value={dueThisWeek} hint="stage completions" icon="CalendarClock" tone="amber" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Average progress" value={`${Math.round(avgProgress * 100)}%`} hint="stages complete" icon="Gauge" tone="violet" />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Stages done on time"
            value={onTimeShare === null ? "—" : `${Math.round(onTimeShare * 100)}%`}
            hint={`${doneStages.length} completed stages`}
            icon="CircleCheck"
            tone="emerald"
          />
        </StaggerItem>
      </Stagger>

      <FilterBar className="mb-3">
        <FilterTabs param="scope" options={TNA_SCOPES.map((t) => ({ value: t.value, label: t.label, count: counts[t.value] }))} />
        <FilterSelect param="buyer" label="Buyer" placeholder="All buyers" options={buyers.map((b) => ({ value: b.id, label: b.name }))} />
        <FilterSelect param="merch" label="Merchandiser" placeholder="All merchandisers" options={merchandisers.map((m) => ({ value: m.id, label: m.name }))} />
        <SearchInput placeholder="Order, IO, style, buyer, stage…" className="sm:w-64" />
        <FilterTabs
          param="view"
          className="sm:ml-auto"
          options={[
            { value: "timeline", label: "Timeline" },
            { value: "sheet", label: "Sheet" },
          ]}
        />
      </FilterBar>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarRange />}
            title="No sample orders here"
            description={counts.all === 0 ? "When merchandisers create sample orders, their TNA appears here automatically." : "Try another tab, buyer, merchandiser or search."}
          />
        </Card>
      ) : (
        <TnaWorkspace data={data} view={view} />
      )}
    </div>
  );
}
