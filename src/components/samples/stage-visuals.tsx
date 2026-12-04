// Stage progress visuals. Server-safe (no hooks).
import type { ReactNode } from "react";
import { DEPARTMENTS } from "@/lib/domain";
import { cn, dayNumber, formatDateShort } from "@/lib/format";
import { STAGE_HEALTH_META, type StageHealth } from "@/lib/tna";
import type { StageView } from "@/lib/types";
import { Icon } from "@/components/ui/icon";
import { TONE } from "@/components/ui/tone";

const SEGMENT: Record<StageHealth, string> = {
  upcoming: "bg-ink-200",
  ready: "bg-sky-300",
  in_progress: "bg-blue-500 animate-pulse",
  due_today: "bg-amber-400 animate-pulse",
  overdue: "bg-rose-500 animate-pulse",
  on_hold: "bg-orange-400 hatch",
  done_early: "bg-teal-500",
  done_on_time: "bg-emerald-500",
  done_late: "bg-rose-400 hatch",
  skipped: "bg-ink-100 ring-1 ring-inset ring-ink-200",
};

/** Compact segmented strip: one segment per stage, coloured by health (with a title per segment). */
export function StageStrip({ stages, className }: { stages: StageView[]; className?: string }) {
  return (
    <div className={cn("flex h-2 w-full gap-[2px]", className)} role="img" aria-label={`${stages.filter((s) => s.status === "completed" || s.status === "skipped").length} of ${stages.length} stages done`}>
      {stages.map((s) => (
        <span
          key={s.id}
          title={`${s.name}: ${STAGE_HEALTH_META[s.health].label}`}
          className={cn("h-full flex-1 rounded-[2px] first:rounded-l-full last:rounded-r-full", SEGMENT[s.health])}
        />
      ))}
    </div>
  );
}

