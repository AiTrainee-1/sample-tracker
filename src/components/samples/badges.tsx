// Sample-domain badges and chips. Server-safe (no hooks).
import { Flame } from "lucide-react";
import { seriesColor } from "@/components/charts/palette";
import { Badge, BuyerChip } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icon";
import { TONE } from "@/components/ui/tone";
import {
  CONVERSION_BUCKET_META,
  PRIORITY_META,
  SAMPLE_STATUS_META,
  SAMPLE_TYPE_LABEL,
  type ConversionBucket,
  type Priority,
  type SampleStatus,
  type SampleTypeKey,
} from "@/lib/domain";
import { cn, delayLabel } from "@/lib/format";
import { STAGE_HEALTH_META, type StageHealth } from "@/lib/tna";
import type { BuyerRef, SampleLocation } from "@/lib/types";

export function SampleStatusBadge({ status }: { status: SampleStatus }) {
  const m = SAMPLE_STATUS_META[status];
  return (
    <Badge tone={m.tone} dot pulse={status === "in_progress"}>
      {m.label}
    </Badge>
  );
}

export function StageHealthBadge({ health }: { health: StageHealth | "closed" }) {
  if (health === "closed") return <Badge tone="slate">Closed</Badge>;
  const m = STAGE_HEALTH_META[health];
  return (
    <Badge tone={m.tone} dot pulse={health === "overdue" || health === "due_today"}>
      {m.label}
    </Badge>
  );
}

export function PriorityBadge({ priority, hideNormal = true }: { priority: Priority; hideNormal?: boolean }) {
  if (hideNormal && (priority === "normal" || priority === "low")) return null;
  const m = PRIORITY_META[priority];
  return (
    <Badge tone={m.tone}>
      {priority === "urgent" && <Flame className="size-3" aria-hidden />}
      {m.label}
    </Badge>
  );
}

export function SampleTypeBadge({ type, round, isFinal }: { type: SampleTypeKey; round?: number; isFinal?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] font-bold text-ink-700">
        {SAMPLE_TYPE_LABEL[type]}
        {round && round > 1 ? <span className="ml-1 font-mono text-ink-500">R{round}</span> : null}
      </span>
      {isFinal && <span className="rounded-md bg-gradient-to-r from-violet-500 to-fuchsia-500 px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">Final</span>}
    </span>
  );
}

export function ConversionBadge({ bucket }: { bucket: ConversionBucket }) {
  const m = CONVERSION_BUCKET_META[bucket];
  return (
    <Badge tone={m.tone} dot pulse={bucket === "overdue"}>
      {m.label}
    </Badge>
  );
}

/** "+3d late" / "on plan" chip (text + colour, never colour alone). */
export function DelayChip({ days, className }: { days: number; className?: string }) {
  if (days <= 0) return <span className={cn("text-xs font-semibold text-emerald-600", className)}>On plan</span>;
  return (
    <span className={cn("inline-flex items-center rounded-md bg-rose-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-rose-700 ring-1 ring-rose-600/15", className)}>
      {delayLabel(days)}
    </span>
  );
}

export function LocationPill({ location, className }: { location: SampleLocation; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <span className={cn("grid size-6 shrink-0 place-items-center rounded-lg ring-1 [&_svg]:size-3.5", TONE[location.tone].soft)}>
        <Icon name={location.icon} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold text-ink-800">{location.label}</span>
        <span className="block truncate text-[11px] text-ink-500">{location.detail}</span>
      </span>
    </span>
  );
}

export function buyerColor(buyer: Pick<BuyerRef, "colorIndex">) {
  return seriesColor(buyer.colorIndex);
}

export function BuyerTag({ buyer, showCode = true, className }: { buyer: BuyerRef; showCode?: boolean; className?: string }) {
  return <BuyerChip name={buyer.name} code={showCode ? buyer.code : undefined} color={buyerColor(buyer)} className={className} />;
}
