import type { CSSProperties } from "react";
import { cn } from "@/lib/format";

/** Glossy orange-yellow ball that floats gently. Decorative only. */
export function Sphere({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <span
      aria-hidden
      className={cn("animate-float pointer-events-none absolute rounded-full", className)}
      style={{
        background: "radial-gradient(circle at 32% 28%, #fff6c4 0%, #ffd84d 16%, #ffa21f 50%, #ef5a2c 100%)",
        boxShadow: "inset -14px -18px 34px rgb(170 40 16 / 0.45), inset 8px 10px 20px rgb(255 255 255 / 0.35), 0 34px 60px -22px rgb(239 90 44 / 0.6)",
        ...style,
      }}
    />
  );
}

/**
 * Soft light that drifts slowly behind the page. It fades to transparent at its own edge,
 * so it never shows a cut-off line on any screen size.
 */
export function Glow({ color, className, style }: { color: string; className?: string; style?: CSSProperties }) {
  return (
    <span
      aria-hidden
      className={cn("animate-blob pointer-events-none absolute rounded-full", className)}
      style={{ background: `radial-gradient(closest-side, ${color}, transparent)`, ...style }}
    />
  );
}
