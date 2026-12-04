import type { ReactNode } from "react";
import { Boxes, CalendarClock, History, Truck } from "lucide-react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-indigo-950 p-12 text-indigo-50 lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -right-40 size-[520px] rounded-full bg-indigo-600/30 blur-3xl"
        />
        <div className="relative flex items-center gap-2.5 text-lg font-semibold text-white">
          <span className="grid size-9 place-items-center rounded-lg bg-white/10 ring-1 ring-white/20">
            <Boxes className="size-5" aria-hidden />
          </span>
          Sample Tracker
        </div>

        <div className="relative max-w-md">
          <h2 className="text-3xl leading-tight font-semibold text-white">
            Every sample, from request to approval, in one place.
          </h2>
          <ul className="mt-8 space-y-4 text-sm text-indigo-100/90">
            <li className="flex gap-3">
              <CalendarClock className="size-5 shrink-0 text-indigo-300" aria-hidden />
              See what&apos;s due this week and what&apos;s already late.
            </li>
            <li className="flex gap-3">
              <Truck className="size-5 shrink-0 text-indigo-300" aria-hidden />
              Log courier and tracking details when samples are dispatched.
            </li>
            <li className="flex gap-3">
              <History className="size-5 shrink-0 text-indigo-300" aria-hidden />
              Keep a full history of every status change and comment.
            </li>
          </ul>
        </div>

        <p className="relative text-xs text-indigo-200/60">Sample Tracker</p>
      </aside>

      <main className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
