"use client";

import { BadgeCheck, Clock3, RotateCcw, XCircle } from "lucide-react";
import { markOrderLost, recordBulkPO, reopenConversion, setFinalSubmission } from "@/app/actions/orders";
import { ConversionBadge } from "@/components/samples/badges";
import { ActionButton, Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton, TextField, TextareaField } from "@/components/ui/form";
import { RingGauge, buttonStyles } from "@/components/ui/primitives";
import { formatDate, formatMoneyCompact, formatNumber } from "@/lib/format";
import type { OrderConversionView } from "@/lib/types";

function PoForm({ orderId, today, minDate }: { orderId: string; today: string; minDate?: string | null }) {
  const { close } = useDialog();
  return (
    <ActionForm action={recordBulkPO.bind(null, orderId)} onSuccess={close} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="poNumber" label="Bulk PO number" required placeholder="PO-458812" autoFocus />
        <TextField name="poDate" label="PO date" type="date" required defaultValue={today} max={today} min={minDate ?? undefined} />
        <TextField name="poQty" label="PO quantity (pcs)" type="number" inputMode="numeric" placeholder="6000" />
        <TextField name="poValueInr" label="PO value (₹)" type="number" inputMode="decimal" placeholder="1850000" hint="Used for sampling ROI" />
      </div>
      <TextareaField name="remarks" label="Remarks" rows={2} placeholder="Delivery window, colours confirmed…" />
      <div className="flex justify-end">
        <SubmitButton variant="success" pendingLabel="Saving…">
          <BadgeCheck /> Record bulk order
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function LostForm({ orderId }: { orderId: string }) {
  const { close } = useDialog();
  return (
    <ActionForm action={markOrderLost.bind(null, orderId)} onSuccess={close} className="space-y-4">
      <TextareaField name="lostReason" label="Why didn't it convert?" required rows={3} placeholder="Price above target, buyer dropped the programme, moved to another vendor…" />
      <div className="flex justify-end">
        <SubmitButton variant="danger" pendingLabel="Saving…">
          <XCircle /> Mark as lost
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function ClockForm({ orderId, today }: { orderId: string; today: string }) {
  const { close } = useDialog();
  return (
    <ActionForm action={setFinalSubmission.bind(null, orderId)} onSuccess={close} className="space-y-4">
      <TextField name="finalSubmittedAt" label="Final sample submitted on" type="date" required defaultValue={today} max={today} hint="Use this only when the final sample was sent outside the system." />
      <div className="flex justify-end">
        <SubmitButton pendingLabel="Saving…">
          <Clock3 /> Start clock
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

export function ConversionPanel({
  orderId,
  conversion,
  windowDays,
  today,
  canManage,
  finalSampleCode,
}: {
  orderId: string;
  conversion: OrderConversionView;
  windowDays: number;
  today: string;
  canManage: boolean;
  finalSampleCode: string | null;
}) {
  const c = conversion;
  const running = c.bucket === "in_window" || c.bucket === "overdue";
  const used = running && c.elapsedDays !== null ? Math.min(1, c.elapsedDays / windowDays) : c.status === "converted" ? 1 : 0;
  const tone = c.bucket === "overdue" ? "rose" : c.bucket === "in_window" ? ((c.daysLeft ?? 0) < 10 ? "amber" : "sky") : c.status === "converted" ? "emerald" : "slate";

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <RingGauge value={used} tone={tone} size={92} stroke={9}>
          <div>
            <p className="font-mono text-xl leading-none font-bold text-ink-900 tabular-nums">
              {c.bucket === "in_window" ? c.daysLeft : c.bucket === "overdue" ? `+${-(c.daysLeft ?? 0)}` : c.elapsedDays ?? "—"}
            </p>
            <p className="mt-0.5 text-[10px] font-semibold text-ink-500">{c.bucket === "in_window" ? "days left" : c.bucket === "overdue" ? "days over" : "days"}</p>
          </div>
        </RingGauge>
        <div className="min-w-0 space-y-1.5">
          <ConversionBadge bucket={c.bucket} />
          <p className="text-xs text-ink-500">
            {c.finalSubmittedAt ? (
              <>
                Final sample {finalSampleCode ? <b className="text-ink-700">{finalSampleCode}</b> : ""} sent <b className="text-ink-700">{formatDate(c.finalSubmittedAt)}</b>
                <br />
                {windowDays}-day window {c.dueAt && <>ends <b className="text-ink-700">{formatDate(c.dueAt)}</b></>}
              </>
            ) : (
              <>The {windowDays}-day clock starts when a sample marked “final” is dispatched.</>
            )}
          </p>
        </div>
      </div>

      {c.status === "converted" && (
        <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-emerald-50/70 p-4 ring-1 ring-emerald-100">
          <div>
            <dt className="text-[11px] font-semibold text-emerald-700/70 uppercase">Bulk PO</dt>
            <dd className="font-mono text-sm font-bold text-emerald-800">{c.poNumber}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-emerald-700/70 uppercase">PO date</dt>
            <dd className="text-sm font-semibold text-emerald-800">{formatDate(c.poDate)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-emerald-700/70 uppercase">Quantity</dt>
            <dd className="font-mono text-sm font-bold text-emerald-800">{c.poQty ? `${formatNumber(c.poQty)} pcs` : "—"}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-emerald-700/70 uppercase">Value</dt>
            <dd className="font-mono text-sm font-bold text-emerald-800">{c.poValueInr ? formatMoneyCompact(c.poValueInr) : "—"}</dd>
          </div>
          {c.remarks && <p className="col-span-2 text-xs text-emerald-800/80">{c.remarks}</p>}
        </dl>
      )}
      {c.status === "lost" && <p className="rounded-2xl bg-ink-50 p-4 text-sm text-ink-600 ring-1 ring-ink-100">Not converted: {c.lostReason}</p>}

      {canManage && (
        <div className="flex flex-wrap gap-2">
          {c.status === "open" && (
            <>
              <Dialog
                title="Record bulk order"
                description="The buyer placed a bulk PO for this style."
                trigger={
                  <button type="button" className={buttonStyles("success", "sm")}>
                    <BadgeCheck /> Bulk PO received
                  </button>
                }
              >
                <PoForm orderId={orderId} today={today} minDate={c.finalSubmittedAt} />
              </Dialog>
              <Dialog
                title="Mark as not converted"
                trigger={
                  <button type="button" className={buttonStyles("secondary", "sm")}>
                    <XCircle /> Lost
                  </button>
                }
              >
                <LostForm orderId={orderId} />
              </Dialog>
              {!c.finalSubmittedAt && (
                <Dialog
                  title="Start the conversion clock"
                  trigger={
                    <button type="button" className={buttonStyles("ghost", "sm")}>
                      <Clock3 /> Set submission date
                    </button>
                  }
                >
                  <ClockForm orderId={orderId} today={today} />
                </Dialog>
              )}
            </>
          )}
          {c.status !== "open" && (
            <ActionButton action={reopenConversion.bind(null, orderId)} confirm="Reopen the bulk-conversion decision for this style?" variant="ghost" successMessage="Conversion reopened">
              <RotateCcw /> Reopen decision
            </ActionButton>
          )}
        </div>
      )}
    </div>
  );
}
