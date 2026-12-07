"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/format";
import type { FormState } from "@/lib/validations";
import { Busy } from "./busy";
import { buttonStyles, type ButtonSize, type ButtonVariant } from "./primitives";

const DialogCtx = createContext<{ close: () => void }>({ close: () => {} });
export const useDialog = () => useContext(DialogCtx);

const subscribe = () => () => {};
function useMounted() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/** Modal dialog rendered in a portal (safe inside transformed / animated parents). */
export function Dialog({
  trigger,
  title,
  description,
  children,
  size = "md",
  icon,
}: {
  trigger: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  size?: "sm" | "md" | "lg";
  icon?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const mounted = useMounted();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <span className="contents" onClick={() => setOpen(true)}>
        {trigger}
      </span>
      {mounted &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true">
                <motion.div
                  className="absolute inset-0 bg-ink-950/45 backdrop-blur-sm"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setOpen(false)}
                />
                <motion.div
                  className={cn(
                    "relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-white/70 bg-white/95 p-6 shadow-popover backdrop-blur-xl sm:rounded-3xl",
                    { sm: "sm:max-w-sm", md: "sm:max-w-lg", lg: "sm:max-w-2xl" }[size],
                  )}
                  initial={{ opacity: 0, y: 30, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 20, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                >
                  <div className="mb-5 flex items-start gap-3">
                    {icon}
                    <div className="min-w-0 flex-1">
                      <h2 className="text-lg font-extrabold tracking-tight text-ink-900">{title}</h2>
                      {description && <p className="mt-0.5 text-sm text-ink-500">{description}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                      aria-label="Close"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <DialogCtx.Provider value={{ close: () => setOpen(false) }}>{children}</DialogCtx.Provider>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}

/**
 * Button that runs a Server Action (optionally after a confirm prompt), shows a
 * spinner, toasts the returned message and follows `redirectTo`.
 */
export function ActionButton({
  action,
  children,
  confirm,
  variant = "secondary",
  size = "sm",
  className,
  title,
  successMessage,
  eta = 3,
  pendingLabel = "Working…",
}: {
  action: () => Promise<FormState | void>;
  children: ReactNode;
  confirm?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  title?: string;
  successMessage?: string;
  /** Expected seconds of work, for the countdown shown while it runs. */
  eta?: number;
  pendingLabel?: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      title={title}
      disabled={pending}
      className={buttonStyles(variant, size, className)}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => {
          const res = await action();
          if (res && res.message) (res.ok ? toast.success : toast.error)(res.message);
          else if (successMessage) toast.success(successMessage);
          if (res?.redirectTo) router.push(res.redirectTo);
        });
      }}
    >
      {pending ? <Busy eta={eta} label={size === "xs" ? null : pendingLabel} /> : children}
    </button>
  );
}
