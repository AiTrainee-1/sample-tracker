import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Ban, CalendarClock, Package, Pencil, RotateCcw, Trash2, Truck } from "lucide-react";
import { Types } from "mongoose";
import { deleteSample, setSampleCancelled } from "@/app/actions/samples";
import { ActivityFeed } from "@/components/activity-feed";
import { BuyerTag, DelayChip, LocationPill, PriorityBadge, SampleStatusBadge, SampleTypeBadge, StageHealthBadge } from "@/components/samples/badges";
import { AddCostButton, DispatchForm, FeedbackForm, RemoveCostButton, ReplanButton, StageActions } from "@/components/samples/sample-actions";
import { StageGantt, StageStepper } from "@/components/samples/stage-visuals";
import { ActionButton } from "@/components/ui/dialog";
import { Reveal } from "@/components/ui/motion";
import { ButtonLink, Card, KeyValue, RingGauge } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { requireUser } from "@/lib/dal";
import { COST_LABEL, GARMENT_LABEL } from "@/lib/domain";
import { cn, diffDays, formatDate, formatDateShort, formatMoney, formatNumber, formatRate, formatWeekday } from "@/lib/format";
import { can, canUpdateDepartment } from "@/lib/roles";
import { getToday, labourBySample, loadActivity, loadSample, getNow } from "@/lib/server/data";

export const metadata: Metadata = { title: "Sample" };

