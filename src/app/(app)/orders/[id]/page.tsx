import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Ban, Pencil, Plus, RotateCcw } from "lucide-react";
import { Types } from "mongoose";
import { setOrderCancelled } from "@/app/actions/orders";
import { ActivityFeed } from "@/components/activity-feed";
import { ConversionPanel } from "@/components/orders/conversion-panel";
import { BuyerTag, PriorityBadge, SampleStatusBadge, SampleTypeBadge } from "@/components/samples/badges";
import { SamplesTable } from "@/components/samples/samples-table";
import { ActionButton } from "@/components/ui/dialog";
import { Reveal } from "@/components/ui/motion";
import { ButtonLink, Card, CardHeader, EmptyState, KeyValue } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { requireUser } from "@/lib/dal";
import { GARMENT_LABEL, SAMPLE_STATUS_META } from "@/lib/domain";
import { cn, formatDate, formatDateShort, formatMoney, formatNumber } from "@/lib/format";
import { can } from "@/lib/roles";
import { getSettings } from "@/lib/server/core";
import { getToday, labourBySample, loadActivity, loadOrder, getNow } from "@/lib/server/data";

export const metadata: Metadata = { title: "Style" };

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const data = await loadOrder(id);
  if (!data) notFound();
  const { order, samples } = data;
  const [settings, labour, activity] = await Promise.all([getSettings(), labourBySample(samples.map((s) => s.id)), loadActivity({ order: new Types.ObjectId(id) }, 20)]);
  const today = getToday();
  const now = getNow();

  const material = samples.reduce((s, x) => s + x.materialCost, 0);
  const stitching = samples.reduce((s, x) => s + (labour.get(x.id)?.cost ?? 0), 0);
  const recovered = samples.reduce((s, x) => s + x.chargesRecovered, 0);
  const finalSample = samples.find((s) => s.id === order.conversion.finalSampleId);
  const canManage = can(user.role, "manageOrders");
  const canPlan = can(user.role, "manageSamples") && !order.cancelled;

  return (
    <>
      <section className="glass-card animate-fade-up relative mb-6 overflow-hidden p-6">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-violet-500/15 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-ink-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">{order.code}</span>
              <PriorityBadge priority={order.priority} />
              {order.cancelled && <span className="rounded-lg bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-200">Dropped</span>}
              {order.season && <span className="rounded-lg bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700">{order.season}</span>}
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink-900 md:text-3xl">{order.styleNo}</h1>
            <p className="mt-1 text-sm text-ink-600">
              {order.styleName} · {GARMENT_LABEL[order.garmentType]}
            </p>
            <Link href={`/buyers/${order.buyer.id}`} className="mt-2 inline-block hover:opacity-80">
              <BuyerTag buyer={order.buyer} />
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            {canPlan && (
              <ButtonLink href={`/samples/new?order=${order.id}`}>
                <Plus /> Plan sample
              </ButtonLink>
            )}
            {canManage && (
              <>
                <ButtonLink href={`/orders/${order.id}/edit`} variant="secondary">
                  <Pencil /> Edit
                </ButtonLink>
                <ActionButton
                  action={setOrderCancelled.bind(null, order.id, !order.cancelled)}
                  variant="ghost"
                  size="md"
                  confirm={order.cancelled ? undefined : "Drop this style? Its samples stay in history."}
                  successMessage={order.cancelled ? "Style reopened" : "Style dropped"}
                >
                  {order.cancelled ? <RotateCcw /> : <Ban />}
                  {order.cancelled ? "Reopen" : "Drop"}
                </ActionButton>
              </>
            )}
          </div>
        </div>
        <dl className="relative mt-6 grid grid-cols-2 gap-4 border-t border-ink-100 pt-5 sm:grid-cols-3 lg:grid-cols-6">
          <KeyValue label="Fabric">{order.fabric || "—"}</KeyValue>
          <KeyValue label="GSM">{order.gsm ?? "—"}</KeyValue>
          <KeyValue label="Colours">{order.colors.length ? order.colors.join(", ") : "—"}</KeyValue>
          <KeyValue label="Sizes">{order.sizeRange || "—"}</KeyValue>
          <KeyValue label="Expected bulk">{order.expectedQty ? `${formatNumber(order.expectedQty)} pcs` : "—"}</KeyValue>
          <KeyValue label="Target FOB">{order.targetPrice ? `${order.currency} ${order.targetPrice.toFixed(2)}` : "—"}</KeyValue>
          <KeyValue label="Enquiry">{formatDate(order.enquiryDate)}</KeyValue>
          <KeyValue label="Merchandiser">{order.merchandiserName ?? "—"}</KeyValue>
        </dl>
        {order.notes && <p className="relative mt-4 rounded-xl bg-ink-50/80 p-3 text-sm whitespace-pre-line text-ink-600">{order.notes}</p>}
      </section>

      {/* Sample journey */}
      <Reveal>
        <Card className="mb-6 p-5">
          <h2 className="text-[15px] font-bold text-ink-900">Sample journey</h2>
          <p className="text-xs text-ink-500">Development path from first proto to the final submission</p>
          {samples.length ? (
            <ol className="scroll-thin mt-5 flex items-stretch gap-2 overflow-x-auto pb-2">
              {samples.map((s, i) => {
                const meta = SAMPLE_STATUS_META[s.status];
                return (
                  <li key={s.id} className="flex items-center gap-2">
                    {i > 0 && <ArrowRight className="size-4 shrink-0 text-ink-300" aria-hidden />}
                    <Link
                      href={`/samples/${s.id}`}
                      className={cn("group block w-[200px] shrink-0 rounded-2xl border bg-white/80 p-3.5 transition-all hover:-translate-y-0.5 hover:shadow-lift", s.isFinal ? "border-violet-200" : "border-ink-200/70")}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-ink-900 group-hover:text-brand">{s.code}</span>
                        <span className={cn("size-2 rounded-full", TONE[meta.tone].dot)} aria-hidden />
                      </div>
                      <div className="mt-2">
                        <SampleTypeBadge type={s.type} round={s.round} isFinal={s.isFinal} />
                      </div>
                      <div className="mt-2">
                        <SampleStatusBadge status={s.status} />
                      </div>
                      <p className="mt-2 text-[11px] text-ink-500">
                        {s.actualDispatch ? `Sent ${formatDateShort(s.actualDispatch)}` : `Due ${formatDateShort(s.plannedDispatch)}`}
                        {s.feedback?.date ? ` · reply ${formatDateShort(s.feedback.date)}` : ""}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyState
              title="No samples planned yet"
              description="Plan the proto / counter sample to start development."
              action={
                canPlan ? (
                  <ButtonLink href={`/samples/new?order=${order.id}`}>
                    <Plus /> Plan first sample
                  </ButtonLink>
                ) : undefined
              }
            />
          )}
        </Card>
      </Reveal>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-6">
          {samples.length > 0 && (
            <Reveal>
              <Card>
                <CardHeader title="Samples" subtitle="Where each sample is right now" icon="Shirt" tone="blue" />
                <div className="mt-4">
                  <SamplesTable samples={[...samples].reverse()} showBuyer={false} showOrder={false} />
                </div>
              </Card>
            </Reveal>
          )}
          <Reveal>
            <Card className="p-5">
              <h2 className="mb-4 text-[15px] font-bold text-ink-900">Activity</h2>
              <ActivityFeed items={activity} now={now} />
            </Card>
          </Reveal>
        </div>

        <div className="space-y-6">
          <Reveal>
            <Card className="p-5">
              <h2 className="mb-4 text-[15px] font-bold text-ink-900">Bulk conversion</h2>
              <ConversionPanel
                orderId={order.id}
                conversion={order.conversion}
                windowDays={settings.conversionWindowDays}
                today={today}
                canManage={can(user.role, "manageConversion")}
                finalSampleCode={finalSample?.code ?? null}
              />
            </Card>
          </Reveal>
          {can(user.role, "viewCosts") && (
            <Reveal>
              <Card className="p-5">
                <h2 className="text-[15px] font-bold text-ink-900">Sampling cost</h2>
                <p className="text-xs text-ink-500">All samples of this style</p>
                <dl className="mt-4 space-y-2.5 text-sm">
                  {[
                    { label: "Materials & services", value: material },
                    { label: "Stitching labour", value: stitching },
                  ].map((r) => (
                    <div key={r.label} className="flex justify-between">
                      <dt className="text-ink-600">{r.label}</dt>
                      <dd className="font-mono font-semibold text-ink-900 tabular-nums">{formatMoney(r.value)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-ink-100 pt-2.5">
                    <dt className="font-semibold text-ink-800">Total spent</dt>
                    <dd className="font-mono font-bold text-ink-900 tabular-nums">{formatMoney(material + stitching)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ink-600">Charged to buyer</dt>
                    <dd className="font-mono font-semibold text-emerald-600 tabular-nums">−{formatMoney(recovered)}</dd>
                  </div>
                  <div className="flex justify-between rounded-xl bg-ink-50 px-3 py-2">
                    <dt className="font-bold text-ink-900">Net sampling cost</dt>
                    <dd className="font-mono font-bold text-ink-900 tabular-nums">{formatMoney(material + stitching - recovered)}</dd>
                  </div>
                </dl>
              </Card>
            </Reveal>
          )}
        </div>
      </div>
    </>
  );
}
