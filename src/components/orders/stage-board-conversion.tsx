"use client";

import type { ReactNode } from "react";
import { BadgeCheck, MessageSquareReply, RotateCcw, XCircle } from "lucide-react";
import { markConverted, markRejected, recordResponse, reopenConversion } from "@/app/actions/conversion";
import { ActionButton, Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, FormMessage, SubmitButton, TextField, TextareaField } from "@/components/ui/form";
import { buttonStyles, type ButtonSize } from "@/components/ui/primitives";
import { formatDate } from "@/lib/format";
import type { OrderView } from "@/lib/types";

type Props = { order: OrderView; today: string; size?: ButtonSize };

const tile = (cls: string, icon: ReactNode) => (
  <span className={`grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-lg [&_svg]:size-5 ${cls}`}>{icon}</span>
);

/** Merchandiser actions for the buyer-response stage: response, converted, rejected, reopen. */
export function ConversionActions({ order, today, size = "xs" }: Props) {
  const c = order.conversion;
  if (order.cancelled) return null;
  if (c.status === "converted" || c.status === "rejected") {
    return (
      <ActionButton
        action={() => reopenConversion(order.id)}
        confirm={`Reopen the bulk decision for ${order.code}? It goes back to ${c.response ? "response received" : "awaiting response"}.`}
        variant="ghost"
        size={size}
      >
        <RotateCcw /> Reopen decision
      </ActionButton>
    );
  }
  if (c.status !== "awaiting" && c.status !== "responded") return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Dialog
        title={c.status === "responded" ? "Update buyer response" : "Record buyer response"}
        description={`${order.code} · ${order.name} · ${order.buyer.name}`}
        icon={tile("from-violet-500 to-fuchsia-500", <MessageSquareReply />)}
        trigger={
          <button type="button" className={buttonStyles("secondary", size)}>
            <MessageSquareReply /> Response
          </button>
        }
      >
        <ResponseForm order={order} today={today} />
      </Dialog>
      <Dialog
        title="Converted to bulk order"
        description={`${order.code} · ${order.name} · ${order.buyer.name}`}
        icon={tile("from-emerald-500 to-teal-500", <BadgeCheck />)}
        trigger={
          <button type="button" className={buttonStyles("success", size)}>
            <BadgeCheck /> Converted
          </button>
        }
      >
        <ConvertedForm order={order} today={today} />
      </Dialog>
      <Dialog
        title="Buyer rejected"
        description={`${order.code} · ${order.name} · ${order.buyer.name}`}
        icon={tile("from-rose-500 to-red-500", <XCircle />)}
        trigger={
          <button type="button" className={buttonStyles("secondary", size, "text-rose-700 hover:border-rose-200 hover:bg-rose-50")}>
            <XCircle /> Rejected
          </button>
        }
      >
        <RejectedForm order={order} today={today} />
      </Dialog>
    </div>
  );
}

const minDate = (order: OrderView) => order.conversion.reachedAt ?? order.orderDate;

function Window({ order }: { order: OrderView }) {
  const c = order.conversion;
  return (
    <p className="rounded-xl bg-ink-50 px-3.5 py-2.5 text-[12.5px] text-ink-600">
      Reached order confirmation {c.reachedAt ? formatDate(c.reachedAt) : "—"}
      {c.dueAt && (
        <>
          {" "}
          · response window ends <b className="text-ink-800">{formatDate(c.dueAt)}</b>
        </>
      )}
    </p>
  );
}

function ResponseForm({ order, today }: { order: OrderView; today: string }) {
  const { close } = useDialog();
  return (
    <ActionForm action={recordResponse.bind(null, order.id)} onSuccess={close} className="space-y-4">
      <Window order={order} />
      <TextField name="date" type="date" label="Response received on" defaultValue={today} min={minDate(order)} max={today} required className="sm:w-48" />
      <TextareaField name="response" label="Buyer response" required rows={4} defaultValue={order.conversion.response} placeholder="e.g. Price revision requested to $4.20, decision expected after their range review…" />
      <FormMessage />
      <div className="flex justify-end border-t border-ink-100 pt-4">
        <SubmitButton pendingLabel="Saving…">
          <MessageSquareReply /> Save response
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function ConvertedForm({ order, today }: { order: OrderView; today: string }) {
  const { close } = useDialog();
  return (
    <ActionForm action={markConverted.bind(null, order.id)} onSuccess={close} className="space-y-4">
      <Window order={order} />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField name="date" type="date" label="Bulk order date" defaultValue={today} min={minDate(order)} max={today} required />
        <TextField name="poNumber" label="Bulk PO number" required placeholder="PO-24-1187" />
        <TextField name="poQty" type="number" inputMode="numeric" min={1} label="PO quantity (pcs)" placeholder="12000" />
      </div>
      <TextareaField name="remarks" label="Remarks (optional)" rows={2} placeholder="Delivery window, price agreed…" />
      <FormMessage />
      <div className="flex justify-end border-t border-ink-100 pt-4">
        <SubmitButton variant="success" pendingLabel="Saving…">
          <BadgeCheck /> Mark converted
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function RejectedForm({ order, today }: { order: OrderView; today: string }) {
  const { close } = useDialog();
  return (
    <ActionForm action={markRejected.bind(null, order.id)} onSuccess={close} className="space-y-4">
      <Window order={order} />
      <TextField name="date" type="date" label="Decision date" defaultValue={today} min={minDate(order)} max={today} required className="sm:w-48" />
      <TextareaField name="reason" label="Reason" required rows={3} placeholder="e.g. Price above target, style dropped from the range…" />
      <FormMessage />
      <div className="flex justify-end border-t border-ink-100 pt-4">
        <SubmitButton variant="danger" pendingLabel="Saving…">
          <XCircle /> Mark rejected
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
