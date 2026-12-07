"use client";

import type { ReactNode } from "react";
import { BadgeCheck, Hourglass, XCircle, type LucideIcon } from "lucide-react";
import { markConverted, markPending, markRejected } from "@/app/actions/conversion";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, FormMessage, SubmitButton, TextField, TextareaField } from "@/components/ui/form";
import { buttonStyles, type ButtonSize } from "@/components/ui/primitives";
import { isConversionPending } from "@/lib/domain";
import { cn, formatDate } from "@/lib/format";
import type { OrderView } from "@/lib/types";

type Props = { order: OrderView; today: string; size?: ButtonSize };
type Choice = "done" | "cancel" | "pending";

const tile = (cls: string, icon: ReactNode) => (
  <span className={`grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-lg [&_svg]:size-5 ${cls}`}>{icon}</span>
);

const AMBER_ON =
  "shine bg-gradient-to-r from-amber-500 to-orange-400 text-white shadow-[0_8px_20px_-8px_rgb(217_119_6/0.7)] hover:-translate-y-px hover:bg-transparent hover:text-white hover:brightness-110 focus-visible:ring-amber-500/25";

const CHOICES: Record<Choice, { label: string; icon: LucideIcon; hint: string; on: (size: ButtonSize) => string; off: string }> = {
  done: {
    label: "Done",
    icon: BadgeCheck,
    hint: "Converted into a bulk order",
    on: (size) => buttonStyles("success", size),
    off: "[&_svg]:text-emerald-600 hover:text-emerald-800",
  },
  cancel: {
    label: "Cancel",
    icon: XCircle,
    hint: "Not converted into a bulk order",
    on: (size) => buttonStyles("danger", size),
    off: "[&_svg]:text-rose-600 hover:text-rose-800",
  },
  pending: {
    label: "Pending",
    icon: Hourglass,
    hint: "Bulk decision not confirmed yet",
    on: (size) => buttonStyles("ghost", size, AMBER_ON),
    off: "[&_svg]:text-amber-600 hover:text-amber-800",
  },
};

const ORDER: Choice[] = ["done", "cancel", "pending"];

/** Phones: one even row of three; wider screens: inline with the other stage buttons. */
const GROUP = "grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center [&_svg]:shrink-0 max-sm:[&_button]:gap-1 max-sm:[&_button]:px-1.5";

function currentChoice(order: OrderView): Choice | null {
  const s = order.conversion.status;
  if (s === "converted") return "done";
  if (s === "rejected") return "cancel";
  if (isConversionPending(s)) return "pending";
  return null;
}

/**
 * Order Confirmation (bulk conversion): Done / Cancel / Pending. The current one is filled;
 * clicking any of them records it (or updates its details). Locked until the Costing Sheet is done.
 */
export function ConversionActions({ order, today, size = "xs" }: Props) {
  if (order.cancelled) return null;
  const current = currentChoice(order);

  if (!current) {
    return (
      <div className={GROUP} title="Opens when the Costing Sheet stage is done">
        {ORDER.map((k) => {
          const { label, icon: I } = CHOICES[k];
          return (
            <button key={k} type="button" disabled className={buttonStyles("secondary", size)} aria-label={`${label} (opens when the Costing Sheet stage is done)`}>
              <I /> {label}
            </button>
          );
        })}
      </div>
    );
  }

  const description = `${order.code} · ${order.name} · ${order.buyer.name}`;
  return (
    <div className={GROUP} role="group" aria-label="Bulk conversion status">
      {ORDER.map((k) => {
        const { label, icon: I, hint } = CHOICES[k];
        const on = k === current;
        const trigger = (
          <button
            type="button"
            title={on ? `Current status: ${hint}. Click to update.` : hint}
            className={on ? CHOICES[k].on(size) : buttonStyles("secondary", size, CHOICES[k].off)}
          >
            <I /> {label}
            {on && <span className="sr-only"> (current status)</span>}
          </button>
        );
        if (k === "done")
          return (
            <Dialog key={k} title="Done: converted to bulk order" description={description} icon={tile("from-emerald-500 to-teal-500", <BadgeCheck />)} trigger={trigger}>
              <DoneForm order={order} today={today} />
            </Dialog>
          );
        if (k === "cancel")
          return (
            <Dialog key={k} title="Cancel: not converted to bulk" description={description} icon={tile("from-rose-500 to-red-500", <XCircle />)} trigger={trigger}>
              <CancelForm order={order} today={today} />
            </Dialog>
          );
        return (
          <Dialog key={k} title="Pending: bulk decision not confirmed" description={description} icon={tile("from-amber-500 to-orange-500", <Hourglass />)} trigger={trigger}>
            <PendingForm order={order} today={today} from={current} />
          </Dialog>
        );
      })}
    </div>
  );
}