export default async function SamplePage({ params }: PageProps<"/samples/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const sample = await loadSample(id);
  if (!sample) notFound();
  const [labourMap, activity] = await Promise.all([labourBySample([sample.id]), loadActivity({ sample: new Types.ObjectId(id) }, 30)]);
  const today = getToday();
  const now = getNow();
  const labour = labourMap.get(sample.id) ?? { pieces: 0, minutes: 0, cost: 0, value: 0 };

  const live = ["planned", "in_progress", "on_hold"].includes(sample.status);
  const locked = sample.status === "cancelled";
  const dispatchStage = sample.stages.find((s) => s.key === "dispatch");
  const dIdx = sample.stages.findIndex((s) => s.key === "dispatch");
  const blockers = sample.stages.slice(0, Math.max(0, dIdx)).filter((s) => s.status !== "completed" && s.status !== "skipped").map((s) => s.name);
  const canDispatch = canUpdateDepartment(user.role, "dispatch") && dispatchStage && dispatchStage.status !== "completed" && !locked;
  const canFeedback = can(user.role, "recordFeedback") && sample.status === "submitted";
  const canManage = can(user.role, "manageSamples");
  const showCosts = can(user.role, "viewCosts");
  const totalCost = sample.materialCost + labour.cost;
  const slip = Math.max(sample.delayDays, sample.projectedSlipDays);
  const requiredGap = sample.requiredBy && (sample.actualDispatch ?? sample.projectedDispatch) ? diffDays(sample.requiredBy, (sample.actualDispatch ?? sample.projectedDispatch)!) : null;

  return (
    <>
      {/* Header */}
      <section className="glass-card animate-fade-up relative mb-6 overflow-hidden p-6">
        <div aria-hidden className={cn("pointer-events-none absolute -top-28 -right-20 size-80 rounded-full bg-gradient-to-br opacity-15 blur-3xl", TONE[sample.location.tone].tile)} />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-ink-900 px-2 py-0.5 font-mono text-[12px] font-bold text-white">{sample.code}</span>
              <SampleTypeBadge type={sample.type} round={sample.round} isFinal={sample.isFinal} />
              <SampleStatusBadge status={sample.status} />
              <PriorityBadge priority={sample.priority} />
              {sample.isDemo && <span className="rounded bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800 uppercase">Demo</span>}
            </div>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-ink-900 md:text-3xl">
              <Link href={`/orders/${sample.orderId}`} className="hover:text-brand">
                {sample.styleNo}
              </Link>
            </h1>
            <p className="mt-1 text-sm text-ink-600">
              {sample.styleName} · {GARMENT_LABEL[sample.garmentType]} · {formatNumber(sample.quantity)} pcs
              {sample.sizes && ` · ${sample.sizes}`}
              {sample.color && ` · ${sample.color}`}
            </p>
            <Link href={`/buyers/${sample.buyer.id}`} className="mt-2 inline-block hover:opacity-80">
              <BuyerTag buyer={sample.buyer} />
            </Link>
          </div>
          <div className="flex flex-col items-start gap-3 lg:items-end">
            <div className="rounded-2xl bg-white/80 p-3 pr-5 shadow-card ring-1 ring-ink-100">
              <p className="mb-1.5 text-[10px] font-bold tracking-[0.14em] text-ink-400 uppercase">Where is it now</p>
              <LocationPill location={sample.location} />
            </div>
            <div className="flex flex-wrap gap-2">
              {canManage && !locked && (
                <>
                  <ButtonLink href={`/samples/${sample.id}/edit`} variant="secondary">
                    <Pencil /> Edit
                  </ButtonLink>
                  {live && <ReplanButton sampleId={sample.id} today={today} />}
                </>
              )}
              {canManage && (live || locked) && (
                <ActionButton
                  action={setSampleCancelled.bind(null, sample.id, !locked)}
                  variant="ghost"
                  size="md"
                  confirm={locked ? undefined : "Cancel this sample? It stays in history."}
                  successMessage={locked ? "Sample restored" : "Sample cancelled"}
                >
                  {locked ? <RotateCcw /> : <Ban />}
                  {locked ? "Restore" : "Cancel"}
                </ActionButton>
              )}
              {canManage && (locked || sample.status === "planned") && (
                <ActionButton action={deleteSample.bind(null, sample.id)} variant="ghost" size="md" confirm={`Delete ${sample.code} permanently?`} className="text-rose-600 hover:bg-rose-50">
                  <Trash2 /> Delete
                </ActionButton>
              )}
            </div>
          </div>
        </div>

        {/* KPI strip */}
        <div className="relative mt-6 grid grid-cols-2 gap-3 border-t border-ink-100 pt-5 md:grid-cols-4 xl:grid-cols-5">
          <div className="flex items-center gap-3">
            <RingGauge value={sample.progress} tone={slip > 0 ? "rose" : "emerald"} size={56} stroke={6}>
              <span className="font-mono text-[12px] font-bold text-ink-900">{Math.round(sample.progress * 100)}%</span>
            </RingGauge>
            <div>
              <p className="text-[11px] font-semibold text-ink-400 uppercase">Progress</p>
              <p className="text-sm font-semibold text-ink-800">
                {sample.completedCount}/{sample.totalCount} stages
              </p>
            </div>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-ink-400 uppercase">Current stage</p>
            {sample.current ? (
              <>
                <p className="truncate text-sm font-semibold text-ink-800">{sample.current.name}</p>
                <StageHealthBadge health={sample.current.health} />
              </>
            ) : (
              <p className="text-sm font-semibold text-ink-800">{sample.status === "submitted" ? "Awaiting buyer" : "All stages closed"}</p>
            )}
          </div>
          <div>
            <p className="text-[11px] font-semibold text-ink-400 uppercase">Courier dispatch</p>
            {sample.actualDispatch ? (
              <p className="text-sm font-semibold text-ink-800">
                Sent {formatDate(sample.actualDispatch)}
                <span className="block text-[11px] font-medium text-ink-500">plan {formatDateShort(sample.plannedDispatch)}</span>
              </p>
            ) : (
              <p className="text-sm font-semibold text-ink-800">
                Plan {formatDateShort(sample.plannedDispatch)}
                {sample.projectedDispatch && sample.projectedDispatch !== sample.plannedDispatch && (
                  <span className="block text-[11px] font-medium text-rose-600">now expected {formatWeekday(sample.projectedDispatch)}</span>
                )}
              </p>
            )}
          </div>
          <div>
            <p className="text-[11px] font-semibold text-ink-400 uppercase">Schedule</p>
            <p className="mt-0.5">{live ? <DelayChip days={slip} /> : <span className="text-sm font-semibold text-ink-700">{sample.lateCompleted ? `${sample.lateCompleted} stages ran late` : "Delivered to plan"}</span>}</p>
            {requiredGap !== null && (
              <p className={cn("mt-0.5 text-[11px] font-medium", requiredGap > 0 ? "text-rose-600" : "text-emerald-600")}>
                Needed by {formatDateShort(sample.requiredBy)} {requiredGap > 0 ? `· ${requiredGap}d late` : "· OK"}
              </p>
            )}
          </div>
          {showCosts && (
            <div>
              <p className="text-[11px] font-semibold text-ink-400 uppercase">Cost so far</p>
              <p className="font-mono text-lg font-bold text-ink-900 tabular-nums">{formatMoney(totalCost)}</p>
              <p className="text-[11px] text-ink-500">{sample.quantity ? `${formatMoney(totalCost / sample.quantity)} / pc` : ""}</p>
            </div>
          )}
        </div>
      </section>

      {/* Stepper */}
      <Reveal>
        <Card className="mb-6 p-5">
          <StageStepper stages={sample.stages} />
        </Card>
      </Reveal>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-6">
          <Reveal>
            <Card className="p-5">
              <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-bold text-ink-900">Stage plan · planned vs actual</h2>
                  <p className="text-xs text-ink-500">Each department updates its own stage; late stages are hatched.</p>
                </div>
              </div>
              <StageGantt
                stages={sample.stages}
                today={today}
                actions={(s) => (
                  <StageActions
                    sampleId={sample.id}
                    stage={s}
                    today={today}
                    canAct={canUpdateDepartment(user.role, s.department)}
                    canOverride={can(user.role, "updateAnyStage")}
                    locked={locked}
                  />
                )}
              />
            </Card>
          </Reveal>

          <Reveal>
            <Card className="p-5">
              <h2 className="mb-4 text-[15px] font-bold text-ink-900">History</h2>
              <ActivityFeed items={activity} now={now} />
            </Card>
          </Reveal>
        </div>

        <div className="space-y-6">
          {/* Dispatch */}
          <Reveal>
            <Card className="p-5">
              <div className="mb-4 flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-lg shadow-orange-500/25">
                  <Truck className="size-4" />
                </span>
                <div>
                  <h2 className="text-[15px] font-bold text-ink-900">Courier dispatch</h2>
                  <p className="text-xs text-ink-500">{sample.isFinal ? "Final sample: starts the bulk-conversion clock" : "Send to buyer for approval"}</p>
                </div>
              </div>
              {sample.dispatch ? (
                <dl className="grid grid-cols-2 gap-3">
                  <KeyValue label="Sent on">{formatDate(sample.dispatch.date)}</KeyValue>
                  <KeyValue label="Courier">{sample.dispatch.courier}</KeyValue>
                  <KeyValue label="AWB">{sample.dispatch.awb || "—"}</KeyValue>
                  <KeyValue label="Pieces">{sample.dispatch.pieces ?? "—"}</KeyValue>
                </dl>
              ) : canDispatch ? (
                <DispatchForm sampleId={sample.id} today={today} quantity={sample.quantity} blockers={blockers} />
              ) : (
                <p className="flex items-center gap-2 rounded-xl bg-ink-50 p-3 text-sm text-ink-500">
                  <Package className="size-4" /> {locked ? "Sample cancelled." : `Planned for ${formatDate(sample.plannedDispatch)}.`}
                </p>
              )}
            </Card>
          </Reveal>

          {/* Feedback */}
          {(sample.feedback || sample.status === "submitted") && (
            <Reveal>
              <Card className="p-5">
                <h2 className="text-[15px] font-bold text-ink-900">Buyer feedback</h2>
                {sample.feedback ? (
                  <div className="mt-3 space-y-2">
                    <SampleStatusBadge status={sample.feedback.outcome} />
                    <p className="text-xs text-ink-500">
                      {formatDate(sample.feedback.date)} · recorded by {sample.feedback.byName || "—"}
                      {sample.dispatch?.date && sample.feedback.date ? ` · ${diffDays(sample.dispatch.date, sample.feedback.date)} days after dispatch` : ""}
                    </p>
                    {sample.feedback.comments && <p className="rounded-xl bg-ink-50 p-3 text-sm whitespace-pre-line text-ink-700">{sample.feedback.comments}</p>}
                  </div>
                ) : canFeedback ? (
                  <div className="mt-4">
                    <FeedbackForm sampleId={sample.id} today={today} minDate={sample.dispatch?.date ?? null} type={sample.type} />
                  </div>
                ) : (
                  <p className="mt-3 flex items-center gap-2 rounded-xl bg-violet-50 p-3 text-sm text-violet-700">
                    <CalendarClock className="size-4" /> Waiting for the buyer&apos;s comments.
                  </p>
                )}
              </Card>
            </Reveal>
          )}

          {/* Costs */}
          {showCosts && (
            <Reveal>
              <Card className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-[15px] font-bold text-ink-900">Sample cost</h2>
                    <p className="text-xs text-ink-500">Materials, services and stitching labour</p>
                  </div>
                  {can(user.role, "editCosts") && !locked && <AddCostButton sampleId={sample.id} today={today} />}
                </div>
                <ul className="divide-y divide-ink-100 text-sm">
                  {sample.costs.map((c) => (
                    <li key={c.id} className="flex items-center gap-2 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-ink-800">{COST_LABEL[c.category]}</p>
                        <p className="truncate text-[11px] text-ink-500">
                          {formatDateShort(c.date)}
                          {c.note && ` · ${c.note}`}
                          {c.byName && ` · ${c.byName}`}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-ink-900 tabular-nums">{formatMoney(c.amount)}</span>
                      {can(user.role, "editCosts") && <RemoveCostButton sampleId={sample.id} costId={c.id} />}
                    </li>
                  ))}
                  <li className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink-800">{COST_LABEL.stitching}</p>
                      <p className="text-[11px] text-ink-500">
                        {labour.pieces ? `${formatNumber(labour.pieces)} pcs · ${formatNumber(labour.minutes)} SAM min logged` : "From daily production log"}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-ink-900 tabular-nums">{formatMoney(labour.cost)}</span>
                  </li>
                </ul>
                <div className="mt-2 space-y-1.5 rounded-xl bg-ink-50 p-3 text-sm">
                  <div className="flex justify-between font-bold text-ink-900">
                    <span>Total</span>
                    <span className="font-mono tabular-nums">{formatMoney(totalCost)}</span>
                  </div>
                  {sample.chargesRecovered > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Charged to buyer</span>
                      <span className="font-mono tabular-nums">−{formatMoney(sample.chargesRecovered)}</span>
                    </div>
                  )}
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-ink-100 pt-4">
                  <KeyValue label="SAM / pc">{sample.sam} min</KeyValue>
                  <KeyValue label="Stitch rate">{formatRate(sample.stitchRate)} / pc</KeyValue>
                </dl>
              </Card>
            </Reveal>
          )}

          <Reveal>
            <Card className="p-5">
              <h2 className="mb-4 text-[15px] font-bold text-ink-900">Details</h2>
              <dl className="grid grid-cols-2 gap-4">
                <KeyValue label="Style code">
                  <Link href={`/orders/${sample.orderId}`} className="text-brand hover:underline">
                    {sample.orderCode}
                  </Link>
                </KeyValue>
                <KeyValue label="Merchandiser">{sample.merchandiserName ?? "—"}</KeyValue>
                <KeyValue label="Planned start">{formatDate(sample.plannedStart)}</KeyValue>
                <KeyValue label="Needed by">{sample.requiredBy ? formatDate(sample.requiredBy) : "—"}</KeyValue>
              </dl>
              {sample.notes && <p className="mt-4 rounded-xl bg-ink-50 p-3 text-sm whitespace-pre-line text-ink-600">{sample.notes}</p>}
            </Card>
          </Reveal>
        </div>
      </div>
    </>
  );
}
