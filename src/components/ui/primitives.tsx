// Server-safe UI primitives (no hooks). Client-only pieces live in ./client.tsx.
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { ArrowUpRight, Inbox } from "lucide-react";
import type { Tone } from "@/lib/domain";
import { cn } from "@/lib/format";
import { Icon } from "./icon";
import { TONE } from "./tone";

/* ---------------------------------------------------------------- buttons */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success" | "soft" | "dark";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

export function buttonStyles(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(
    "relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-all duration-200",
    "focus-visible:outline-none focus-visible:ring-4 disabled:pointer-events-none disabled:opacity-55 active:scale-[0.97]",
    {
      xs: "h-7 rounded-lg px-2.5 text-xs [&_svg]:size-3.5",
      sm: "h-8.5 px-3 text-[13px] [&_svg]:size-4",
      md: "h-10 px-4 text-sm [&_svg]:size-4",
      lg: "h-12 px-6 text-[15px] [&_svg]:size-5",
    }[size],
    {
      primary:
        "shine bg-brand-gradient bg-[length:200%_100%] bg-left text-white shadow-[0_8px_20px_-8px_rgb(21_94_239/0.7)] hover:-translate-y-px hover:bg-right hover:shadow-[0_14px_28px_-10px_rgb(124_58_237/0.7)] focus-visible:ring-brand/25",
      secondary:
        "border border-white/80 bg-white/75 text-ink-800 shadow-card ring-1 ring-ink-200/70 backdrop-blur hover:-translate-y-px hover:bg-white hover:ring-ink-300 focus-visible:ring-brand/15",
      ghost: "text-ink-600 hover:bg-ink-100 hover:text-ink-900 focus-visible:ring-brand/15",
      danger:
        "shine bg-gradient-to-r from-rose-600 to-red-500 text-white shadow-[0_8px_20px_-8px_rgb(225_29_72/0.7)] hover:-translate-y-px hover:brightness-110 focus-visible:ring-rose-500/25",
      success:
        "shine bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-[0_8px_20px_-8px_rgb(5_150_105/0.7)] hover:-translate-y-px hover:brightness-110 focus-visible:ring-emerald-500/25",
      soft: "bg-brand/8 text-brand hover:bg-brand/14 focus-visible:ring-brand/15",
      dark: "bg-ink-900 text-white hover:bg-ink-800 focus-visible:ring-ink-500/25",
    }[variant],
    className,
  );
}

export function ButtonLink({ variant = "primary", size = "md", className, ...props }: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <Link className={buttonStyles(variant, size, className)} {...props} />;
}

/* ------------------------------------------------------------------ cards */

