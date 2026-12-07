"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import type { Tone } from "@/lib/domain";
import { cn } from "@/lib/format";
import { Icon } from "@/components/ui/icon";
import { IconTile, buttonStyles } from "@/components/ui/primitives";

const PHONE = "(max-width: 767.98px)";

/**
 * A page-header button that opens secondary order information (details, activity) in a panel:
 * slides in from the right on larger screens, rises as a sheet on phones. Keeps the page itself
 * focused on the stages.
 */
export function OrderPanel({
  label,
  icon,
  tone = "blue",
  title,
  subtitle,
  count,
  children,
}: {
  label: string;
  icon: string;
  tone?: Tone;
  title: string;
  subtitle?: string;
  count?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const show = () => {
    setSheet(matchMedia(PHONE).matches);
    setOpen(true);
  };

  return (
    <>
      <button type="button" onClick={show} aria-haspopup="dialog" aria-expanded={open} className={buttonStyles("secondary", "sm")}>
        <Icon name={icon} />
        {label}
        {count !== undefined && count > 0 && (
          <span className="rounded-full bg-ink-900/[0.06] px-1.5 font-mono text-[10.5px] leading-[18px] text-ink-600 tabular-nums">{count}</span>
        )}
      </button>
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div className="fixed inset-0 z-[60]">
                <motion.div
                  className="absolute inset-0 bg-ink-950/40 backdrop-blur-[3px]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setOpen(false)}
                />
                <motion.section
                  role="dialog"
                  aria-modal="true"
                  aria-label={title}
                  className={cn(
                    "absolute flex flex-col bg-white/95 shadow-[0_24px_70px_-20px_rgb(16_24_40/0.5)] ring-1 ring-ink-900/5 backdrop-blur-xl",
                    sheet
                      ? "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-[28px] pb-[env(safe-area-inset-bottom)]"
                      : "inset-y-3 right-3 w-[min(460px,calc(100vw-1.5rem))] rounded-[26px]",
                  )}
                  initial={sheet ? { y: "100%" } : { x: "105%" }}
                  animate={sheet ? { y: 0 } : { x: 0 }}
                  exit={sheet ? { y: "100%" } : { x: "105%" }}
                  transition={{ type: "spring", stiffness: 380, damping: 38 }}
                >
                  {sheet && <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-ink-200" aria-hidden />}
                  <header className="flex shrink-0 items-start gap-3 border-b border-ink-100 px-5 pt-4 pb-4">
                    <IconTile name={icon} tone={tone} size="sm" />
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[16px] font-extrabold tracking-tight text-ink-900">{title}</h2>
                      {subtitle && <p className="mt-0.5 text-xs text-ink-500">{subtitle}</p>}
                    </div>
                    <button
                      type="button"
                      autoFocus
                      onClick={() => setOpen(false)}
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-ink-100 text-ink-500 transition-colors hover:bg-ink-200 hover:text-ink-800"
                      aria-label="Close"
                    >
                      <X className="size-4" />
                    </button>
                  </header>
                  <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-6">{children}</div>
                </motion.section>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
