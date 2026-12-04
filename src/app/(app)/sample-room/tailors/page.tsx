import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Pencil, Power, PowerOff, UserPlus, Users } from "lucide-react";
import { createTailor, toggleTailorActive, updateTailor } from "@/app/actions/tailors";
import { EfficiencyBar, GainText, GradeBadge, TailorAvatar, VerdictBadge } from "@/components/sample-room/bits";
import { TailorForm } from "@/components/sample-room/tailor-form";
import { ActionButton, Dialog } from "@/components/ui/dialog";
import { FilterBar, FilterTabs, SearchInput } from "@/components/ui/filters";
import { CountUp, Stagger, StaggerItem } from "@/components/ui/motion";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatTile, buttonStyles } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { addDaysISO, formatDate, formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { sumDays } from "@/lib/production";
import { can } from "@/lib/roles";
import { getToday, loadProductionLogs } from "@/lib/server/data";
import { loadTailorsWithColors, statsByTailor } from "@/lib/server/sample-room";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Tailors" };

export default async function TailorsPage({ searchParams }: PageProps<"/sample-room/tailors">) {
  const user = await requirePermission("viewProduction");
  const canManage = can(user.role, "manageProduction");
  const today = getToday();
  const sp = await searchParams;
  const showParam = firstParam(sp.show);
  const show = showParam === "inactive" || showParam === "all" ? showParam : "active";
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();

  const from = addDaysISO(today, -29);
  const [{ tailors, colors }, logs] = await Promise.all([loadTailorsWithColors(), loadProductionLogs(from, today)]);
  const stats = new Map(statsByTailor(tailors, logs, colors).map((s) => [s.tailor.id, s]));

  const active = tailors.filter((t) => t.active);
  const visible = tailors
    .filter((t) => (show === "all" ? true : show === "active" ? t.active : !t.active))
    .filter((t) => !q || `${t.name} ${t.code} ${t.skill} grade ${t.grade}`.toLowerCase().includes(q))
    .sort((a, b) => Number(b.active) - Number(a.active) || a.code.localeCompare(b.code, "en", { numeric: true }));

  const wageBill = active.reduce((s, t) => s + t.dailyWage, 0);
  const month = sumDays(logs.map((l) => l.metrics));

  const addButton = canManage ? (
    <Dialog
      title="Add a tailor"
      description="A tailor code (TLR-…) is assigned automatically."
      trigger={
        <button type="button" className={buttonStyles("primary", "md")}>
          <UserPlus aria-hidden /> Add tailor
        </button>
      }
    >
      <TailorForm action={createTailor} today={today} stay />
    </Dialog>
  ) : null;

  return (
    <>
      <PageHeader
        eyebrow="Sample Room"
        title="Tailors"
        subtitle="Sample-room tailors, their grade, machine skill and wage, with how their last 30 days of output compare with what they were paid."
        icon="Users"
        tone="pink"
        actions={addButton}
      />

      <Stagger className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StaggerItem>
          <StatTile label="Active tailors" icon="Users" tone="pink" value={<CountUp value={active.length} />} hint={`${tailors.length - active.length} inactive`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Daily wage bill"
            icon="IndianRupee"
            tone="violet"
            value={<CountUp value={wageBill} format="money" />}
            hint={active.length ? `avg ${formatMoney(wageBill / active.length)} / tailor` : "no active tailors"}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Efficiency · 30 days"
            icon="Gauge"
            tone="amber"
            value={<CountUp value={month.efficiency} format="percent" />}
            hint={`${formatNumber(month.pieces)} pcs stitched`}
            href="/sample-room/performance?preset=30d"
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Wage coverage · 30 days"
            icon="TrendingUp"
            tone={month.verdict === "profit" ? "emerald" : month.verdict === "breakeven" ? "amber" : month.verdict === "loss" ? "rose" : "slate"}
            value={<CountUp value={month.coverage} format="percent" />}
            hint={month.wage ? `output ${formatMoney(month.outputValue)} vs wage ${formatMoney(month.wage)}` : "no wages logged yet"}
          />
        </StaggerItem>
      </Stagger>

      {tailors.length > 0 && (
        <FilterBar>
          <FilterTabs
            param="show"
            options={[
              { value: "active", label: "Active", count: active.length },
              { value: "inactive", label: "Inactive", count: tailors.length - active.length },
              { value: "all", label: "All", count: tailors.length },
            ]}
          />
          <SearchInput placeholder="Search name, code or skill…" className="w-full sm:ml-auto sm:w-64" />
        </FilterBar>
      )}

      {tailors.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users />}
            title="Add your first tailor"
            description="Record each sample-room tailor with their grade, machine skill and daily wage. They then appear on the daily production sheet."
            action={canManage ? addButton : undefined}
          />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState title="No tailors match" description={q ? `Nothing matches “${q}”.` : "There are no tailors in this list."} />
        </Card>
      ) : (
        <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" gap={0.05}>
          {visible.map((t) => {
            const s = stats.get(t.id);
            const color = colors.get(t.id) ?? "#98a2b3";
            const worked = s && s.daysLogged > 0;
            return (
              <StaggerItem key={t.id}>
                <article className="glass-card group relative flex h-full flex-col overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift">
                  <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />
                  <span aria-hidden className="pointer-events-none absolute -top-12 -right-12 size-36 rounded-full opacity-[0.12] blur-2xl" style={{ background: color }} />
                  <div className="relative flex-1 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <Link href={`/sample-room/tailors/${t.id}`} className="flex min-w-0 items-center gap-3">
                        <TailorAvatar name={t.name} color={color} size="lg" className={t.active ? "" : "grayscale"} />
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-ink-900 group-hover:text-brand">{t.name}</span>
                          <span className="block font-mono text-xs text-ink-500">{t.code}</span>
                        </span>
                      </Link>
                      {t.active ? (
                        <Badge tone="emerald" dot>
                          Active
                        </Badge>
                      ) : (
                        <Badge tone="slate">Inactive</Badge>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <GradeBadge grade={t.grade} />
                      <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold text-ink-600">{t.skill}</span>
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-3">
                      <div>
                        <dt className="text-[10.5px] font-bold tracking-wide text-ink-400 uppercase">Daily wage</dt>
                        <dd className="font-mono text-lg font-bold text-ink-900 tabular-nums">{formatMoney(t.dailyWage)}</dd>
                      </div>
                      <div>
                        <dt className="text-[10.5px] font-bold tracking-wide text-ink-400 uppercase">Joined</dt>
                        <dd className="mt-1 text-sm font-medium text-ink-700">{t.joinedOn ? formatDate(t.joinedOn) : "—"}</dd>
                      </div>
                    </dl>

                    <div className="mt-4 rounded-xl bg-ink-50/80 p-3 ring-1 ring-ink-100">
                      <p className="mb-2 flex items-center justify-between text-[10.5px] font-bold tracking-wide text-ink-400 uppercase">
                        Last 30 days
                        {worked && <VerdictBadge verdict={s.metrics.verdict} />}
                      </p>
                      {worked ? (
                        <div className="space-y-2.5">
                          <div>
                            <p className="mb-1 text-[11px] text-ink-500">Efficiency</p>
                            <EfficiencyBar value={s.metrics.efficiency} />
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-[11px] text-ink-500">
                            <div>
                              Coverage
                              <p className="font-mono text-[13px] font-semibold text-ink-900 tabular-nums">{s.metrics.wage ? formatPercent(s.metrics.coverage) : "—"}</p>
                            </div>
                            <div>
                              Pieces
                              <p className="font-mono text-[13px] font-semibold text-ink-900 tabular-nums">{formatNumber(s.metrics.pieces)}</p>
                            </div>
                            <div>
                              Gain / loss
                              <p className="text-[13px]">
                                <GainText value={s.metrics.gain} />
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-ink-500">No production logged in the last 30 days.</p>
                      )}
                    </div>
                  </div>

                  <footer className="relative flex items-center justify-between gap-2 border-t border-ink-100 bg-white/50 px-4 py-2.5">
                    <Link href={`/sample-room/tailors/${t.id}`} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
                      Profile <ArrowUpRight className="size-3.5" aria-hidden />
                    </Link>
                    {canManage && (
                      <div className="flex items-center gap-1.5">
                        <Dialog
                          title={`Edit ${t.name}`}
                          description={`${t.code} · grade, skill and wage`}
                          trigger={
                            <button type="button" className={buttonStyles("ghost", "xs")}>
                              <Pencil aria-hidden /> Edit
                            </button>
                          }
                        >
                          <TailorForm action={updateTailor.bind(null, t.id)} tailor={t} today={today} />
                        </Dialog>
                        <ActionButton
                          action={toggleTailorActive.bind(null, t.id)}
                          variant="ghost"
                          size="xs"
                          confirm={t.active ? `Deactivate ${t.name}? They leave the daily sheet; their history is kept.` : undefined}
                          className={t.active ? "hover:bg-rose-50 hover:text-rose-600" : "text-emerald-700 hover:bg-emerald-50"}
                        >
                          {t.active ? <PowerOff aria-hidden /> : <Power aria-hidden />}
                          {t.active ? "Deactivate" : "Activate"}
                        </ActionButton>
                      </div>
                    )}
                  </footer>
                </article>
              </StaggerItem>
            );
          })}
        </Stagger>
      )}

      {canManage && tailors.length > 0 && (
        <p className="mt-6 text-center text-xs text-ink-500">
          Tailors with production history cannot be deleted, only deactivated, so past wages and output stay on record.{" "}
          <ButtonLink href="/sample-room/production" variant="ghost" size="xs" className="ml-1 text-brand">
            Open today&apos;s sheet
          </ButtonLink>
        </p>
      )}
    </>
  );
}
