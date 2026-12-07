"use client";

import { useEffect, useState, useTransition } from "react";
import { Mail, MailWarning, Send, UserRound } from "lucide-react";
import { Busy } from "@/components/ui/busy";
import { toast } from "sonner";
import { askMerchandiser, mailReady } from "@/app/actions/mail";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { controlClass } from "@/components/ui/form";
import { IconTile, buttonStyles, type ButtonSize, type ButtonVariant } from "@/components/ui/primitives";
import { cn } from "@/lib/format";

export type AskMerchandiserProps = {
  orderId: string;
  orderCode: string;
  orderName: string;
  /** Omit to ask about the sample order as a whole. */
  stageKey?: string;
  stageName?: string;
  merchandiserName: string | null;
  label?: string;
  size?: ButtonSize;
  variant?: ButtonVariant;
  className?: string;
};

const TEMPLATES = ["Why is this stage delayed?", "Please share an update", "When will this be completed?"];

/** MD / admin: email the responsible merchandiser about one sample order or stage. */
export function AskMerchandiserButton({ label = "Ask merchandiser", size = "sm", variant = "secondary", className, ...props }: AskMerchandiserProps) {
  const about = props.stageName ? `${props.orderCode} · ${props.stageName}` : props.orderCode;
  return (
    <Dialog
      title="Ask the merchandiser"
      description={about}
      icon={<IconTile name="MailQuestion" tone="rose" />}
      trigger={
        <button type="button" className={buttonStyles(variant, size, className)} title={`Email ${props.merchandiserName ?? "the merchandiser"} about ${about}`}>
          <Mail /> {label}
        </button>
      }
    >
      <AskForm {...props} />
    </Dialog>
  );
}

function AskForm({ orderId, orderCode, orderName, stageKey, stageName, merchandiserName }: Omit<AskMerchandiserProps, "label" | "size" | "variant" | "className">) {
  const { close } = useDialog();
  const [subject, setSubject] = useState(`[${orderCode}] ${orderName}${stageName ? ` · ${stageName}` : ""}: question`);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [ready, setReady] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    mailReady().then(
      (r) => live && setReady(r),
      () => live && setReady(null),
    );
    return () => {
      live = false;
    };
  }, []);

  const send = () => {
    setError(null);
    if (message.trim().length < 3) {
      setError("Write your question first");
      return;
    }
    start(async () => {
      const res = await askMerchandiser({ orderId, stageKey, subject: subject.trim(), message: message.trim() });
      if (!res.ok) {
        setError(res.message);
        toast.error(res.message);
        return;
      }
      if (res.emailed) toast.success(res.message);
      else toast.warning(res.message);
      close();
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-ink-50 to-white p-3 ring-1 ring-ink-100">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-50 text-indigo-600">
          <UserRound className="size-4.5" aria-hidden />
        </span>
        <div className="min-w-0 text-sm">
          <p className="text-[11px] font-semibold tracking-wide text-ink-400 uppercase">To</p>
          <p className="truncate font-semibold text-ink-900">{merchandiserName ?? "No merchandiser assigned"}</p>
          <p className="truncate text-xs text-ink-500">
            {orderCode} · {orderName}
            {stageName ? ` · ${stageName}` : ""}
          </p>
        </div>
      </div>

      {ready === false && (
        <div className="flex gap-2.5 rounded-xl bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900 ring-1 ring-amber-200">
          <MailWarning className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
          <p>
            <b>Email is not set up yet.</b> The admin has to add a Gmail address and App Password in <b>Admin → Gmail Follow-ups</b>. Until then your question still reaches{" "}
            {merchandiserName ?? "the merchandiser"} as an in-app notification, but no email goes out.
          </p>
        </div>
      )}

      <div>
        <label htmlFor="ask-subject" className="mb-1.5 block text-[13px] font-semibold text-ink-700">
          Subject
        </label>
        <input id="ask-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} className={controlClass(false, "h-10")} />
      </div>

      <div>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="ask-message" className="text-[13px] font-semibold text-ink-700">
            Your question
          </label>
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setMessage((m) => (m.trim() ? `${m.trim()}\n${t}` : t))}
                className="rounded-full bg-brand/8 px-2.5 py-1 text-[11px] font-semibold text-brand transition-colors hover:bg-brand/15"
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <textarea
          id="ask-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={5}
          maxLength={4000}
          placeholder="Ask about the delay, the next step or the expected date…"
          aria-invalid={!!error}
          className={controlClass(!!error, "py-2.5")}
        />
        {error ? (
          <p className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>
        ) : (
          <p className="mt-1.5 text-xs text-ink-400">
            The order and stage details (plan, actual dates, delays, last remark) are added to the email automatically. Replies come back to your email.
          </p>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-ink-100 pt-4">
        <button type="button" onClick={close} className={buttonStyles("ghost")}>
          Cancel
        </button>
        <button type="button" onClick={send} disabled={pending || !merchandiserName} className={cn(buttonStyles("primary"))}>
          {pending ? (
            <Busy eta={ready === false ? 2 : 6} label="Sending…" />
          ) : (
            <>
              <Send aria-hidden />
              {ready === false ? "Send in-app only" : "Send email"}
            </>
          )}
        </button>
      </div>
    </div>
  );
}
