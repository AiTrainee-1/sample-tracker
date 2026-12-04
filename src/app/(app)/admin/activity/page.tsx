import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { History } from "lucide-react";
import { ActivityFeed } from "@/components/activity-feed";
import { FilterBar, FilterTabs, Pager, SearchInput } from "@/components/ui/filters";
import { Reveal } from "@/components/ui/motion";
import { Avatar, Card, CardHeader, EmptyState, PageHeader, StatTile, buttonStyles } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { formatNumber, timeAgo } from "@/lib/format";
import { ROLE_INFO, isRole } from "@/lib/roles";
import { ACTIVITY_KINDS, activityStats, isActivityKind, queryActivity } from "@/lib/server/admin";
import { getNow, getToday } from "@/lib/server/data";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Activity Log" };

const PAGE_SIZE = 40;
const KIND_LABEL: Record<string, string> = {
  sample: "Samples",
  stage: "Stages",
  dispatch: "Dispatch",
  feedback: "Feedback",
  conversion: "Conversion",
  order: "Orders",
  buyer: "Buyers",
  cost: "Costs",
  production: "Production",
  tailor: "Tailors",
  user: "Users",
  workflow: "Workflow",
  settings: "Settings",
  auth: "Sign-ins",
  system: "System",
};
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export default async function ActivityPage({ searchParams }: PageProps<"/admin/activity">) {
  await requirePermission("manageUsers");
  const sp = await searchParams;
  const now = getNow();
  const today = getToday();

  const kindParam = firstParam(sp.kind);
  const kind = isActivityKind(kindParam) ? kindParam : undefined;
  const q = (firstParam(sp.q) ?? "").trim() || undefined;
  const fromParam = firstParam(sp.from);
  const toParam = firstParam(sp.to);
  const from = fromParam && ISO.test(fromParam) ? fromParam : undefined;
  const to = toParam && ISO.test(toParam) ? toParam : undefined;
  const page = Math.max(1, Math.min(500, Number(firstParam(sp.page)) || 1));

  const [{ items, total, kindCounts }, stats] = await Promise.all([queryActivity({ kind, q, from, to, page, pageSize: PAGE_SIZE }), activityStats(today)]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const all = [...kindCounts.values()].reduce((a, b) => a + b, 0);
  const tabs = [
    { value: "all", label: "All", count: all },
    ...ACTIVITY_KINDS.filter((k) => (kindCounts.get(k) ?? 0) > 0 || k === kind).map((k) => ({ value: k, label: KIND_LABEL[k] ?? k, count: kindCounts.get(k) ?? 0 })),
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Admin Portal"
        title="Activity Log"
        subtitle="Every change in the system: who did it, when, and to which sample, style or buyer."
        icon="History"
        tone="amber"
      />

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <div className="grid grid-cols-2 gap-3 lg:col-span-1 lg:grid-cols-1">
          <StatTile label="Actions today" value={formatNumber(stats.today)} icon="Activity" tone="amber" />
          <StatTile label="Last 7 days" value={formatNumber(stats.week)} hint={`${stats.people.length} people active`} icon="CalendarClock" tone="violet" />
        </div>
        <Card className="lg:col-span-2">
          <CardHeader title="Most active this week" subtitle="Changes recorded per person (sign-ins excluded)" icon="Users" tone="indigo" />
          {stats.people.length === 0 ? (
            <p className="px-5 pt-3 pb-5 text-sm text-ink-500">Nobody has changed anything in the last 7 days.</p>
          ) : (
            <ul className="grid gap-x-6 gap-y-2.5 p-5 pt-4 sm:grid-cols-2">
              {stats.people.map((p) => {
                const info = isRole(p.role) ? ROLE_INFO[p.role] : null;
                const max = stats.people[0]!.n;
                return (
                  <li key={p.name} className="flex items-center gap-3">
                    <Avatar name={p.name} tone={info?.tone ?? "slate"} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2 text-[13px]">
                        <span className="truncate font-semibold text-ink-800">{p.name}</span>
                        <span className="shrink-0 font-mono text-xs font-bold text-ink-700 tabular-nums">{p.n}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100">
                        <div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500" style={{ width: `${(p.n / max) * 100}%` }} />
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-ink-500">
                        {info?.label ?? "System"} · last {timeAgo(p.last, now)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <FilterBar className="mb-3">
        <FilterTabs param="kind" options={tabs} className="max-w-full" />
      </FilterBar>
      <FilterBar>
        <SearchInput placeholder="Search person or message" className="sm:w-72" />
        <Form action="/admin/activity" className="flex flex-wrap items-center gap-2 text-xs sm:ml-auto">
          {kind && <input type="hidden" name="kind" value={kind} />}
          {q && <input type="hidden" name="q" value={q} />}
          <label className="flex items-center gap-1.5 font-semibold text-ink-600">
            From
            <input type="date" name="from" defaultValue={from} max={today} className="h-9 rounded-xl border border-ink-200 bg-white/80 px-2.5 text-[13px] text-ink-800" />
          </label>
          <label className="flex items-center gap-1.5 font-semibold text-ink-600">
            To
            <input type="date" name="to" defaultValue={to} max={today} className="h-9 rounded-xl border border-ink-200 bg-white/80 px-2.5 text-[13px] text-ink-800" />
          </label>
          <button type="submit" className={buttonStyles("secondary", "sm")}>
            Apply
          </button>
          {(from || to) && (
            <Link href={`/admin/activity${kind ? `?kind=${kind}` : ""}`} className={buttonStyles("ghost", "sm")}>
              Clear dates
            </Link>
          )}
        </Form>
      </FilterBar>

      <Reveal>
        <Card className="p-5">
          {items.length === 0 ? (
            <EmptyState icon={<History />} title="No activity found" description={total === 0 && !kind && !q && !from && !to ? "Actions across the app will appear here." : "Try a different filter or date range."} />
          ) : (
            <ActivityFeed items={items} now={now} />
          )}
          <div className="mt-4 border-t border-ink-100 pt-4">
            <Pager page={page} pages={pages} total={total} label="entries" />
          </div>
        </Card>
      </Reveal>
    </div>
  );
}
