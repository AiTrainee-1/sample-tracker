"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, RotateCcw, Trash2 } from "lucide-react";
import { Busy } from "@/components/ui/busy";
import { toast } from "sonner";
import { cancelOrder, deleteOrder, reopenOrder } from "@/app/actions/orders";
import { ActionButton, Dialog, useDialog } from "@/components/ui/dialog";
import { controlClass } from "@/components/ui/form";
import { buttonStyles } from "@/components/ui/primitives";
import type { OrderView } from "@/lib/types";

/** Cancel / reopen / delete a sample order (merchandiser and admin). */
export function OrderManageActions({ order }: { order: OrderView }) {
  return (
    <>
      {order.cancelled ? (
        <ActionButton action={() => reopenOrder(order.id)} confirm={`Reopen ${order.code}? Its stages become active again.`} variant="secondary" size="sm">
          <RotateCcw /> Reopen order
        </ActionButton>
      ) : (
        <Dialog
          size="sm"
          title={`Cancel ${order.code}?`}
          description="The order stops appearing in work lists and follow-up emails. You can reopen it later."
          trigger={
            <button type="button" className={buttonStyles("secondary", "sm")}>
              <Ban /> Cancel order
            </button>
          }
        >
          <CancelForm id={order.id} />
        </Dialog>
      )}
      <ActionButton
        action={() => deleteOrder(order.id)}
        confirm={`Delete ${order.code} (${order.name}) permanently, with its stages and files? This cannot be undone.`}
        variant="ghost"
        size="sm"
        title="Delete sample order"
        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
      >
        <Trash2 /> Delete
      </ActionButton>
    </>
  );
}

function CancelForm({ id }: { id: string }) {
  const { close } = useDialog();
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await cancelOrder(id, reason.trim());
          if (res.ok) {
            toast.success(res.message ?? "Sample order cancelled");
            close();
            if (res.redirectTo) router.push(res.redirectTo);
          } else toast.error(res.message ?? "Could not cancel");
        });
      }}
    >
      <div>
        <label htmlFor="cancel-reason" className="mb-1.5 block text-[13px] font-semibold text-ink-700">
          Reason <span className="text-rose-500">*</span>
        </label>
        <textarea
          id="cancel-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          maxLength={500}
          required
          placeholder="e.g. Buyer dropped the style from the range"
          className={controlClass(false, "py-2.5")}
        />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={close} className={buttonStyles("ghost", "sm")}>
          Keep it
        </button>
        <button type="submit" disabled={pending || reason.trim().length < 3} className={buttonStyles("danger", "sm")}>
          {pending ? (
            <Busy eta={3} label="Cancelling…" />
          ) : (
            <>
              <Ban /> Cancel order
            </>
          )}
        </button>
      </div>
    </form>
  );
}
