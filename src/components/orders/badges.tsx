// Shared, server-safe badges for sample orders and stages (used by every portal).
import { AlarmClock } from "lucide-react";
import { seriesColor } from "@/components/charts/palette";
import { Badge, ProgressBar } from "@/components/ui/primitives";
import {
  CONVERSION_META,
  ORDER_STATE_META,
  SAMPLE_CATEGORIES,
  STAGE_HEALTH_META,
  type ConversionStatus,
  type OrderState,
  type SampleCategory,
  type StageHealth,
  type Tone,
} from "@/lib/domain";
import { cn } from "@/lib/format";
import type { BuyerRef } from "@/lib/types";

export function buyerColor(buyer: Pick<BuyerRef, "colorIndex">) {
  return seriesColor(buyer.colorIndex);
}

export function BuyerTag({ buyer, showCode = true, className }: { buyer: BuyerRef; showCode?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <span className="size-2.5 shrink-0 rounded-[3px] ring-2 ring-white" style={{ background: buyerColor(buyer) }} aria-hidden />
      <span className="truncate font-medium text-ink-800">{buyer.name}</span>
      {showCode && <span className="font-mono text-[10px] text-ink-400">{buyer.code}</span>}
    </span>
  );
}

export function OrderStateBadge({ state }: { state: OrderState }) {
  const m = ORDER_STATE_META[state];
  return (
    <Badge tone={m.tone} dot pulse={state === "development"}>
      {m.label}
    </Badge>
  );
}

export function ConversionBadge({ status }: { status: ConversionStatus }) {
  const m = CONVERSION_META[status];
  return (
    <Badge tone={m.tone} dot>
      {m.short}
    </Badge>
  );
}

export function StageHealthBadge({ health, className }: { health: StageHealth; className?: string }) {
  const m = STAGE_HEALTH_META[health];
  return (
    <Badge tone={m.tone} dot pulse={health === "overdue"} className={className}>
      {m.label}
    </Badge>
  );
}

export function CategoryBadge({ category, quantity }: { category: SampleCategory; quantity?: number }) {
  const tone: Tone = category === "sms" ? "violet" : "sky";
  return (
    <Badge tone={tone}>
      {SAMPLE_CATEGORIES[category].label}
      {quantity ? ` · ${quantity} pcs` : ""}
    </Badge>
  );
}

/** "+3d" chip for recorded delay days (texture-free: icon + number, never colour alone). */
export function DelayChip({ days, className, label = "delay" }: { days: number; className?: string; label?: string }) {
  if (!days) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-600/15 ring-inset", className)} title={`${days} day${days === 1 ? "" : "s"} ${label}`}>
      <AlarmClock className="size-3" aria-hidden />+{days}d
    </span>
  );
}

/** Progress bar coloured by the order's worst open stage. */
export function OrderProgress({ progress, health, done, total, className }: { progress: number; health: StageHealth | null; done: number; total: number; className?: string }) {
  const tone: Tone = health === "overdue" ? "rose" : health === "due_today" || health === "due_soon" ? "amber" : progress >= 1 ? "emerald" : "blue";
  return (
    <div className={cn("min-w-[110px]", className)}>
      <div className="mb-1 flex items-center justify-between text-[11px] text-ink-500">
        <span className="font-mono font-semibold text-ink-700">{Math.round(progress * 100)}%</span>
        <span>
          {done}/{total} stages
        </span>
      </div>
      <ProgressBar value={progress} tone={tone} label={`${done} of ${total} stages done`} />
    </div>
  );
}
