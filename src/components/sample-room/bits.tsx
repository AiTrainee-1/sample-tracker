// Sample-room presentation pieces. Server-safe (no hooks).
import Link from "next/link";
import type { ReactNode } from "react";
import type { SkillGrade, Tone } from "@/lib/domain";
import { cn, formatPercent, formatSignedMoney, initials } from "@/lib/format";
import { VERDICT_META, efficiencyTone, type Verdict } from "@/lib/production";
import { Badge } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";

export function VerdictBadge({ verdict, long = false, className }: { verdict: Verdict; long?: boolean; className?: string }) {
  const m = VERDICT_META[verdict];
  return (
    <Badge tone={m.tone} dot className={className} title={m.label}>
      {long ? m.label : m.short}
    </Badge>
  );
}

/** Round avatar in the tailor's stable chart colour. */
export function TailorAvatar({ name, color, size = "md", className }: { name: string; color: string; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-grid shrink-0 place-items-center rounded-full font-bold text-white shadow-md ring-2 ring-white",
        { sm: "size-7 text-[10px]", md: "size-10 text-xs", lg: "size-12 text-sm", xl: "size-16 text-lg" }[size],
        className,
      )}
      style={{ background: `linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 70%, #101828))` }}
    >
      {initials(name)}
    </span>
  );
}

const GRADE_TONE: Record<SkillGrade, Tone> = { A: "violet", B: "sky", C: "slate" };
const GRADE_HINT: Record<SkillGrade, string> = {
  A: "Grade A: all operations, complex styles",
  B: "Grade B: most operations",
  C: "Grade C: simple operations / trainee",
};

export function GradeBadge({ grade }: { grade: SkillGrade }) {
  return (
    <Badge tone={GRADE_TONE[grade]} title={GRADE_HINT[grade]}>
      Grade {grade}
    </Badge>
  );
}

/** "+₹1,200" in green / "−₹300" in red (sign + colour, never colour alone). */
export function GainText({ value, className }: { value: number; className?: string }) {
  const tone = value > 0.5 ? "text-emerald-600" : value < -0.5 ? "text-rose-600" : "text-ink-500";
  return <span className={cn("font-mono font-semibold tabular-nums", tone, className)}>{formatSignedMoney(value)}</span>;
}

/** Efficiency % with its tone and a thin bar (capped at 120%). */
export function EfficiencyBar({ value, className, showLabel = true }: { value: number; className?: string; showLabel?: boolean }) {
  const tone = efficiencyTone(value);
  return (
    <div className={cn("flex min-w-[110px] items-center gap-2", className)}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100" role="img" aria-label={`Efficiency ${formatPercent(value)}`}>
        <div className={cn("h-full rounded-full", TONE[tone].bar)} style={{ width: `${Math.max(2, Math.min(100, (value / 1.2) * 100))}%` }} />
      </div>
      {showLabel && <span className={cn("w-11 text-right font-mono text-[13px] font-semibold tabular-nums", TONE[tone].text)}>{formatPercent(value)}</span>}
    </div>
  );
}

/** Small label / value pair used inside cards. */
export function MiniStat({ label, value, className, children }: { label: string; value?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="text-[10.5px] font-bold tracking-wide text-ink-400 uppercase">{label}</p>
      <div className="mt-0.5 truncate font-mono text-sm font-semibold text-ink-900 tabular-nums">{value ?? children}</div>
    </div>
  );
}

/** Colourful quick-link tile. */
export function QuickLink({ href, title, description, icon, tone }: { href: string; title: string; description: string; icon: ReactNode; tone: Tone }) {
  return (
    <Link
      href={href}
      className="glass-card group relative flex items-center gap-4 overflow-hidden p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift"
    >
      <span aria-hidden className={cn("pointer-events-none absolute -right-8 -bottom-10 size-28 rounded-full bg-gradient-to-br opacity-15 blur-2xl transition-opacity group-hover:opacity-30", TONE[tone].tile)} />
      <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-lg [&_svg]:size-5", TONE[tone].tile)}>{icon}</span>
      <span className="min-w-0">
        <span className="block font-bold text-ink-900 group-hover:text-brand">{title}</span>
        <span className="block truncate text-xs text-ink-500">{description}</span>
      </span>
    </Link>
  );
}
