// Stepped HTML funnel (centred bars, widths relative to the first step). Server component.
import { formatNumber, formatPercent } from "@/lib/format";

export type FunnelStep = { label: string; hint?: string; value: number; color: string; share?: number | null };

export function Funnel({ steps }: { steps: FunnelStep[] }) {
  const top = Math.max(1, steps[0]?.value ?? 1);
  return (
    <ol className="space-y-3.5">
      {steps.map((s, i) => {
        const pct = Math.max(s.value > 0 ? 4 : 0, Math.min(100, (s.value / top) * 100));
        return (
          <li key={s.label} className="group">
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-md bg-ink-100 font-mono text-[10px] font-bold text-ink-500">{i + 1}</span>
                <span className="truncate font-semibold text-ink-800">{s.label}</span>
                {s.hint && <span className="hidden truncate text-[11px] text-ink-400 sm:inline">{s.hint}</span>}
              </span>
              <span className="shrink-0 font-mono font-bold text-ink-900 tabular-nums">
                {formatNumber(s.value)}
                {s.share !== undefined && <span className="ml-1.5 text-[11px] font-semibold text-ink-400">{s.share === null ? "—" : formatPercent(s.share)}</span>}
              </span>
            </div>
            <div className="flex h-7 items-center justify-center rounded-lg bg-ink-100/70" title={`${s.label}: ${formatNumber(s.value)}`}>
              <div
                className="h-full rounded-lg transition-[width,filter] duration-700 ease-out group-hover:brightness-110"
                style={{ width: `${pct}%`, background: s.color }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
