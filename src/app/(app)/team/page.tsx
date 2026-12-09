import type { Metadata } from "next";
import Link from "next/link";
import { Mail, Phone } from "lucide-react";
import { Avatar, Badge, Card, EmptyState, PageHeader, StatTile } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { STALE_ORDER_DAYS } from "@/lib/domain";
import { cn, formatDateTime, timeAgo } from "@/lib/format";
import { ROLE_INFO, roleInfo, type Role } from "@/lib/roles";
import { getNow, listUsers } from "@/lib/server/data";
import { loadOrders } from "@/lib/server/orders";
import type { OrderView, UserView } from "@/lib/types";

export const metadata: Metadata = { title: "Users" };

type Workload = { total: number; open: number; overdue: number; delays: number; stale: number; converted: number; rejected: number; awaiting: number };

const ROLE_ORDER: Role[] = ["merchandiser", "md", "admin"];

function workloadFor(orders: OrderView[], now: number): Map<string, Workload> {
  const out = new Map<string, Workload>();
  for (const o of orders) {
    if (!o.merchandiser) continue;
    const w = out.get(o.merchandiser.id) ?? { total: 0, open: 0, overdue: 0, delays: 0, stale: 0, converted: 0, rejected: 0, awaiting: 0 };
    w.total++;
    w.delays += o.delayCount;
    if (o.state === "converted") w.converted++;
    else if (o.state === "rejected") w.rejected++;
    else if (o.state !== "cancelled") {
      w.open++;
      w.overdue += o.overdueCount;
      if (o.state === "pending") w.awaiting++;
      if (now - Date.parse(o.lastActivityAt) >= STALE_ORDER_DAYS * 86_400_000) w.stale++;
    }
    out.set(o.merchandiser.id, w);
  }
  return out;
}

export default async function TeamPage() {
  await requirePermission("monitor");
  const now = getNow();
  const [users, orders] = await Promise.all([listUsers(), loadOrders()]);
  const work = workloadFor(orders, now);
  const people = users
    .filter((u) => !u.isSystemAdmin)
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  const count = (role: Role) => users.filter((u) => u.role === role).length;
  const active = users.filter((u) => u.active).length;

  const groups = ROLE_ORDER.map((role) => ({ role, list: people.filter((u) => u.role === role) })).filter((g) => g.list.length);

  return (
    <div>
      <PageHeader
        eyebrow="Team"
        title="Users"
        subtitle="Everyone registered in the Sample Tracker, with each merchandiser's current workload. Accounts are managed by the administrator."
        icon="UsersRound"
        tone="indigo"
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Registered users" value={users.length} hint={`${active} with access`} icon="Users" tone="indigo" />
        <StatTile label="Merchandisers" value={count("merchandiser")} hint="Enter and update sample orders" icon="Shirt" tone="blue" />
        <StatTile label="MD accounts" value={count("md")} hint="Monitoring" icon="LayoutDashboard" tone="violet" />
        <StatTile label="Administrators" value={count("admin")} hint="Users, Gmail, sample orders" icon="ShieldCheck" tone="rose" />
      </div>

      {groups.length ? (
        <div className="space-y-8">
          {groups.map(({ role, list }) => (
            <section key={role}>
              <h2 className="mb-3 text-[13px] font-bold tracking-wider text-ink-500 uppercase">
                {ROLE_INFO[role].label}s <span className="font-mono text-ink-400">· {list.length}</span>
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {list.map((u) => (
                  <UserCard key={u.id} user={u} work={u.role === "merchandiser" ? (work.get(u.id) ?? null) : undefined} now={now} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState title="No users yet" description="The administrator creates merchandiser and MD accounts in Users & Access." />
        </Card>
      )}
    </div>
  );
}

function UserCard({ user: u, work, now }: { user: UserView; work: Workload | null | undefined; now: number }) {
  const info = roleInfo(u.role);
  return (
    <Card className={cn("flex flex-col p-5", !u.active && "opacity-70")}>
      <div className="flex items-start gap-3">
        <Avatar name={u.name} tone={info.tone} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-bold text-ink-900">{u.name}</p>
            {!u.active && <Badge tone="slate">Access off</Badge>}
            {u.isDemo && <Badge tone="amber">Demo</Badge>}
          </div>
          <p className="text-[12px] text-ink-500">
            {info.label} · <span className="font-mono">@{u.username}</span>
          </p>
          <p className="mt-0.5 text-[11px] text-ink-400" title={u.lastLoginAt ? formatDateTime(u.lastLoginAt) : undefined}>
            {u.lastLoginAt ? `Last signed in ${timeAgo(u.lastLoginAt, now)}` : "Never signed in"}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-1.5 text-[13px]">
        <p className="flex items-center gap-2 text-ink-700">
          <Mail className="size-3.5 shrink-0 text-ink-400" aria-hidden />
          {u.email ? (
            <a href={`mailto:${u.email}`} className="truncate hover:text-brand hover:underline">
              {u.email}
            </a>
          ) : (
            <span className="text-ink-400">No email address: follow-up emails can&apos;t reach them</span>
          )}
        </p>
        <p className="flex items-center gap-2 text-ink-700">
          <Phone className="size-3.5 shrink-0 text-ink-400" aria-hidden />
          {u.phone ? (
            <a href={`tel:${u.phone}`} className="hover:text-brand hover:underline">
              {u.phone}
            </a>
          ) : (
            <span className="text-ink-400">—</span>
          )}
        </p>
      </div>

      {work !== undefined && (
        <div className="mt-4 border-t border-ink-100 pt-4">
          {work ? (
            <>
              <dl className="grid grid-cols-3 gap-2 text-center">
                <Stat label="Open orders" value={work.open} />
                <Stat label="Overdue stages" value={work.overdue} alert={work.overdue > 0} />
                <Stat label="Delays recorded" value={work.delays} />
                <Stat label="Bulk pending" value={work.awaiting} />
                <Stat label="Bulk done" value={work.converted} good={work.converted > 0} />
                <Stat label="Bulk cancelled" value={work.rejected} />
              </dl>
              {work.stale > 0 && (
                <Link
                  href={`/monitor?merch=${u.id}`}
                  className="mt-3 block rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                >
                  {work.stale} open order{work.stale === 1 ? "" : "s"} without an update for {STALE_ORDER_DAYS}+ days →
                </Link>
              )}
            </>
          ) : (
            <p className="text-[12px] text-ink-400">No sample orders yet.</p>
          )}
        </div>
      )}
    </Card>
  );
}

function Stat({ label, value, alert, good }: { label: string; value: number; alert?: boolean; good?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse rounded-xl px-2 py-2 ring-1",
        alert ? "bg-rose-50 ring-rose-100" : good ? "bg-emerald-50 ring-emerald-100" : "bg-ink-50/70 ring-ink-100",
      )}
    >
      <dt className="mt-1 text-[10.5px] leading-tight text-ink-500">{label}</dt>
      <dd className={cn("font-mono text-lg leading-none font-bold tabular-nums", alert ? "text-rose-700" : good ? "text-emerald-700" : "text-ink-900")}>{value}</dd>
    </div>
  );
}
