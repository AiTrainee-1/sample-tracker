"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, CalendarDays, LogOut, Menu, Search, X } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { Monogram, Wordmark } from "@/components/brand/logo";
import { Icon } from "@/components/ui/icon";
import { TONE } from "@/components/ui/tone";
import { cn } from "@/lib/format";
import type { NavSection } from "@/lib/roles";
import type { Tone } from "@/lib/domain";
import { usePulse, type Pulse } from "./use-pulse";

export type ShellUser = {
  name: string;
  username: string;
  roleLabel: string;
  portal: string;
  tone: Tone;
  home: string;
  canSearch: boolean;
  /** Live counters this role can see (chat / notifications). */
  features: { chat: boolean; notifications: boolean };
};

/** "99+" style count for small pills. */
function countLabel(n: number) {
  return n > 99 ? "99+" : String(n);
}

function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

/** Picks the single best-matching nav item (longest href) so nested routes highlight one entry. */
function activeHref(pathname: string, nav: NavSection[]) {
  let best: string | null = null;
  for (const s of nav)
    for (const i of s.items)
      if (isActive(pathname, i.href, i.exact) && (!best || i.href.length > best.length)) best = i.href;
  return best;
}

function SidebarContent({ user, nav, onNavigate, layoutKey, pulse }: { user: ShellUser; nav: NavSection[]; onNavigate?: () => void; layoutKey: string; pulse: Pulse }) {
  const pathname = usePathname();
  const active = activeHref(pathname, nav);

  return (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <Link href={user.home} onClick={onNavigate} className="group/brand flex items-center gap-3 px-5 pt-6 pb-5 outline-none">
        <span className="relative">
          <span aria-hidden className="absolute inset-0 rounded-full bg-sky-400/40 opacity-0 blur-md transition-opacity duration-300 group-hover/brand:opacity-100" />
          <Monogram className="relative w-12 drop-shadow-[0_4px_10px_rgba(35,160,216,0.45)] transition-transform duration-300 group-hover/brand:scale-105" />
        </span>
        <span className="min-w-0">
          <Wordmark tone="light" className="w-[104px]" />
          <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-bold tracking-[0.12em] text-sky-200 uppercase ring-1 ring-white/10">
            <span className="size-1 rounded-full bg-sky-300" aria-hidden />
            {user.portal}
          </span>
        </span>
      </Link>

      <div className="mx-5 h-px bg-gradient-to-r from-white/0 via-white/15 to-white/0" />

      {/* Navigation */}
      <nav className="scroll-dark flex-1 overflow-y-auto px-3 py-4" aria-label="Main">
        {nav.map((section) => (
          <div key={section.title} className="mb-5">
            <p className="mb-1.5 px-3 text-[10px] font-bold tracking-[0.16em] text-slate-400/80 uppercase">{section.title}</p>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const on = item.href === active;
                const count = item.badge ? pulse[item.badge] : 0;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={on ? "page" : undefined}
                      className={cn(
                        "group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-[13.5px] font-medium transition-colors duration-200",
                        on ? "text-white" : "text-slate-300 hover:bg-white/[0.06] hover:text-white",
                      )}
                    >
                      {on && (
                        <motion.span
                          layoutId={`nav-active-${layoutKey}`}
                          className="absolute inset-0 rounded-xl bg-gradient-to-r from-white/[0.14] to-white/[0.04] ring-1 ring-white/10"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        />
                      )}
                      {on && (
                        <motion.span
                          layoutId={`nav-bar-${layoutKey}`}
                          className="absolute top-2 bottom-2 -left-3 w-1 rounded-r-full bg-gradient-to-b from-sky-300 to-violet-400"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        />
                      )}
                      <span
                        className={cn(
                          "relative grid size-7 shrink-0 place-items-center rounded-lg transition-all duration-200 [&_svg]:size-4",
                          on ? cn("bg-gradient-to-br text-white shadow-lg", TONE[item.tone as Tone].tile) : TONE[item.tone as Tone].nav,
                          "group-hover:scale-105",
                        )}
                      >
                        <Icon name={item.icon} />
                      </span>
                      <span className="relative truncate">{item.label}</span>
                      {count > 0 && (
                        <span
                          className="relative ml-auto min-w-5 rounded-full bg-gradient-to-r from-rose-500 to-orange-500 px-1.5 py-0.5 text-center font-mono text-[10.5px] leading-none font-bold text-white shadow-[0_4px_10px_-4px_rgb(244_63_94/0.8)]"
                          aria-label={`${count} unread`}
                        >
                          {countLabel(count)}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* User */}
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-2.5 ring-1 ring-white/[0.06]">
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-xs font-bold text-white ring-2 ring-white/15", TONE[user.tone].tile)}>
            {user.name
              .split(/\s+/)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase())
              .join("")}
          </span>
          <Link href="/account" onClick={onNavigate} className="min-w-0 flex-1 rounded-md outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-sky-400/50" title="My account">
            <p className="truncate text-[13px] font-semibold text-white">{user.name}</p>
            <p className="truncate text-[11px] text-slate-400">{user.roleLabel}</p>
          </Link>
          <form action={logout}>
            <button
              type="submit"
              title="Sign out"
              aria-label="Sign out"
              className="grid size-8 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function SearchBox({ className }: { className?: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      role="search"
      className={cn("relative", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim();
        if (term) router.push(`/sample-orders?q=${encodeURIComponent(term)}`);
      }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find sample order, IO no., style or buyer…"
        aria-label="Search sample orders"
        className="h-9 w-full rounded-xl border border-ink-200/80 bg-white/70 pr-3 pl-9 text-sm text-ink-800 shadow-[inset_0_1px_2px_rgb(16_24_40/0.04)] transition-all placeholder:text-ink-400 focus:border-brand/50 focus:bg-white focus:ring-4 focus:ring-brand/10 focus:outline-none"
      />
    </form>
  );
}

export function AppShell({ user, nav, today, children }: { user: ShellUser; nav: NavSection[]; today: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const pulse = usePulse(user.features.chat || user.features.notifications, pathname);

  // Close the drawer on navigation.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <div className="app-canvas min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] overflow-hidden bg-gradient-to-b from-navy-900 via-navy-950 to-[#050a16] lg:block">
        <div aria-hidden className="pointer-events-none absolute -top-24 -left-24 size-72 rounded-full bg-sky-500/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 -right-28 size-72 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="relative h-full">
          <SidebarContent user={user} nav={nav} layoutKey="desk" pulse={pulse} />
        </div>
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-ink-950/50 backdrop-blur-sm lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
            />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 w-[280px] overflow-hidden bg-gradient-to-b from-navy-900 to-navy-950 shadow-2xl lg:hidden"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
              aria-label="Navigation"
            >
              <button
                onClick={() => setOpen(false)}
                className="absolute top-5 right-4 z-10 grid size-8 place-items-center rounded-lg text-slate-300 hover:bg-white/10"
                aria-label="Close menu"
              >
                <X className="size-5" />
              </button>
              <SidebarContent user={user} nav={nav} onNavigate={() => setOpen(false)} layoutKey="mobile" pulse={pulse} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-h-dvh flex-col lg:pl-[264px]">
        {/* Top bar */}
        <header className="sticky top-0 z-20 border-b border-white/60 bg-white/65 backdrop-blur-xl">
          <div className="flex h-14 items-center gap-3 px-4 md:px-8">
            <button onClick={() => setOpen(true)} className="relative grid size-9 place-items-center rounded-xl text-ink-600 hover:bg-ink-100 lg:hidden" aria-label="Open menu">
              <Menu className="size-5" />
              {pulse.chat > 0 && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-rose-500 ring-2 ring-white" aria-hidden />}
            </button>
            <Link href={user.home} className="flex items-center gap-2 lg:hidden">
              <Monogram className="w-8" shine={false} />
              <span className="text-sm font-bold text-ink-900">{user.portal}</span>
            </Link>
            {user.canSearch && <SearchBox className="ml-auto hidden w-full max-w-sm sm:block lg:ml-0" />}
            <div className="ml-auto hidden items-center gap-2 rounded-xl border border-ink-200/70 bg-white/70 px-3 py-1.5 text-xs font-semibold text-ink-600 md:flex">
              <CalendarDays className="size-3.5 text-brand" aria-hidden />
              {today}
            </div>
            {user.features.notifications && (
              <Link
                href="/notifications"
                title={pulse.notifications ? `${pulse.notifications} unread notifications` : "Notifications"}
                aria-label={pulse.notifications ? `Notifications, ${pulse.notifications} unread` : "Notifications"}
                className={cn(
                  "relative grid size-9 shrink-0 place-items-center rounded-xl border border-ink-200/70 bg-white/70 text-ink-600 transition-colors hover:border-brand/40 hover:text-brand",
                  pathname === "/notifications" && "border-brand/40 text-brand",
                  "max-md:ml-auto",
                )}
              >
                <Bell className="size-4.5" aria-hidden />
                {pulse.notifications > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-5 rounded-full bg-gradient-to-r from-rose-500 to-orange-500 px-1 py-0.5 text-center font-mono text-[10px] leading-none font-bold text-white ring-2 ring-white">
                    {countLabel(pulse.notifications)}
                  </span>
                )}
              </Link>
            )}
          </div>
        </header>

        {/* The chat fills the viewport: no page padding on phones and no footer. */}
        <main className={cn("flex-1", pathname === "/chat" ? "md:px-8 md:py-6" : "px-4 py-6 md:px-8 md:py-8")}>{children}</main>

        {pathname !== "/chat" && <footer className="px-4 pb-6 text-[11px] text-ink-400 md:px-8">UK Textiles · Sample Tracker</footer>}
      </div>
    </div>
  );
}