export function Card({ className, children, ...props }: ComponentProps<"div">) {
  return (
    <div className={cn("glass-card", className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  icon,
  tone = "blue",
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: string;
  tone?: Tone;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-5 pt-5", className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon && <IconTile name={icon} tone={tone} size="sm" />}
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-bold tracking-tight text-ink-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-ink-500">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

/** Colourful gradient icon tile. */
export function IconTile({ name, tone = "blue", size = "md", className }: { name: string; tone?: Tone; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center bg-gradient-to-br text-white shadow-lg ring-1 ring-white/30",
        TONE[tone].tile,
        { sm: "size-8 rounded-lg [&_svg]:size-4", md: "size-10 rounded-xl [&_svg]:size-5", lg: "size-12 rounded-2xl [&_svg]:size-6" }[size],
        className,
      )}
    >
      <Icon name={name} />
    </span>
  );
}

/* ----------------------------------------------------------------- badges */

export function Badge({
  tone = "slate",
  children,
  dot = false,
  pulse = false,
  className,
  title,
}: {
  tone?: Tone;
  children: ReactNode;
  dot?: boolean;
  pulse?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn("inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", TONE[tone].badge, className)}
    >
      {dot && (
        <span className="relative flex size-1.5 shrink-0">
          {pulse && <span className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-60", TONE[tone].dot)} />}
          <span className={cn("relative inline-flex size-1.5 rounded-full", TONE[tone].dot)} />
        </span>
      )}
      {children}
    </span>
  );
}

/* ----------------------------------------------------------- page header */

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  icon,
  tone = "blue",
  actions,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  icon?: string;
  tone?: Tone;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="animate-fade-up mb-5 flex flex-col gap-4 md:mb-6 md:flex-row md:items-end md:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        {icon && <IconTile name={icon} tone={tone} size="lg" className="hidden sm:inline-grid" />}
        <div className="min-w-0">
          {/* The phone top bar already names the portal, so the eyebrow only shows from md up. */}
          {eyebrow && <p className="mb-1 hidden text-[11px] font-bold tracking-[0.14em] text-brand uppercase md:block">{eyebrow}</p>}
          <h1 className="text-[23px] leading-tight font-extrabold tracking-tight text-balance text-ink-900 max-md:line-clamp-2 md:truncate md:text-[28px]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-500 md:mt-1 md:text-sm">{subtitle}</p>}
          {children}
        </div>
      </div>
      {actions && <div className="page-actions flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/* -------------------------------------------------------------- KPI tile */

export function StatTile({
  label,
  value,
  hint,
  icon,
  tone = "blue",
  href,
  trend,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: string;
  tone?: Tone;
  href?: string;
  trend?: { label: string; good: boolean } | null;
  className?: string;
}) {
  const body = (
    <>
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute -top-10 -right-10 size-32 rounded-full bg-gradient-to-br opacity-[0.13] blur-2xl transition-opacity duration-300 group-hover:opacity-25",
          TONE[tone].tile,
        )}
      />
      <div className="relative flex items-start justify-between gap-3">
        <p className="text-[11.5px] leading-snug font-semibold text-ink-500 sm:text-[12px]">{label}</p>
        <IconTile name={icon} tone={tone} size="sm" className="transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6" />
      </div>
      <div className="relative mt-1.5 font-mono text-[24px] leading-none font-bold tracking-tight text-ink-900 tabular-nums sm:mt-2 sm:text-[28px]">{value}</div>
      <div className="relative mt-2 flex min-h-5 items-center gap-2 text-[11.5px] text-ink-500 sm:text-xs">
        {trend && (
          <span
            className={cn("inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-bold", trend.good ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}
          >
            {trend.label}
          </span>
        )}
        {hint && <span className="truncate">{hint}</span>}
        {href && <ArrowUpRight className="ml-auto size-4 text-ink-300 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand" />}
      </div>
    </>
  );
  const cls = cn("glass-card group relative block h-full overflow-hidden p-3.5 sm:p-4", href && "hover-lift", className);
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/* --------------------------------------------------------------- progress */

export function ProgressBar({
  value,
  tone = "blue",
  className,
  striped = false,
  label,
}: {
  value: number; // 0..1
  tone?: Tone;
  className?: string;
  striped?: boolean;
  label?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-ink-100", className)}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-700 ease-out",
          TONE[tone].bar,
          striped &&
            "animate-stripes bg-[length:16px_16px] bg-[linear-gradient(135deg,rgb(255_255_255/0.3)_25%,transparent_25%,transparent_50%,rgb(255_255_255/0.3)_50%,rgb(255_255_255/0.3)_75%,transparent_75%)]",
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Ring gauge (0..1) with the value in the middle. */
export function RingGauge({ value, tone = "blue", size = 64, stroke = 7, children }: { value: number; tone?: Tone; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-ink-100" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          stroke={TONE[tone].hex}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(0.22,1,0.36,1)" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------ empty state */

export function EmptyState({ title, description, icon, action, className }: { title: string; description?: ReactNode; icon?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      <div className="relative mb-4">
        <div className="absolute inset-0 animate-pulse rounded-full bg-brand/10 blur-xl" />
        <div className="relative grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-white to-ink-100 text-ink-400 shadow-card ring-1 ring-ink-200 [&_svg]:size-6">
          {icon ?? <Inbox />}
        </div>
      </div>
      <p className="font-bold text-ink-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ table */

/**
 * `stack`: below md every row becomes a card of label/value pairs (`.table-stack` in globals.css).
 * Give each `Td` a `label`; unlabelled cells (the order or person, actions, empty states) take the full row.
 */
export function Table({ children, className, stack = false }: { children: ReactNode; className?: string; stack?: boolean }) {
  return (
    <div className={cn("scroll-thin overflow-x-auto", stack && "table-stack", className)}>
      <table className="w-full min-w-max border-separate border-spacing-0 text-sm">{children}</table>
    </div>
  );
}

export function Th({ children, className, align = "left" }: { children?: ReactNode; className?: string; align?: "left" | "right" | "center" }) {
  return (
    <th
      scope="col"
      className={cn(
        "sticky top-0 z-10 border-b border-ink-200/80 bg-ink-50/90 px-4 py-2.5 text-[11px] font-bold tracking-wider whitespace-nowrap text-ink-500 uppercase backdrop-blur",
        align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  className,
  align = "left",
  colSpan,
  label,
}: {
  children?: ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
  colSpan?: number;
  /** Column name shown above the value when a `stack` table turns into cards on phones. */
  label?: string;
}) {
  return (
    <td
      colSpan={colSpan}
      data-label={label}
      className={cn(
        "border-b border-ink-100 px-4 py-3 align-middle text-ink-700",
        align === "right" ? "text-right tabular-nums" : align === "center" ? "text-center" : "text-left",
        className,
      )}
    >
      {children}
    </td>
  );
}

export const trHover = "transition-colors hover:bg-brand/[0.035]";

/* --------------------------------------------------------- misc helpers */

/** Small colour square + label for a buyer (colour follows the entity). */
export function BuyerChip({ name, code, color, className }: { name: string; code?: string; color: string; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <span className="size-2.5 shrink-0 rounded-[3px] ring-2 ring-white" style={{ background: color }} aria-hidden />
      <span className="truncate font-medium text-ink-800">{name}</span>
      {code && <span className="font-mono text-[10px] text-ink-400">{code}</span>}
    </span>
  );
}

export function KeyValue({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[11px] font-semibold tracking-wide text-ink-400 uppercase">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-medium text-ink-800">{children}</dd>
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-[13px] font-bold tracking-wider text-ink-500 uppercase">{children}</h2>
      {action}
    </div>
  );
}

export function Avatar({ name, tone = "blue", size = "md" }: { name: string; tone?: Tone; size?: "sm" | "md" | "lg" }) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-bold text-white shadow-md ring-2 ring-white",
        TONE[tone].tile,
        { sm: "size-7 text-[10px]", md: "size-9 text-xs", lg: "size-12 text-sm" }[size],
      )}
      aria-hidden
    >
      {letters || "?"}
    </span>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn("h-px bg-gradient-to-r from-transparent via-ink-200 to-transparent", className)} />;
}
