import { Database, FlaskConical, KeyRound, Sparkles, Trash2 } from "lucide-react";
import { loadDemo, removeDemo } from "@/app/actions/admin";
import { ActionButton } from "@/components/ui/dialog";
import { Badge, Card } from "@/components/ui/primitives";
import { formatNumber } from "@/lib/format";
import { ROLE_INFO, type Role } from "@/lib/roles";
import { DEMO_COLLECTIONS, DEMO_PASSWORD, totalDemo, type DemoCounts } from "@/lib/server/demo";

/** Load / remove the flagged demo dataset, with the demo sign-ins while it exists. */
export function DemoPanel({ counts, accounts }: { counts: DemoCounts; accounts: Array<{ username: string; name: string; role: Role }> }) {
  const total = totalDemo(counts);
  const loaded = total > 0;

  return (
    <Card className="relative overflow-hidden p-5">
      <div aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-44 rounded-full bg-gradient-to-br from-fuchsia-400/25 to-sky-400/20 blur-2xl" />
      <div className="relative flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white shadow-lg ring-1 ring-white/30">
          <FlaskConical className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-[15px] font-bold text-ink-900">
            Demo data{" "}
            {loaded ? (
              <Badge tone="violet" dot pulse>
                Loaded
              </Badge>
            ) : (
              <Badge tone="slate">Not loaded</Badge>
            )}
          </h2>
          <p className="mt-0.5 text-xs text-ink-500">
            Fictional buyers and sample orders at every stage (with delays, remarks and bulk-conversion outcomes), team chat and notifications, so every screen has something to
            show. Each record is flagged and removed together.
          </p>
        </div>
      </div>

      {loaded ? (
        <>
          <dl className="relative mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
            {DEMO_COLLECTIONS.filter((c) => counts[c.key] > 0).map((c) => (
              <div key={c.key} className="rounded-xl bg-white/70 px-3 py-2 ring-1 ring-ink-100">
                <dt className="text-[11px] font-semibold text-ink-500">{c.label}</dt>
                <dd className="font-mono text-base font-bold text-ink-900 tabular-nums">{formatNumber(counts[c.key])}</dd>
              </div>
            ))}
          </dl>
          {accounts.length > 0 && (
            <div className="relative mt-4 rounded-2xl bg-ink-950 p-4 text-slate-200 ring-1 ring-white/10">
              <p className="mb-2 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
                <KeyRound className="size-3.5" /> Demo sign-ins · password{" "}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[12px] text-amber-200 normal-case">{DEMO_PASSWORD}</code>
              </p>
              <ul className="grid gap-y-1 text-[12.5px]">
                {accounts.map((a) => (
                  <li key={a.username} className="flex min-w-0 items-baseline justify-between gap-2">
                    <code className="truncate font-mono text-sky-200">{a.username}</code>
                    <span className="truncate text-[11px] text-slate-400">{ROLE_INFO[a.role].label}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="relative mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-500">
              <Database className="mr-1 inline size-3.5" />
              {formatNumber(total)} demo records. Remove them before going live.
            </p>
            <ActionButton
              action={removeDemo}
              variant="danger"
              eta={6}
              pendingLabel="Removing…"
              confirm="Remove every demo record (demo users, buyers, sample orders, their chat messages, notifications, emails and activity)? Your own data is not touched."
            >
              <Trash2 /> Remove demo data
            </ActionButton>
          </div>
        </>
      ) : (
        <div className="relative mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-500">
            Adds an MD and three merchandisers, 6 buyers and about 30 sample orders from the last few months, plus team chat. Takes a few seconds.
          </p>
          <ActionButton action={loadDemo} variant="primary" confirm="Load the demo dataset? It can be removed again with one click." eta={15} pendingLabel="Loading demo data…">
            <Sparkles /> Load demo data
          </ActionButton>
        </div>
      )}
    </Card>
  );
}
