// Activity timeline (server-safe). Pass `now` (ms) from the server.
import Link from "next/link";
import { BadgeCheck, Ban, Clock, Coins, Factory, LogIn, MessageSquare, Pencil, Plus, RotateCcw, Truck, UserCog, Workflow, type LucideIcon } from "lucide-react";
import { cn, formatDateTime, timeAgo } from "@/lib/format";
import type { ActivityView } from "@/lib/types";

const KIND: Record<string, { icon: LucideIcon; cls: string }> = {
  auth: { icon: LogIn, cls: "from-slate-400 to-slate-500" },
  user: { icon: UserCog, cls: "from-indigo-500 to-violet-500" },
  buyer: { icon: Plus, cls: "from-indigo-500 to-blue-500" },
  order: { icon: Plus, cls: "from-violet-500 to-fuchsia-500" },
  sample: { icon: Plus, cls: "from-blue-500 to-indigo-500" },
  stage: { icon: Workflow, cls: "from-sky-500 to-cyan-500" },
  dispatch: { icon: Truck, cls: "from-orange-500 to-amber-500" },
  feedback: { icon: MessageSquare, cls: "from-violet-500 to-purple-500" },
  conversion: { icon: BadgeCheck, cls: "from-emerald-500 to-teal-500" },
  cost: { icon: Coins, cls: "from-amber-400 to-orange-500" },
  production: { icon: Factory, cls: "from-blue-500 to-sky-500" },
  tailor: { icon: UserCog, cls: "from-pink-500 to-rose-500" },
  workflow: { icon: Workflow, cls: "from-violet-500 to-indigo-500" },
  settings: { icon: Pencil, cls: "from-slate-500 to-slate-600" },
  system: { icon: Clock, cls: "from-slate-500 to-slate-600" },
};

function iconFor(a: ActivityView) {
  if (a.action === "cancel" || a.action === "lost" || a.action === "rejected") return { icon: Ban, cls: "from-rose-500 to-red-500" };
  if (a.action === "revision" || a.action === "reopen") return { icon: RotateCcw, cls: "from-orange-500 to-amber-500" };
  if (a.action === "approved" || a.action === "converted" || a.action === "complete") return { icon: BadgeCheck, cls: "from-emerald-500 to-teal-500" };
  return KIND[a.kind] ?? KIND.system!;
}

export function ActivityFeed({ items, now, empty = "Nothing recorded yet.", className }: { items: ActivityView[]; now: number; empty?: string; className?: string }) {
  if (!items.length) return <p className="py-8 text-center text-sm text-ink-400">{empty}</p>;
  return (
    <ol className={cn("relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-gradient-to-b before:from-ink-200 before:to-transparent", className)}>
      {items.map((a) => {
        const { icon: I, cls } = iconFor(a);
        const href = a.sampleId ? `/samples/${a.sampleId}` : a.orderId ? `/orders/${a.orderId}` : a.buyerId ? `/buyers/${a.buyerId}` : null;
        return (
          <li key={a.id} className="relative flex gap-3">
            <span className={cn("relative z-10 grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br text-white shadow-md ring-4 ring-white", cls)}>
              <I className="size-3.5" aria-hidden />
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="text-[13px] leading-snug text-ink-700">
                {href ? (
                  <Link href={href} className="hover:text-brand">
                    {a.message}
                  </Link>
                ) : (
                  a.message
                )}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-400" title={formatDateTime(a.createdAt)}>
                <span className="font-semibold text-ink-500">{a.actorName}</span> · {timeAgo(a.createdAt, now)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