const minDate = (order: OrderView) => order.conversion.reachedAt ?? order.orderDate;

function Window({ order }: { order: OrderView }) {
  const c = order.conversion;
  return (
    <p className="rounded-xl bg-ink-50 px-3.5 py-2.5 text-[12.5px] text-ink-600">
      Reached Order Confirmation {c.reachedAt ? formatDate(c.reachedAt) : "—"}
      {c.dueAt && (
        <>
          {" "}
          · 45-day window ends <b className="text-ink-800">{formatDate(c.dueAt)}</b>
        </>
      )}
    </p>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return <div className="flex justify-end border-t border-ink-100 pt-4">{children}</div>;
}

function DoneForm({ order, today }: { order: OrderView; today: string }) {
  const { close } = useDialog();
  const c = order.conversion;
  const editing = c.status === "converted";
  return (
    <ActionForm action={markConverted.bind(null, order.id)} onSuccess={close} className="space-y-4">
      <Window order={order} />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField name="date" type="date" label="Bulk order date" defaultValue={editing ? (c.decidedAt ?? today) : today} min={minDate(order)} max={today} required />
        <TextField name="poNumber" label="Bulk PO number" required placeholder="PO-24-1187" defaultValue={c.poNumber} />
        <TextField name="poQty" type="number" inputMode="numeric" min={1} label="PO quantity (pcs)" placeholder="12000" defaultValue={c.poQty ? String(c.poQty) : ""} />
      </div>
      <TextareaField name="remarks" label="Remarks (optional)" rows={2} placeholder="Delivery window, price agreed…" />
      <FormMessage />
      <Footer>
        <SubmitButton variant="success" pendingLabel="Saving…">
          <BadgeCheck /> {editing ? "Update" : "Mark Done"}
        </SubmitButton>
      </Footer>
    </ActionForm>
  );
}

function CancelForm({ order, today }: { order: OrderView; today: string }) {
  const { close } = useDialog();
  const c = order.conversion;
  const editing = c.status === "rejected";
  return (
    <ActionForm action={markRejected.bind(null, order.id)} onSuccess={close} className="space-y-4">
      <Window order={order} />
      <TextField
        name="date"
        type="date"
        label="Decision date"
        defaultValue={editing ? (c.decidedAt ?? today) : today}
        min={minDate(order)}
        max={today}
        required
        className="sm:w-48"
      />
      <TextareaField
        name="reason"
        label="Why was it not converted?"
        required
        rows={3}
        defaultValue={c.reason}
        placeholder="e.g. Price above target, style dropped from the range…"
      />
      <FormMessage />
      <Footer>
        <SubmitButton variant="danger" pendingLabel="Saving…">
          <XCircle /> {editing ? "Update" : "Mark Cancelled"}
        </SubmitButton>
      </Footer>
    </ActionForm>
  );
}

function PendingForm({ order, today, from }: { order: OrderView; today: string; from: Choice }) {
  const { close } = useDialog();
  const c = order.conversion;
  const reopening = from !== "pending";
  return (
    <ActionForm action={markPending.bind(null, order.id)} onSuccess={close} className="space-y-4">
      {reopening ? (
        <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-[12.5px] text-amber-900 ring-1 ring-amber-200">
          This moves {order.code} from <b>{from === "done" ? "Done" : "Cancelled"}</b> back to <b>Pending</b>
          {from === "done" ? " and clears the bulk PO" : ""}. Its other stages can be updated again.
        </p>
      ) : (
        <Window order={order} />
      )}
      <TextField name="date" type="date" label="Update date" defaultValue={today} min={minDate(order)} max={today} required className="sm:w-48" />
      <TextareaField
        name="note"
        label={reopening ? "Why is it pending again?" : "Latest update"}
        required
        rows={3}
        defaultValue={reopening ? "" : c.response}
        placeholder="e.g. Buyer reviewing the price, decision expected after their range meeting…"
      />
      <FormMessage />
      <Footer>
        <SubmitButton variant="ghost" className={cn(AMBER_ON, "px-4")} pendingLabel="Saving…">
          <Hourglass /> {reopening ? "Move to Pending" : "Mark Pending"}
        </SubmitButton>
      </Footer>
    </ActionForm>
  );
}
