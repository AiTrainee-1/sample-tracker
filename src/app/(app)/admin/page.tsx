import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, CircleCheck, CircleX, Database, Plus, Server } from "lucide-react";
import { ActivityFeed } from "@/components/activity-feed";
import { DemoPanel } from "@/components/admin/demo-panel";
import { Icon } from "@/components/ui/icon";
import { CountUp, Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { Badge, ButtonLink, Card, CardHeader, IconTile, SectionTitle, StatTile } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { requirePermission } from "@/lib/dal";
import { cn, formatDate, formatDateTime, formatWeekday } from "@/lib/format";
import { ROLE_INFO, ROLES } from "@/lib/roles";
import { adminOverview, dbHealth, greetingAt } from "@/lib/server/admin";
import { getNow, getToday, loadActivity } from "@/lib/server/data";
import { demoCounts, listDemoAccounts } from "@/lib/server/demo";

export const metadata: Metadata = { title: "Control Center" };

const PORTALS = [
  { href: "/md", label: "MD Portal", hint: "Executive dashboards and analytics", icon: "LayoutDashboard", tone: "violet" },
  { href: "/merchandising", label: "Merchandising", hint: "Buyers, styles, sample plans", icon: "ClipboardList", tone: "indigo" },
  { href: "/tracker", label: "Sample Locator", hint: "Where every open sample is", icon: "MapPinned", tone: "teal" },
  { href: "/sample-room", label: "Sample Room", hint: "Tailors and daily output", icon: "Factory", tone: "blue" },
  { href: "/conversion", label: "Bulk Conversion", hint: "45-day sample-to-PO clock", icon: "Repeat2", tone: "emerald" },
  { href: "/my-work", label: "Work Queues", hint: "Department stage updates", icon: "ListChecks", tone: "orange" },
] as const;

const ADMIN_TOOLS = [
  { href: "/admin/users", label: "Users & Roles", hint: "Create accounts, assign roles, reset passwords", icon: "UserCog", tone: "indigo" },
  { href: "/admin/workflow", label: "Workflow Stages", hint: "Stage route, departments and planned days", icon: "Route", tone: "violet" },
  { href: "/admin/settings", label: "Settings", hint: "Conversion window, shift hours, ₹ per minute", icon: "Settings2", tone: "slate" },
  { href: "/admin/activity", label: "Activity Log", hint: "Who did what, when", icon: "History", tone: "amber" },
] as const;

export default async function AdminHomePage() {
  const user = await requirePermission("manageUsers");
  const today = getToday();
  const now = getNow();
  const [o, health, demo, demoAccounts, activity] = await Promise.all([
    adminOverview(today),
    dbHealth(),
    demoCounts(),
    listDemoAccounts(),
    loadActivity({}, 10),
  ]);
  const firstName = user.isSystemAdmin ? "Admin" : user.name.trim().split(/\s+/)[0] || user.name;
  const roleCounts = new Map(o.byRole.map((r) => [r.role, r]));
  const maxRole = Math.max(1, ...o.byRole.map((r) => r.total));

  return (
    <div>
      {/* ------------------------------------------------------------ hero */}
      <section className="animate-fade-up relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-[#1d1a4a] to-[#3b0f3a] p-6 text-white shadow-lift md:p-8">
        <div aria-hidden className="pointer-events-none absolute -top-24 -left-20 size-72 rounded-full bg-sky-500/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -right-16 -bottom-28 size-80 rounded-full bg-rose-500/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute top-4 right-1/3 size-40 rounded-full bg-violet-500/20 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold tracking-[0.14em] text-rose-200 uppercase ring-1 ring-white/10">
              <CalendarDays className="size-3.5" aria-hidden />
              {formatWeekday(today)} · Control Center
            </p>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight md:text-4xl">
              {greetingAt(now)}, <span className="bg-gradient-to-r from-sky-300 via-fuchsia-200 to-rose-300 bg-clip-text text-transparent">{firstName}</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm text-slate-300">
              People, workflow and system health for the sample tracker on {formatDate(today)}.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ring-1",
                  health.ok ? "bg-emerald-500/15 text-emerald-100 ring-emerald-300/25" : "bg-rose-500/20 text-rose-100 ring-rose-300/30",
                )}
              >
                {health.ok ? <CircleCheck className="size-3.5" /> : <CircleX className="size-3.5" />}
                {health.ok ? `Database connected · ${health.latencyMs} ms` : "Database unreachable"}
              </span>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-100 ring-1 ring-white/15">
                <span className="font-mono">{o.usersActive}</span> active users
              </span>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-100 ring-1 ring-white/15">
                <span className="font-mono">{o.activityToday}</span> actions today
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/admin/users" variant="secondary" className="bg-white/95">
              <Plus /> Add user
            </ButtonLink>
            <ButtonLink href="/admin/workflow" variant="ghost" className="text-white ring-1 ring-white/20 hover:bg-white/10 hover:text-white">
              Workflow
            </ButtonLink>
            <ButtonLink href="/admin/settings" variant="ghost" className="text-white ring-1 ring-white/20 hover:bg-white/10 hover:text-white">
              Settings
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ KPIs */}
      <SectionTitle>At a glance</SectionTitle>
      <Stagger className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StaggerItem>
          <StatTile label="Active users" value={<CountUp value={o.usersActive} />} hint={`${o.usersTotal} accounts`} icon="Users" tone="indigo" href="/admin/users" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Buyers" value={<CountUp value={o.buyers} />} hint="in the master" icon="Building2" tone="sky" href="/buyers" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Styles" value={<CountUp value={o.orders} />} hint="orders / enquiries" icon="FolderKanban" tone="violet" href="/orders" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Open samples" value={<CountUp value={o.openSamples} />} hint={`${o.samples} in total`} icon="Shirt" tone="blue" href="/tracker" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Active tailors" value={<CountUp value={o.activeTailors} />} hint={`${o.tailors} on the roll`} icon="Factory" tone="pink" href="/sample-room/tailors" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Actions today" value={<CountUp value={o.activityToday} />} hint="audit entries" icon="Activity" tone="amber" href="/admin/activity" />
        </StaggerItem>
      </Stagger>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {/* Admin tools */}
          <Reveal>
            <SectionTitle>Administration</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-2">
              {ADMIN_TOOLS.map((t) => (
                <Link key={t.href} href={t.href} className="glass-card group relative flex items-center gap-4 overflow-hidden p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift">
                  <div aria-hidden className={cn("pointer-events-none absolute -top-10 -right-10 size-28 rounded-full bg-gradient-to-br opacity-10 blur-2xl transition-opacity group-hover:opacity-25", TONE[t.tone].tile)} />
                  <IconTile name={t.icon} tone={t.tone} className="transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-ink-900">{t.label}</p>
                    <p className="truncate text-xs text-ink-500">{t.hint}</p>
                  </div>
                  <ArrowUpRight className="size-4 text-ink-300 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand" />
                </Link>
              ))}
            </div>
          </Reveal>

          {/* Team by role */}
          <Reveal delay={0.05}>
            <Card>
              <CardHeader
                title="Team by role"
                subtitle="Active accounts per role: each role sees its own portal and pages"
                icon="UserCog"
                tone="indigo"
                action={
                  <ButtonLink href="/admin/users" variant="soft" size="sm">
                    Manage
                  </ButtonLink>
                }
              />
              <ul className="grid gap-x-8 gap-y-3 p-5 sm:grid-cols-2">
                {ROLES.map((r) => {
                  const c = roleCounts.get(r);
                  const info = ROLE_INFO[r];
                  return (
                    <li key={r} className="min-w-0">
                      <div className="mb-1 flex items-center justify-between gap-2 text-[13px]">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={cn("size-2 shrink-0 rounded-full", TONE[info.tone].dot)} aria-hidden />
                          <span className="truncate font-semibold text-ink-800">{info.label}</span>
                        </span>
                        <span className="shrink-0 font-mono text-xs text-ink-500 tabular-nums">
                          <b className="text-ink-900">{c?.active ?? 0}</b>
                          {c && c.total !== c.active ? ` / ${c.total}` : ""}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                        <div className={cn("h-full rounded-full", TONE[info.tone].bar)} style={{ width: `${((c?.active ?? 0) / maxRole) * 100}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </Reveal>

          {/* Portals */}
          <Reveal delay={0.1}>
            <SectionTitle>Jump into a portal</SectionTitle>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {PORTALS.map((p) => (
                <Link
                  key={p.href}
                  href={p.href}
                  className="group rounded-2xl border border-white/70 bg-white/60 p-4 shadow-card backdrop-blur transition-all duration-300 hover:-translate-y-0.5 hover:bg-white hover:shadow-lift"
                >
                  <span className={cn("mb-3 inline-grid size-9 place-items-center rounded-xl [&_svg]:size-[18px]", TONE[p.tone].soft)}>
                    <Icon name={p.icon} />
                  </span>
                  <p className="text-sm font-bold text-ink-900">{p.label}</p>
                  <p className="mt-0.5 text-xs text-ink-500">{p.hint}</p>
                </Link>
              ))}
            </div>
          </Reveal>
        </div>

        <div className="space-y-6">
          <Reveal delay={0.05}>
            <DemoPanel counts={demo} accounts={demoAccounts} />
          </Reveal>

          <Reveal delay={0.1}>
            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold text-ink-900">
                <Server className="size-4 text-brand" /> System
              </h2>
              <dl className="space-y-2.5 text-[13px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-500">Database</dt>
                  <dd>
                    {health.ok ? (
                      <Badge tone="emerald" dot pulse>
                        Connected
                      </Badge>
                    ) : (
                      <Badge tone="rose" dot>
                        Unreachable
                      </Badge>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-500">Database name</dt>
                  <dd className="flex items-center gap-1.5 font-mono text-xs text-ink-800">
                    <Database className="size-3.5 text-ink-400" />
                    {health.dbName}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-500">Ping</dt>
                  <dd className="font-mono text-xs text-ink-800">{health.latencyMs !== null ? `${health.latencyMs} ms` : "—"}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-500">Settings last changed</dt>
                  <dd className="text-xs text-ink-800">{o.settingsUpdatedAt ? formatDateTime(o.settingsUpdatedAt) : "Defaults"}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-500">Signed in as</dt>
                  <dd className="text-xs text-ink-800">
                    <code className="font-mono">{user.username}</code> {user.isSystemAdmin && <Badge tone="rose">.env admin</Badge>}
                  </dd>
                </div>
              </dl>
              {!health.ok && health.error && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-100">Last error: {health.error}. Check MONGODB_URI.</p>}
            </Card>
          </Reveal>

          <Reveal delay={0.15}>
            <Card>
              <CardHeader
                title="Recent activity"
                icon="History"
                tone="amber"
                action={
                  <ButtonLink href="/admin/activity" variant="ghost" size="sm">
                    View all
                  </ButtonLink>
                }
              />
              <ActivityFeed items={activity} now={now} className="p-5 pt-3" empty="No activity yet. Actions across the app show up here." />
            </Card>
          </Reveal>
        </div>
      </div>
    </div>
  );
}
