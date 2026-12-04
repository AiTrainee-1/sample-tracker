// Department × stage-state heat table (sequential-blue intensity per column). Server component.
import { Icon } from "@/components/ui/icon";
import { TONE } from "@/components/ui/tone";
import { DEPARTMENTS } from "@/lib/domain";
import { cn, formatNumber } from "@/lib/format";
import type { MatrixRow } from "@/lib/server/analytics";
import { heatShade } from "./colors";

const COLUMNS: Array<{ key: keyof Pick<MatrixRow, "completed" | "inProgress" | "pending" | "delayed">; label: string; hint: string }> = [
  { key: "completed", label: "Completed", hint: "Stages finished" },
  { key: "inProgress", label: "In progress", hint: "Started, within plan" },
  { key: "pending", label: "Pending", hint: "Not started, not yet due" },
  { key: "delayed", label: "Delayed", hint: "Past planned end, not done" },
];

export function StageMatrix({ rows }: { rows: MatrixRow[] }) {
  const max = Object.fromEntries(COLUMNS.map((c) => [c.key, Math.max(0, ...rows.map((r) => r[c.key]))])) as Record<(typeof COLUMNS)[number]["key"], number>;
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full min-w-[460px] border-separate border-spacing-1 text-sm">
        <thead>
          <tr>
            <th scope="col" className="px-2 pb-1 text-left text-[11px] font-bold tracking-wider text-ink-500 uppercase">
              Department
            </th>
            {COLUMNS.map((c) => (
              <th key={c.key} scope="col" title={c.hint} className="px-2 pb-1 text-center text-[11px] font-bold tracking-wider text-ink-500 uppercase">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const dep = DEPARTMENTS[r.department];
            return (
              <tr key={r.department} className="group">
                <th scope="row" className="py-0.5 pr-2 text-left font-normal">
                  <span className="flex items-center gap-2">
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg ring-1 [&_svg]:size-3.5", TONE[dep.tone].soft)}>
                      <Icon name={dep.icon} />
                    </span>
                    <span className="truncate text-[13px] font-semibold text-ink-800">{dep.label}</span>
                  </span>
                </th>
                {COLUMNS.map((c) => {
                  const v = r[c.key];
                  const shade = heatShade(v, max[c.key]);
                  return (
                    <td
                      key={c.key}
                      title={`${dep.label} · ${c.label}: ${formatNumber(v)}`}
                      className={cn(
                        "h-10 min-w-16 rounded-lg text-center font-mono text-[13px] font-bold tabular-nums transition-transform duration-200 group-hover:scale-[1.03]",
                        shade ? "" : "bg-ink-50 text-ink-300",
                      )}
                      style={shade}
                    >
                      {v > 0 ? formatNumber(v) : "·"}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
