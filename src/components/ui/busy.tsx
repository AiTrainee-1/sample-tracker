"use client";

// Waiting states for buttons that call the server: a ring that fills over the
// expected time with the seconds left, then spins ("almost done") if it runs over.
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/format";

/** Seconds left of an expected wait, counted from when the caller mounts. */
export function useCountdown(eta: number) {
  const [left, setLeft] = useState(eta);
  useEffect(() => {
    const start = performance.now();
    const id = window.setInterval(() => setLeft(Math.max(0, eta - (performance.now() - start) / 1000)), 100);
    return () => window.clearInterval(id);
  }, [eta]);
  return left;
}

function Ring({ left, eta, className, children }: { left: number; eta: number; className?: string; children?: ReactNode }) {
  const r = 7.25;
  const c = 2 * Math.PI * r;
  const over = left <= 0;
  return (
    <span className={cn("relative inline-grid shrink-0 place-items-center", className)}>
      <svg viewBox="0 0 18 18" className={cn("size-full", over && "animate-spin")} aria-hidden>
        <circle cx="9" cy="9" r={r} fill="none" stroke="currentColor" strokeOpacity="0.28" strokeWidth="2.25" />
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={over ? c * 0.72 : c * (left / eta)}
          transform="rotate(-90 9 9)"
          style={{ transition: "stroke-dashoffset 120ms linear" }}
        />
      </svg>
      {children}
    </span>
  );
}

/** Button content while busy: ring, label and the seconds left ("Sending… 4s"). */
export function Busy({ eta = 3, label }: { eta?: number; label: ReactNode }) {
  const left = useCountdown(eta);
  const over = left <= 0;
  return (
    <>
      <Ring left={left} eta={eta} className="size-4" />
      <span role="status" aria-live="polite">
        {label}
      </span>
      <span className="rounded-md bg-current/15 px-1.5 py-px font-mono text-[0.78em] leading-tight tabular-nums" aria-hidden>
        {over ? "…" : `${Math.ceil(left)}s`}
      </span>
    </>
  );
}

/** For round icon buttons: the ring with the seconds left inside it. */
export function BusyDot({ eta = 2, className }: { eta?: number; className?: string }) {
  const left = useCountdown(eta);
  return (
    <Ring left={left} eta={eta} className={cn("size-6", className)}>
      <span
        className="absolute inset-0 grid place-items-center font-mono text-[9.5px] font-bold tabular-nums"
        role="status"
        aria-label={left > 0 ? `About ${Math.ceil(left)} seconds` : "Almost done"}
      >
        {left > 0 ? Math.ceil(left) : ""}
      </span>
    </Ring>
  );
}
