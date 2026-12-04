import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Types } from "mongoose";
import { CalendarDays, ClipboardPen, IndianRupee, Pencil, Phone, Power, PowerOff, Trash2 } from "lucide-react";
import { deleteTailor, toggleTailorActive, updateTailor } from "@/app/actions/tailors";
import { BarChartX, ChartFrame, DataTable } from "@/components/charts/charts";
import { STATUS, seriesColor } from "@/components/charts/palette";
import { EfficiencyBar, GainText, GradeBadge, TailorAvatar, VerdictBadge } from "@/components/sample-room/bits";
import { VERDICT_COLOR } from "@/components/sample-room/calc";
import { TailorForm } from "@/components/sample-room/tailor-form";
import { ActionButton, Dialog } from "@/components/ui/dialog";
import { CountUp, Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { Badge, BuyerChip, ButtonLink, Card, CardHeader, EmptyState, StatTile, Table, Td, Th, buttonStyles, trHover } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { ATTENDANCE_META } from "@/lib/domain";
import { addDaysISO, cn, formatDate, formatDecimal, formatMoney, formatNumber, formatPercent, formatWeekday } from "@/lib/format";
import { VERDICT_META, sumDays } from "@/lib/production";
import { can } from "@/lib/roles";
import { getSettings } from "@/lib/server/core";
import { getToday, loadProductionLogs } from "@/lib/server/data";
import { loadTailorsWithColors, money, ratio, tailorHasLogs, workingDays } from "@/lib/server/sample-room";
import { firstParam, isObjectId } from "@/lib/validations";

export const metadata: Metadata = { title: "Tailor profile" };

const RANGES = [30, 60, 90] as const;

export default async function TailorProfilePage({ params, searchParams }: PageProps<"/sample-room/tailors/[id]">) {
  const user = await requirePermission("viewProduction");
  const canManage = can(user.role, "manageProduction");
  const today = getToday();
  const { id } = await params;
  if (!isObjectId(id)) notFound();
  const sp = await searchParams;
  const daysParam = Number(firstParam(sp.days));
  const range = (RANGES as readonly number[]).includes(daysParam) ? daysParam : 30;
  const from = addDaysISO(today, -(range - 1));

  const [{ tailors, colors }, logs, settings, hasHistory] = await Promise.all([
    loadTailorsWithColors(),
    loadProductionLogs(from, today, { tailor: new Types.ObjectId(id) }),
    getSettings(),
    tailorHasLogs(id),
  ]);
  const tailor = tailors.find((t) => t.id === id);
  if (!tailor) notFound();
  const color = colors.get(id) ?? "#98a2b3";

  const m = sumDays(logs.map((l) => l.metrics));
  const daysPresent = logs.reduce((s, l) => s + (ATTENDANCE_META[l.attendance]?.factor ?? 0), 0);
  const absentDays = logs.filter((l) => l.attendance === "absent").length;
  const halfDays = logs.filter((l) => l.attendance === "half_day").length;
  const perDay = daysPresent > 0 ? m.pieces / daysPresent : 0;
  const verdictTone = VERDICT_META[m.verdict].tone;

  // Daily series (weekly-off days only when worked).
  const byDate = new Map(logs.map((l) => [l.date, l]));
  const days = workingDays(from, today, settings.weeklyOff, logs);
  const daily = days.map((d) => {
    const l = byDate.get(d);
    return {
      date: d,
      label: formatWeekday(d),
      pieces: l ? l.metrics.pieces : 0,
      coverage: l && l.metrics.wage > 0 ? ratio(l.metrics.coverage) : null,
      wage: l ? money(l.metrics.wage) : 0,
      output: l ? money(l.metrics.outputValue) : 0,
      color: l ? VERDICT_COLOR[l.metrics.verdict] : STATUS.neutral,
      attendance: l ? ATTENDANCE_META[l.attendance].label : "Not logged",
    };
  });

  // Samples worked on.
  const bySample = new Map<string, { id: string; code: string; styleNo: string; buyerName: string; buyerColorIndex: number; pieces: number; minutes: number; value: number; days: number }>();
  for (const l of logs)
    for (const x of l.lines) {
      const cur = bySample.get(x.sampleId) ?? { id: x.sampleId, code: x.sampleCode, styleNo: x.styleNo, buyerName: x.buyerName, buyerColorIndex: x.buyerColorIndex, pieces: 0, minutes: 0, value: 0, days: 0 };
      cur.pieces += x.pieces;
      cur.minutes += x.pieces * x.sam;
      cur.value += x.pieces * x.rate;
      cur.days += 1;
      bySample.set(x.sampleId, cur);
    }
  const samples = [...bySample.values()].sort((a, b) => b.minutes - a.minutes);
  const recent = [...logs].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      {/* Hero */}
      <section className="glass-card animate-fade-up relative mb-6 overflow-hidden p-5 sm:p-6">
        <span aria-hidden className="absolute inset-x-0 top-0 h-1.5" style={{ background: color }} />
        <span aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full opacity-[0.14] blur-3xl" style={{ background: color }} />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <TailorAvatar name={tailor.name} color={color} size="xl" className={tailor.active ? "" : "grayscale"} />
            <div className="min-w-0">
              <p className="mb-1 text-[11px] font-bold tracking-[0.14em] text-brand uppercase">
                <Link href="/sample-room/tailors" className="hover:underline">
                  Tailors
                </Link>{" "}
                · <span className="font-mono">{tailor.code}</span>
              </p>
              <h1 className="truncate text-2xl font-extrabold tracking-tight text-ink-900 md:text-[28px]">{tailor.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
                <GradeBadge grade={tailor.grade} />
                <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold text-ink-600">{tailor.skill}</span>
                {tailor.active ? (
                  <Badge tone="emerald" dot>
                    Active
                  </Badge>
                ) : (
                  <Badge tone="slate">Inactive</Badge>
                )}
              </div>
              <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-ink-600">
                <div className="flex items-center gap-1.5">
                  <IndianRupee className="size-3.5 text-ink-400" aria-hidden />
                  <dt className="sr-only">Daily wage</dt>
                  <dd>
                    <b className="font-mono text-ink-900 tabular-nums">{formatMoney(tailor.dailyWage)}</b> / day
                  </dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <CalendarDays className="size-3.5 text-ink-400" aria-hidden />
                  <dt className="sr-only">Joined</dt>
                  <dd>{tailor.joinedOn ? `Joined ${formatDate(tailor.joinedOn)}` : "Joining date not set"}</dd>
                </div>
                {tailor.phone && (
                  <div className="flex items-center gap-1.5">
                    <Phone className="size-3.5 text-ink-400" aria-hidden />
                    <dt className="sr-only">Phone</dt>
                    <dd>
                      <a href={`tel:${tailor.phone.replace(/\s+/g, "")}`} className="font-mono hover:text-brand">
                        {tailor.phone}
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:items-end">
            <nav className="flex rounded-xl bg-ink-100/80 p-1" aria-label="Period">
              {RANGES.map((r) => (
                <Link
                  key={r}
                  href={`/sample-room/tailors/${id}?days=${r}`}
                  scroll={false}
                  aria-current={r === range ? "page" : undefined}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-all",
                    r === range ? "bg-white text-ink-900 shadow-sm ring-1 ring-ink-200" : "text-ink-500 hover:text-ink-800",
                  )}
                >
                  {r} days
                </Link>
              ))}
            </nav>
            {canManage && (
              <div className="flex flex-wrap items-center gap-2">
                {tailor.active && (
                  <ButtonLink href="/sample-room/production" size="sm">
                    <ClipboardPen aria-hidden /> Log production
                  </ButtonLink>
                )}
                <Dialog
                  title={`Edit ${tailor.name}`}
                  description={`${tailor.code} · grade, skill and wage`}
                  trigger={
                    <button type="button" className={buttonStyles("secondary", "sm")}>
                      <Pencil aria-hidden /> Edit
                    </button>
                  }
                >
                  <TailorForm action={updateTailor.bind(null, tailor.id)} tailor={tailor} today={today} />
                </Dialog>
                <ActionButton
                  action={toggleTailorActive.bind(null, tailor.id)}
                  confirm={tailor.active ? `Deactivate ${tailor.name}? They leave the daily sheet; their history is kept.` : undefined}
                >
                  {tailor.active ? <PowerOff aria-hidden /> : <Power aria-hidden />}
                  {tailor.active ? "Deactivate" : "Activate"}
                </ActionButton>
                {!hasHistory && (
                  <ActionButton action={deleteTailor.bind(null, tailor.id)} variant="ghost" confirm={`Delete ${tailor.name} permanently? This cannot be undone.`} className="text-rose-600 hover:bg-rose-50">
                    <Trash2 aria-hidden /> Delete
                  </ActionButton>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* KPIs */}
      <Stagger className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StaggerItem>
          <StatTile
            label="Days present"
            icon="CalendarClock"
            tone="sky"
            value={<CountUp value={daysPresent} format="decimal" />}
            hint={`${halfDays} half · ${absentDays} absent`}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Pieces stitched" icon="Shirt" tone="blue" value={<CountUp value={m.pieces} />} hint={`${formatNumber(m.earnedMinutes)} std. minutes earned`} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Avg pieces / day" icon="Activity" tone="indigo" value={<CountUp value={perDay} format="decimal" />} hint="per day present" />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Efficiency"
            icon="Gauge"
            tone={m.availableMinutes ? (m.efficiency >= 0.9 ? "emerald" : m.efficiency >= 0.7 ? "amber" : "rose") : "slate"}
            value={<CountUp value={m.efficiency} format="percent" />}
            hint={`of ${formatNumber(m.availableMinutes)} available min`}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Wage earned" icon="IndianRupee" tone="violet" value={<CountUp value={m.wage} format="money" />} hint={m.pieces ? `${formatMoney(m.costPerPiece)} per piece` : "no pieces yet"} />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Output value" icon="PackageCheck" tone="teal" value={<CountUp value={m.outputValue} format="money" />} hint="pieces × stitch rate" />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Net gain / loss"
            icon="TrendingUp"
            tone={m.gain >= 0 ? "emerald" : "rose"}
            value={<CountUp value={m.gain} format="money" />}
            hint="output value − wage"
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label="Wage coverage"
            icon={m.verdict === "profit" ? "BadgeCheck" : m.verdict === "loss" ? "CircleX" : "Gauge"}
            tone={verdictTone}
            value={<CountUp value={m.coverage} format="percent" />}
            hint={VERDICT_META[m.verdict].label}
          />
        </StaggerItem>
      </Stagger>

      {logs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardPen />}
            title={`No production logged in the last ${range} days`}
            description={canManage ? "Log this tailor's attendance and pieces on the daily sheet to see their output, efficiency and wage coverage here." : "Once the sample-room in-charge logs this tailor's work, it shows up here."}
            action={canManage && tailor.active ? <ButtonLink href="/sample-room/production">Open the daily sheet</ButtonLink> : undefined}
          />
        </Card>
      ) : (
        <>
          <div className="mb-6 grid gap-4 xl:grid-cols-2">
            <Reveal>
              <ChartFrame
                title="Pieces per day"
                subtitle={`Last ${range} days · weekly off skipped unless worked`}
                className="h-full"
                table={
                  <DataTable
                    columns={[
                      { key: "label", label: "Day" },
                      { key: "attendance", label: "Attendance" },
                      { key: "pieces", label: "Pieces", format: "number" },
                    ]}
                    rows={daily}
                  />
                }
              >
                <BarChartX data={daily} xKey="label" series={[{ key: "pieces", label: "Pieces", color }]} format="number" />
              </ChartFrame>
            </Reveal>
            <Reveal delay={0.06}>
              <ChartFrame
                title="Wage coverage per day"
                subtitle="Output value ÷ day wage · the dashed line at 100% is where output pays the wage"
                className="h-full"
                legend={[
                  { label: "Profitable (≥ 100%)", color: VERDICT_COLOR.profit },
                  { label: "Marginal (85–99%)", color: VERDICT_COLOR.breakeven },
                  { label: "Loss (< 85%)", color: VERDICT_COLOR.loss },
                ]}
                table={
                  <DataTable
                    columns={[
                      { key: "label", label: "Day" },
                      { key: "wage", label: "Wage", format: "money" },
                      { key: "output", label: "Output", format: "money" },
                      { key: "coverage", label: "Coverage", format: "percent" },
                    ]}
                    rows={daily}
                  />
                }
              >
                <BarChartX
                  data={daily}
                  xKey="label"
                  series={[{ key: "coverage", label: "Coverage", color: VERDICT_COLOR.profit }]}
                  format="percent"
                  colorByRow="color"
                  target={{ value: 1, label: "100% = wage covered" }}
                />
              </ChartFrame>
            </Reveal>
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Reveal>
              <Card className="h-full overflow-hidden">
                <CardHeader title="Samples worked on" subtitle={`${samples.length} sample${samples.length === 1 ? "" : "s"} · by standard minutes`} icon="Shirt" tone="blue" />
                <div className="mt-4">
                  {samples.length === 0 ? (
                    <p className="px-5 pb-6 text-sm text-ink-500">Attendance logged, but no pieces against a sample yet.</p>
                  ) : (
                    <Table>
                      <thead>
                        <tr>
                          <Th>Sample</Th>
                          <Th>Buyer</Th>
                          <Th align="right">Pieces</Th>
                          <Th align="right">Minutes</Th>
                          <Th align="right">Value</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {samples.map((s) => (
                          <tr key={s.id} className={trHover}>
                            <Td>
                              <Link href={`/samples/${s.id}`} className="font-mono text-[13px] font-semibold text-brand hover:underline">
                                {s.code}
                              </Link>
                              <p className="text-[11px] text-ink-500">{s.styleNo || "—"}</p>
                            </Td>
                            <Td>
                              <BuyerChip name={s.buyerName || "—"} color={seriesColor(s.buyerColorIndex)} />
                            </Td>
                            <Td align="right" className="font-mono">
                              {formatNumber(s.pieces)}
                            </Td>
                            <Td align="right" className="font-mono">
                              {formatNumber(s.minutes)}
                            </Td>
                            <Td align="right" className="font-mono">
                              {formatMoney(s.value)}
                            </Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </div>
              </Card>
            </Reveal>

            <Reveal delay={0.06}>
              <Card className="h-full overflow-hidden">
                <CardHeader title="Daily log" subtitle={`${logs.length} day${logs.length === 1 ? "" : "s"} logged · newest first`} icon="History" tone="amber" />
                <div className="mt-4">
                  <Table className="max-h-[520px]">
                    <thead>
                      <tr>
                        <Th>Date</Th>
                        <Th>Attendance</Th>
                        <Th align="right">Hours</Th>
                        <Th align="right">Pieces</Th>
                        <Th>Efficiency</Th>
                        <Th align="right">Wage</Th>
                        <Th align="right">Output</Th>
                        <Th align="right">Gain / loss</Th>
                        <Th>Verdict</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.map((l) => (
                        <tr key={l.id} className={trHover}>
                          <Td className="whitespace-nowrap">
                            <span className="font-medium text-ink-800">{formatWeekday(l.date)}</span>
                            {l.lines.length > 0 && (
                              <p className="max-w-[180px] truncate text-[11px] text-ink-500" title={l.lines.map((x) => `${x.sampleCode} × ${x.pieces}`).join(", ")}>
                                {l.lines.map((x) => x.sampleCode).join(", ")}
                              </p>
                            )}
                          </Td>
                          <Td>
                            <Badge tone={ATTENDANCE_META[l.attendance].tone}>{ATTENDANCE_META[l.attendance].label}</Badge>
                          </Td>
                          <Td align="right" className="font-mono whitespace-nowrap">
                            {l.attendance === "absent" ? "—" : formatDecimal(l.hours * ATTENDANCE_META[l.attendance].factor)}
                            {l.overtimeHours > 0 && <span className="text-[11px] text-violet-600"> +{formatDecimal(l.overtimeHours)} OT</span>}
                          </Td>
                          <Td align="right" className="font-mono">
                            {formatNumber(l.metrics.pieces)}
                          </Td>
                          <Td>{l.attendance === "absent" ? <span className="text-ink-400">—</span> : <EfficiencyBar value={l.metrics.efficiency} />}</Td>
                          <Td align="right" className="font-mono">
                            {formatMoney(l.metrics.wage)}
                          </Td>
                          <Td align="right" className="font-mono">
                            {formatMoney(l.metrics.outputValue)}
                          </Td>
                          <Td align="right">
                            <GainText value={l.metrics.gain} className="text-[13px]" />
                          </Td>
                          <Td>
                            <VerdictBadge verdict={l.metrics.verdict} />
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              </Card>
            </Reveal>
          </div>

          <p className="mt-4 text-xs text-ink-500">
            Coverage = output value ÷ wage. {formatPercent(1)} or more means {tailor.name.split(" ")[0]}&apos;s stitched output is worth at least what was paid;{" "}
            {formatPercent(0.85)}–99% is marginal; below {formatPercent(0.85)} the output does not justify the wage.
          </p>
        </>
      )}
    </>
  );
}
