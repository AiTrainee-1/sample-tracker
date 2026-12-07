import type { ReactNode } from "react";
import { Monogram, Wordmark } from "@/components/brand/logo";
import { Glow, Sphere } from "@/components/brand/scene";
import { Icon } from "@/components/ui/icon";

const FEATURES = [
  { icon: "Route", title: "Stage-by-stage TNA", text: "Original plan, current plan and actual for every stage." },
  { icon: "MailQuestion", title: "Gmail follow-ups", text: "Daily reminders and one-click questions to merchandisers." },
  { icon: "Repeat2", title: "45-day bulk conversion", text: "Every final sample tracked until the bulk PO lands." },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate min-h-dvh overflow-hidden bg-[#140d22]">
      {/* Background: deep plum with slow coloured light. Sized in vmax so phones and wide screens get the same picture. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_70%_35%,#3a2350_0%,#1d1332_55%,#120c20_100%)]" />
        <Glow color="rgb(143 76 135 / 0.95)" className="-top-[30vmax] -left-[25vmax] size-[75vmax]" />
        <Glow color="rgb(239 138 118 / 0.6)" className="-top-[20vmax] left-[12%] size-[44vmax]" style={{ animationDelay: "-7s" }} />
        <Glow color="rgb(232 196 104 / 0.45)" className="top-[18%] -right-[18vmax] size-[50vmax]" style={{ animationDelay: "-13s" }} />
        <Glow color="rgb(176 87 122 / 0.55)" className="-bottom-[26vmax] left-[28%] size-[56vmax]" style={{ animationDelay: "-19s" }} />
        <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.07)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_78%)] [background-size:26px_26px]" />
      </div>

      <div className="relative mx-auto flex min-h-dvh w-full max-w-[1180px] flex-col lg:grid lg:grid-cols-[1.08fr_1fr] lg:items-center lg:gap-16 lg:px-12 lg:py-12">
        <aside className="hidden text-white lg:block">
          <div className="flex items-center gap-4">
            <Monogram className="w-16 drop-shadow-[0_10px_24px_rgba(239,138,118,0.45)]" shine={false} />
            <div>
              <Wordmark tone="light" className="w-40" />
              <p className="mt-1 text-[11px] font-bold tracking-[0.22em] text-[#f6d9a8] uppercase">Sample Tracker</p>
            </div>
          </div>
          <h2 className="mt-14 max-w-lg text-[40px] leading-[1.1] font-extrabold tracking-tight text-balance">
            From tech pack to bulk order.
            <span className="block bg-gradient-to-r from-[#ffb199] via-[#ffd27a] to-[#fff1c1] bg-clip-text text-transparent">Every sample, every stage.</span>
          </h2>
          <ul className="mt-10 grid max-w-md gap-3">
            {FEATURES.map((f, i) => (
              <li
                key={f.title}
                className="animate-fade-up flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.07] p-4 backdrop-blur-md transition-colors duration-300 hover:bg-white/[0.12]"
                style={{ animationDelay: `${180 + i * 110}ms` }}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#ef8a76] to-[#7b3f73] shadow-lg shadow-black/20 [&_svg]:size-5">
                  <Icon name={f.icon} />
                </span>
                <span>
                  <span className="block text-sm font-bold">{f.title}</span>
                  <span className="mt-0.5 block text-[13px] text-white/70">{f.text}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-10 text-xs text-white/45">UK Textiles · Tiruppur</p>
        </aside>

        <main className="relative flex flex-1 flex-col lg:mx-auto lg:block lg:w-full lg:max-w-[448px]">
          {/* Spheres peeking out from behind the card's corners */}
          <Sphere className="-top-14 -right-12 hidden size-32 lg:block" />
          <Sphere className="-bottom-12 -left-14 hidden size-24 lg:block" style={{ animationDelay: "-3s" }} />
          {children}
        </main>
      </div>
    </div>
  );
}
