"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { animate, motion, useInView, useReducedMotion } from "motion/react";
import { formatDecimal, formatMoney, formatMoneyCompact, formatNumber, formatPercent } from "@/lib/format";

/** Fades / slides children in when they enter the viewport. */
export function Reveal({ children, delay = 0, className, y = 14 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Staggered grid / list: each direct child (wrapped in <StaggerItem>) animates in turn. */
export function Stagger({ children, className, gap = 0.06 }: { children: ReactNode; className?: string; gap?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : "hidden"}
      whileInView="show"
      viewport={{ once: true, margin: "-30px" }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap } } }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 14, scale: 0.98 },
        show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
      }}
    >
      {children}
    </motion.div>
  );
}

export type NumberFormat = "number" | "money" | "compact" | "percent" | "decimal";

function fmt(v: number, format: NumberFormat) {
  switch (format) {
    case "money":
      return formatMoney(v);
    case "compact":
      return formatMoneyCompact(v);
    case "percent":
      return formatPercent(v);
    case "decimal":
      return formatDecimal(v);
    default:
      return formatNumber(Math.round(v));
  }
}

/** Counts up to `value` when scrolled into view. Server-rendered with the final value (no layout shift). */
export function CountUp({ value, format = "number", className }: { value: number; format?: NumberFormat; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || !inView || reduce || !Number.isFinite(value) || value === 0) return;
    const controls = animate(0, value, {
      duration: 1.1,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        el.textContent = fmt(v, format);
      },
    });
    return () => controls.stop();
  }, [inView, value, format, reduce]);

  return (
    <span ref={ref} className={className}>
      {fmt(value, format)}
    </span>
  );
}
