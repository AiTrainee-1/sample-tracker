// Buyer portfolio card (links to the buyer page). Server component.
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { seriesColor } from "@/components/charts/palette";
import { Badge } from "@/components/ui/primitives";
import { cn, formatMoneyCompact, formatNumber, formatPercent, initials } from "@/lib/format";
import type { BuyerPortfolioRow } from "@/lib/server/analytics";
import { groupCounts, STATUS_GROUPS } from "./colors";

function Metric({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" | null }) {
  return (
    <div className="min-w-0 rounded-xl bg-ink-50/80 px-3 py-2 ring-1 ring-ink-100">
      <dt className="truncate text-[10.5px] font-semibold tracking-wide text-ink-400 uppercase">{label}</dt>
      <dd className={cn("mt-0.5 truncate font-mono text-[15px] font-bold tabular-nums", tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-rose-700" : "text-ink-900")}>
        {value}
      </dd>
    </div>
  );
}

export function BuyerCard({ row }: { row: BuyerPortfolioRow }) {
  const { buyer } = row;
  const color = seriesColor(buyer.colorIndex);
  const groups = groupCounts(row.statusCounts);
  const delay = row.avgDispatchDelay;
  const rate = row.conversion.rate;

  return (
    <Link
      href={`/buyers/${buyer.id}`}
      className="glass-card group relative flex h-full flex-col overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
    >
      <span aria-hidden className="h-1.5 w-full" style={{ background: color }} />
      <span aria-hidden className="pointer-events-none absolute -top-12 -right-12 size-36 rounded-full opacity-[0.12] blur-2xl transition-opacity duration-300 group-hover:opacity-25" style={{ background: color }} />

      <div className="relative flex items-start gap-3 px-5 pt-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl text-sm font-extrabold text-white shadow-md ring-2 ring-white" style={{ background: color }} aria-hidden>
          {initials(buyer.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-extrabold tracking-tight text-ink-900 group-hover:text-brand">{buyer.name}</p>
          <p className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-500">
            <span className="rounded bg-ink-100 px-1.5 py-px font-mono font-bold text-ink-600">{buyer.code}</span>
            {buyer.country && <span className="truncate">{buyer.country}</span>}
            <span className="text-ink-300">·</span>
            <span>{buyer.currency}</span>
          </p>
        </div>
        {buyer.active ? (
          <ArrowUpRight className="size-4 shrink-0 text-ink-300 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand" aria-hidden />
        ) : (
          <Badge tone="slate">Inactive</Badge>
        )}
      </div>

      <dl className="relative mt-4 grid grid-cols-2 gap-2 px-5 sm:grid-cols-3">
        <Metric label="Styles" value={formatNumber(row.orders)} />
        <Metric label="Samples" value={formatNumber(row.samples)} />
        <Metric label="Approval" value={row.approvalRate === null ? "—" : formatPercent(row.approvalRate)} tone={row.approvalRate === null ? null : row.approvalRate >= 0.6 ? "good" : row.approvalRate < 0.4 ? "bad" : null} />
        <Metric
          label="Disp. delay"
          value={delay === null ? "—" : delay > 0 ? `+${delay}d` : delay < 0 ? `${delay}d` : "0d"}
          tone={delay === null ? null : delay > 0 ? "bad" : "good"}
        />
        <Metric label="45d conv." value={rate === null ? "—" : formatPercent(rate)} tone={rate === null ? null : rate >= 0.5 ? "good" : rate < 0.25 ? "bad" : null} />
        <Metric label="PO won" value={row.conversion.poValue > 0 ? formatMoneyCompact(row.conversion.poValue) : "—"} />
      </dl>

      <div className="relative mt-auto px-5 pt-4 pb-4">
        {row.samples > 0 ? (
          <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={STATUS_GROUPS.map((g) => `${g.label}: ${groups[g.key]}`).join(", ")}>
            {STATUS_GROUPS.filter((g) => groups[g.key] > 0).map((g) => (
              <span key={g.key} title={`${g.label}: ${groups[g.key]}`} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(groups[g.key] / row.samples) * 100}%`, background: g.color }} />
            ))}
          </div>
        ) : (
          <div className="h-2 w-full rounded-full bg-ink-100" />
        )}
        <div className="mt-2.5 flex items-center justify-between gap-3 text-[11.5px] text-ink-500">
          <span className="truncate">
            {groups.in_work} in work · {groups.with_buyer} with buyer · {groups.approved} approved
          </span>
          <span className="shrink-0">
            Spend <b className="font-mono font-bold text-ink-800 tabular-nums">{formatMoneyCompact(row.spend)}</b>
          </span>
        </div>
      </div>
    </Link>
  );
}