/** Horizontal stepper with department icons (sample header). */
export function StageStepper({ stages }: { stages: StageView[] }) {
  return (
    <ol className="scroll-thin flex items-start gap-0 overflow-x-auto pb-2">
      {stages.map((s, i) => {
        const meta = STAGE_HEALTH_META[s.health];
        const done = s.status === "completed";
        const skipped = s.status === "skipped";
        const open = !done && !skipped;
        const current = open && stages.slice(0, i).every((p) => p.status === "completed" || p.status === "skipped");
        return (
          <li key={s.id} className="flex min-w-[92px] flex-1 flex-col items-center text-center">
            <div className="flex w-full items-center">
              <span className={cn("h-0.5 flex-1", i === 0 ? "bg-transparent" : done || skipped || current ? "bg-gradient-to-r from-emerald-400 to-emerald-500" : "bg-ink-200")} />
              <span
                className={cn(
                  "relative grid size-9 shrink-0 place-items-center rounded-full ring-4 ring-white transition-transform [&_svg]:size-4",
                  done && s.delayDays > 0 && "bg-gradient-to-br from-rose-400 to-rose-500 text-white shadow-md shadow-rose-500/30",
                  done && s.delayDays <= 0 && "bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-md shadow-emerald-500/30",
                  skipped && "bg-ink-100 text-ink-400",
                  current && cn("scale-110 bg-gradient-to-br text-white shadow-lg", TONE[meta.tone].tile),
                  open && !current && "bg-white text-ink-400 ring-ink-100",
                )}
                title={`${s.name}: ${meta.label}`}
              >
                {current && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-30", TONE[meta.tone].dot)} />}
                <Icon name={DEPARTMENTS[s.department].icon} />
              </span>
              <span className={cn("h-0.5 flex-1", i === stages.length - 1 ? "bg-transparent" : done || skipped ? "bg-emerald-400" : "bg-ink-200")} />
            </div>
            <p className={cn("mt-2 line-clamp-2 px-1 text-[11px] leading-tight font-semibold", current ? "text-ink-900" : skipped ? "text-ink-400 line-through" : "text-ink-600")}>{s.name}</p>
            <p className={cn("mt-0.5 text-[10px] font-medium", TONE[meta.tone].text)}>{done ? formatDateShort(s.actualEnd) : skipped ? "Skipped" : meta.label}</p>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Planned-vs-actual Gantt: a light bar for the plan, a solid bar for what
 * actually happened (or the projection for open stages), and a today line.
 * `actions` renders per-stage controls in the right column.
 */
export function StageGantt({ stages, today, actions }: { stages: StageView[]; today: string; actions?: (s: StageView) => ReactNode }) {
  const dates = stages.flatMap((s) => [s.plannedStart, s.plannedEnd, s.actualStart, s.actualEnd, s.projectedEnd].filter(Boolean) as string[]);
  dates.push(today);
  const min = Math.min(...dates.map(dayNumber));
  const max = Math.max(...dates.map(dayNumber)) + 1;
  const span = Math.max(1, max - min);
  const pos = (d: string) => ((dayNumber(d) - min) / span) * 100;
  const width = (a: string, b: string) => Math.max(1.2, ((dayNumber(b) - dayNumber(a) + 1) / span) * 100);
  const todayPos = pos(today);

  return (
    <div className="divide-y divide-ink-100">
      {stages.map((s) => {
        const meta = STAGE_HEALTH_META[s.health];
        const dep = DEPARTMENTS[s.department];
        const open = s.status !== "completed" && s.status !== "skipped";
        const aStart = s.actualStart ?? (open ? s.projectedStart : null);
        const aEnd = s.status === "completed" ? s.actualEnd : open && s.actualStart ? (s.projectedEnd > today ? s.projectedEnd : today) : null;
        return (
          <div key={s.id} className="group grid grid-cols-1 gap-3 py-3 transition-colors hover:bg-brand/[0.025] md:grid-cols-[220px_1fr_auto] md:items-center">
            <div className="flex min-w-0 items-center gap-3">
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg ring-1 [&_svg]:size-4", TONE[dep.tone].soft)}>
                <Icon name={dep.icon} />
              </span>
              <div className="min-w-0">
                <p className={cn("truncate text-[13px] font-semibold", s.status === "skipped" ? "text-ink-400 line-through" : "text-ink-800")}>{s.name}</p>
                <p className="truncate text-[11px] text-ink-500">
                  {dep.label}
                  {s.updatedByName ? ` · ${s.updatedByName}` : ""}
                </p>
              </div>
            </div>

            <div className="min-w-0">
              <div className="relative h-7 rounded-lg bg-ink-50/80">
                {/* today line */}
                <span className="absolute top-0 bottom-0 z-10 w-px bg-brand/60" style={{ left: `${todayPos}%` }} aria-hidden />
                {/* planned */}
                <span
                  className="absolute top-1 h-2 rounded-full border border-ink-300 bg-white"
                  style={{ left: `${pos(s.plannedStart)}%`, width: `${width(s.plannedStart, s.plannedEnd)}%` }}
                  title={`Planned ${formatDateShort(s.plannedStart)} → ${formatDateShort(s.plannedEnd)}`}
                />
                {/* actual / projected */}
                {aStart && aEnd && s.status !== "skipped" && (
                  <span
                    className={cn(
                      "absolute bottom-1 h-2.5 rounded-full",
                      s.status === "completed" ? (s.delayDays > 0 ? "bg-rose-400 hatch" : "bg-emerald-500") : cn(TONE[meta.tone].bar, "opacity-80"),
                      s.status === "pending" && "opacity-40",
                    )}
                    style={{ left: `${pos(aStart)}%`, width: `${width(aStart, aEnd)}%` }}
                    title={`${s.status === "completed" ? "Actual" : "Projected"} ${formatDateShort(aStart)} → ${formatDateShort(aEnd)}`}
                  />
                )}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-ink-500">
                <span>
                  Plan <b className="font-semibold text-ink-700">{formatDateShort(s.plannedStart)} → {formatDateShort(s.plannedEnd)}</b>
                </span>
                {(s.actualStart || s.actualEnd) && (
                  <span>
                    Actual{" "}
                    <b className="font-semibold text-ink-700">
                      {formatDateShort(s.actualStart)} → {s.actualEnd ? formatDateShort(s.actualEnd) : "…"}
                    </b>
                  </span>
                )}
                {s.status === "completed" && s.delayDays !== 0 && (
                  <span className={s.delayDays > 0 ? "font-semibold text-rose-600" : "font-semibold text-teal-600"}>
                    {s.delayDays > 0 ? `+${s.delayDays}d late` : `${-s.delayDays}d early`}
                  </span>
                )}
                {s.status === "on_hold" && s.holdReason && <span className="font-semibold text-orange-600">Hold: {s.holdReason}</span>}
              </div>
            </div>

            <div className="flex items-center justify-start gap-2 md:justify-end">
              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", TONE[meta.tone].badge)}>
                <span className={cn("size-1.5 rounded-full", TONE[meta.tone].dot)} />
                {meta.label}
                {open && s.delayDays > 0 ? ` · ${s.delayDays}d` : ""}
              </span>
              {actions?.(s)}
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-4 pt-3 text-[11px] text-ink-500">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-5 rounded-full border border-ink-300 bg-white" /> Planned
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-5 rounded-full bg-emerald-500" /> Done on time
        </span>
        <span className="flex items-center gap-1.5">
          <span className="hatch h-2 w-5 rounded-full bg-rose-400" /> Done late
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-5 rounded-full bg-blue-500 opacity-80" /> In progress / projected
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-px bg-brand/60" /> Today
        </span>
      </div>
    </div>
  );
}
