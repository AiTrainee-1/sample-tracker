// Greeting banner for the MD / admin overview (/md). Server component.
import Link from "next/link";
import { ArrowRight, CalendarDays } from "lucide-react";
import { cn, formatDate, formatWeekday } from "@/lib/format";

type Chip = { label: string; value: number; tone: "rose" | "violet" | "amber" | "emerald"; href?: string };

const CHIP_TONE: Record<Chip["tone"], string> = {
  rose: "bg-rose-500/15 text-rose-100 ring-rose-300/25",
  violet: "bg-violet-500/20 text-violet-100 ring-violet-300/25",
  amber: "bg-amber-400/15 text-amber-100 ring-amber-300/25",
  emerald: "bg-emerald-500/15 text-emerald-100 ring-emerald-300/25",
};
const DOT_TONE: Record<Chip["tone"], string> = {
  rose: "bg-rose-400",
  violet: "bg-violet-300",
  amber: "bg-amber-300",
  emerald: "bg-emerald-300",
};

export function MdHero({ greeting, firstName, today, chips }: { greeting: string; firstName: string; today: string; chips: Chip[] }) {
  return (
    <section className="animate-fade-up relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-[#1e1b4b] p-6 text-white shadow-lift md:p-8">
      <div aria-hidden className="pointer-events-none absolute -top-24 -left-16 size-72 rounded-full bg-sky-500/25 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-20 -bottom-28 size-80 rounded-full bg-violet-600/30 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute top-6 right-1/3 size-40 rounded-full bg-pink-500/10 blur-3xl" />

      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold tracking-[0.14em] text-sky-200 uppercase ring-1 ring-white/10">
            <CalendarDays className="size-3.5" aria-hidden />
            {formatWeekday(today)} · Executive overview
          </p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight md:text-4xl">
            {greeting},{" "}
            <span className="bg-gradient-to-r from-sky-300 via-indigo-200 to-violet-300 bg-clip-text text-transparent">{firstName}</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm text-slate-300">
            Where every sample order stands on {formatDate(today)}: stage progress, delays and bulk conversion at a glance.
          </p>
          {chips.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-2">
              {chips.map((c) => {
                const body = (
                  <>
                    <span className={cn("size-1.5 rounded-full", DOT_TONE[c.tone])} aria-hidden />
                    <span className="font-mono font-bold tabular-nums">{c.value}</span>
                    <span className="font-medium">{c.label}</span>
                  </>
                );
                const cls = cn("inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs ring-1 backdrop-blur transition-colors", CHIP_TONE[c.tone]);
                return (
                  <li key={c.label}>
                    {c.href ? (
                      <Link href={c.href} className={cn(cls, "hover:bg-white/20")}>
                        {body}
                      </Link>
                    ) : (
                      <span className={cls}>{body}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/md/tna"
            className="group inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-navy-900 shadow-lg shadow-black/20 transition-all hover:-translate-y-0.5"
          >
            TNA Sheet
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
          <Link
            href="/monitor"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20"
          >
            Monitor
          </Link>
          <Link
            href="/conversion"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20"
          >
            Bulk conversion
          </Link>
        </div>
      </div>
    </section>
  );
}
