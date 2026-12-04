import type { ReactNode } from "react";
import { Monogram, Wordmark } from "@/components/brand/logo";
import { Icon } from "@/components/ui/icon";

const FEATURES = [
  { icon: "Route", title: "Stage-by-stage TNA", text: "Planned vs actual for every stage, from tech pack to courier." },
  { icon: "MapPinned", title: "Live sample locator", text: "Know exactly which table, unit or courier holds each sample." },
  { icon: "Gauge", title: "Sample-room productivity", text: "Pieces, SAM efficiency and whether output covers each wage." },
  { icon: "Repeat2", title: "45-day bulk conversion", text: "Final submissions tracked until the bulk PO lands." },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-navy-800 via-navy-900 to-navy-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="animate-float pointer-events-none absolute -top-32 -left-24 size-[420px] rounded-full bg-sky-500/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute top-1/3 -right-40 size-[460px] rounded-full bg-violet-600/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 left-1/4 size-[380px] rounded-full bg-pink-500/15 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.07)_1px,transparent_1px)] [background-size:22px_22px]" />

        <div className="relative flex items-center gap-4">
          <Monogram className="w-16 drop-shadow-[0_8px_18px_rgba(35,160,216,0.5)]" shine={false} />
          <div>
            <Wordmark tone="light" className="w-40" />
            <p className="mt-1 text-[11px] font-bold tracking-[0.2em] text-sky-200/80 uppercase">Sample Tracker</p>
          </div>
        </div>

        <div className="relative max-w-lg">
          <h2 className="text-[34px] leading-[1.15] font-extrabold tracking-tight">
            From tech pack to bulk order.
            <span className="block bg-gradient-to-r from-sky-300 via-violet-300 to-pink-300 bg-clip-text text-transparent">
              Every sample, every stage, every rupee.
            </span>
          </h2>
          <ul className="mt-10 grid gap-4">
            {FEATURES.map((f, i) => (
              <li
                key={f.title}
                className="animate-fade-up flex gap-4 rounded-2xl bg-white/[0.05] p-4 ring-1 ring-white/10 backdrop-blur-sm"
                style={{ animationDelay: `${150 + i * 90}ms` }}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-sky-400 to-violet-500 shadow-lg shadow-sky-500/20 [&_svg]:size-5">
                  <Icon name={f.icon} />
                </span>
                <span>
                  <span className="block text-sm font-bold">{f.title}</span>
                  <span className="mt-0.5 block text-[13px] text-slate-300">{f.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-slate-400">UK Textiles · Tiruppur</p>
      </aside>

      <main className="app-canvas flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  );
}
