"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, CalendarDays, ChevronRight, ChevronsLeft, LayoutGrid, LogOut, Search, X } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { Monogram, Wordmark } from "@/components/brand/logo";
import { Icon } from "@/components/ui/icon";
import { TONE } from "@/components/ui/tone";
import { cn } from "@/lib/format";
import { phoneTabs, type NavItem, type NavSection } from "@/lib/roles";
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
  for (const s of nav) for (const i of s.items) if (isActive(pathname, i.href, i.exact) && (!best || i.href.length > best.length)) best = i.href;
  return best;
}

function SidebarContent({
  user,
  nav,
  onNavigate,
  layoutKey,
  pulse,
  compact = false,
}: {
  user: ShellUser;
  nav: NavSection[];
  onNavigate?: () => void;
  layoutKey: string;
  pulse: Pulse;
  /** Icons only (the minimised desktop sidebar). */
  compact?: boolean;
}) {
  const pathname = usePathname();
  const active = activeHref(pathname, nav);

  return (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <Link
        href={user.home}
        onClick={onNavigate}
        title={compact ? `${user.portal} home` : undefined}
        className={cn("group/brand flex items-center gap-3 pt-6 pb-5 outline-none", compact ? "justify-center px-0" : "px-5")}
      >
        <span className="relative shrink-0">
          <span aria-hidden className="absolute inset-0 rounded-full bg-sky-400/40 opacity-0 blur-md transition-opacity duration-300 group-hover/brand:opacity-100" />
          <Monogram
            className={cn("relative drop-shadow-[0_4px_10px_rgba(35,160,216,0.45)] transition-transform duration-300 group-hover/brand:scale-105", compact ? "w-11" : "w-12")}
          />
        </span>
        <span className={cn("min-w-0", compact && "hidden")}>
          <Wordmark tone="light" className="w-[104px]" />
          <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-bold tracking-[0.12em] text-sky-200 uppercase ring-1 ring-white/10">
            <span className="size-1 rounded-full bg-sky-300" aria-hidden />
            {user.portal}
          </span>
        </span>
      </Link>

      <div className={cn("h-px bg-gradient-to-r from-white/0 via-white/15 to-white/0", compact ? "mx-3" : "mx-5")} />

      {/* Navigation */}
      <nav className={cn("scroll-dark flex-1 overflow-x-hidden overflow-y-auto py-4", compact ? "px-3" : "px-3")} aria-label="Main">
        {nav.map((section, si) => (
          <div key={section.title} className={compact ? "mb-3" : "mb-5"}>
            {compact ? (
              si > 0 && <div className="mx-2 mb-3 h-px bg-white/10" aria-hidden />
            ) : (
              <p className="mb-1.5 px-3 text-[10px] font-bold tracking-[0.16em] text-slate-400/80 uppercase">{section.title}</p>
            )}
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
                      title={compact ? (count > 0 ? `${item.label} (${count})` : item.label) : undefined}
                      aria-label={compact ? item.label : undefined}
                      className={cn(
                        "group relative flex items-center gap-3 rounded-xl py-2 text-[13.5px] font-medium transition-colors duration-200",
                        compact ? "justify-center px-0" : "px-2.5",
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
                      {!compact && <span className="relative truncate">{item.label}</span>}
                      {count > 0 && compact && <span className="absolute top-1 right-2 size-2.5 rounded-full bg-rose-500 ring-2 ring-navy-950" aria-label={`${count} unread`} />}
                      {count > 0 && !compact && (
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
      <div className={cn("border-t border-white/10", compact ? "p-2" : "p-3")}>
        <div className={cn("flex items-center rounded-xl bg-white/[0.05] ring-1 ring-white/[0.06]", compact ? "flex-col gap-2 px-1 py-2.5" : "gap-3 p-2.5")}>
          <Link
            href="/account"
            onClick={onNavigate}
            title={compact ? `${user.name} · ${user.roleLabel}` : "My account"}
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-xs font-bold text-white ring-2 ring-white/15 transition-transform hover:scale-105",
              TONE[user.tone].tile,
            )}
          >
            {user.name
              .split(/\s+/)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase())
              .join("")}
          </Link>
          {!compact && (
            <Link
              href="/account"
              onClick={onNavigate}
              className="min-w-0 flex-1 rounded-md outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-sky-400/50"
              title="My account"
            >
              <p className="truncate text-[13px] font-semibold text-white">{user.name}</p>
              <p className="truncate text-[11px] text-slate-400">{user.roleLabel}</p>
            </Link>
          )}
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

function SearchBox({ className, autoFocus, onDone }: { className?: string; autoFocus?: boolean; onDone?: () => void }) {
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
        if (term) onDone?.();
      }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find sample order, IO no., style or buyer…"
        aria-label="Search sample orders"
        type="search"
        enterKeyHint="search"
        autoFocus={autoFocus}
        className="h-10 w-full sm:h-9 rounded-xl border border-ink-200/80 bg-white/70 pr-3 pl-9 text-sm text-ink-800 shadow-[inset_0_1px_2px_rgb(16_24_40/0.04)] transition-all placeholder:text-ink-400 focus:border-brand/50 focus:bg-white focus:ring-4 focus:ring-brand/10 focus:outline-none"
      />
    </form>
  );
}

/** Phone bottom bar: the role's four main sections plus "More". Hidden on desktop and inside a chat conversation. */
function BottomNav({
  tabs,
  nav,
  pulse,
  pathname,
  moreOpen,
  onMore,
}: {
  tabs: NavItem[];
  nav: NavSection[];
  pulse: Pulse;
  pathname: string;
  moreOpen: boolean;
  onMore: () => void;
}) {
  const active = moreOpen ? "#more" : (activeHref(pathname, nav) ?? "");
  const onTab = tabs.some((t) => t.href === active);
  const restUnread = nav.flatMap((s) => s.items).some((i) => !tabs.includes(i) && i.badge && pulse[i.badge] > 0);
  const cell =
    "relative flex h-full flex-col items-center justify-center gap-1 rounded-2xl text-[10.5px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand/30";
  return (
    <nav
      data-bottom-nav
      aria-label="Quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(env(safe-area-inset-bottom),0.625rem)] lg:hidden [:root[data-chat-open]_&]:hidden"
    >
      <ul className="grid h-16 grid-cols-5 gap-1 rounded-[22px] border border-white/80 bg-white/[0.88] p-1.5 shadow-[0_14px_40px_-14px_rgb(16_24_40/0.4)] ring-1 ring-ink-900/[0.05] backdrop-blur-xl backdrop-saturate-150">
        {tabs.map((t) => {
          const on = t.href === active;
          const count = t.badge ? pulse[t.badge] : 0;
          return (
            <li key={t.href}>
              <Link href={t.href} aria-current={on ? "page" : undefined} className={cn(cell, on ? "text-brand" : "text-ink-500 active:text-ink-800")}>
                {on && <motion.span layoutId="bottom-tab" className="absolute inset-0 rounded-2xl bg-brand/[0.08]" transition={{ type: "spring", stiffness: 480, damping: 38 }} />}
                <span className={cn("relative [&_svg]:size-[21px]", on && "[&_svg]:stroke-[2.3]")}>
                  <Icon name={t.icon} />
                  {count > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-gradient-to-r from-rose-500 to-orange-500 px-1 text-center font-mono text-[9.5px] leading-4 font-bold text-white ring-2 ring-white">
                      {countLabel(count)}
                    </span>
                  )}
                </span>
                <span className="relative max-w-full truncate px-0.5">{t.short}</span>
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onMore}
            aria-expanded={moreOpen}
            aria-label="More sections and account"
            className={cn(cell, "w-full", moreOpen || (!onTab && active) ? "text-brand" : "text-ink-500")}
          >
            {(moreOpen || (!onTab && active)) && (
              <motion.span layoutId="bottom-tab" className="absolute inset-0 rounded-2xl bg-brand/[0.08]" transition={{ type: "spring", stiffness: 480, damping: 38 }} />
            )}
            <span className="relative">
              <LayoutGrid className="size-[21px]" aria-hidden />
              {restUnread && <span className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-rose-500 ring-2 ring-white" aria-hidden />}
            </span>
            <span className="relative">More</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Phone "More" sheet: every section as a tile grid, the account and sign out. */
function MoreSheet({ user, nav, tabs, pulse, onClose }: { user: ShellUser; nav: NavSection[]; tabs: NavItem[]; pulse: Pulse; onClose: () => void }) {
  const pathname = usePathname();
  const active = activeHref(pathname, nav);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <motion.div className="absolute inset-0 bg-ink-950/45 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className="scroll-none absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-[30px] bg-white/95 px-4 pt-2.5 pb-[calc(var(--bottom-nav)+0.75rem)] shadow-[0_-24px_60px_-24px_rgb(16_24_40/0.5)] backdrop-blur-xl"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 420, damping: 40 }}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-ink-200" aria-hidden />
        <Link href="/account" onClick={onClose} className="flex items-center gap-3 rounded-2xl bg-ink-50/80 p-3 ring-1 ring-ink-100 active:scale-[0.99]">
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br text-sm font-bold text-white shadow-md", TONE[user.tone].tile)}>
            {initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-bold text-ink-900">{user.name}</span>
            <span className="block truncate text-[12.5px] text-ink-500">
              {user.roleLabel} · @{user.username}
            </span>
          </span>
          <span className="flex items-center gap-0.5 text-[12.5px] font-semibold text-brand">
            Account <ChevronRight className="size-4" aria-hidden />
          </span>
        </Link>

        {nav.map((section) => (
          <section key={section.title} className="mt-5">
            <p className="mb-2 px-1 text-[11px] font-bold tracking-[0.14em] text-ink-400 uppercase">{section.title}</p>
            <ul className="grid grid-cols-3 gap-2">
              {section.items.map((item) => {
                const on = item.href === active;
                const count = item.badge ? pulse[item.badge] : 0;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onClose}
                      aria-current={on ? "page" : undefined}
                      className={cn(
                        "relative flex h-full flex-col items-center gap-2 rounded-2xl px-1.5 pt-3.5 pb-3 text-center ring-1 transition-colors active:scale-[0.98]",
                        on ? "bg-brand/[0.07] ring-brand/25" : "bg-white ring-ink-100 hover:bg-ink-50",
                      )}
                    >
                      <span className={cn("grid size-11 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-md [&_svg]:size-5", TONE[item.tone as Tone].tile)}>
                        <Icon name={item.icon} />
                      </span>
                      <span className={cn("text-[12px] leading-tight font-semibold", on ? "text-brand" : "text-ink-700")}>{item.label}</span>
                      {count > 0 && (
                        <span className="absolute top-2 right-2 min-w-5 rounded-full bg-gradient-to-r from-rose-500 to-orange-500 px-1 text-center font-mono text-[10px] leading-5 font-bold text-white">
                          {countLabel(count)}
                        </span>
                      )}
                      {tabs.includes(item) && <span className="sr-only">(also in the bottom bar)</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <form action={logout} className="mt-5">
          <button
            type="submit"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-rose-50 text-[14px] font-semibold text-rose-600 ring-1 ring-rose-100 active:scale-[0.99]"
          >
            <LogOut className="size-4" aria-hidden /> Sign out
          </button>
        </form>
      </motion.div>
    </div>
  );
}

export function AppShell({
  user,
  nav,
  today,
  collapsed: initialCollapsed = false,
  children,
}: {
  user: ShellUser;
  nav: NavSection[];
  today: string;
  /** The desktop sidebar starts minimised (remembered in the ukt_sidebar cookie). */
  collapsed?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const toggleSidebar = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `ukt_sidebar=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  };
  const pathname = usePathname();
  const pulse = usePulse(user.features.chat || user.features.notifications, pathname);

  // Close the drawer on navigation.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
    setSearching(false);
  }
  const tabs = phoneTabs(nav);

  // Full-height workspaces (the TNA board) get a slim frame and no footer.
  const fullBleed = pathname === "/md/tna";
  return (
    <div className="app-canvas min-h-dvh">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden overflow-hidden bg-gradient-to-b from-navy-900 via-navy-950 to-[#050a16] shadow-[8px_0_40px_-20px_rgb(7_14_29/0.6)] transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:block",
          collapsed ? "w-[84px]" : "w-[264px]",
        )}
      >
        <div aria-hidden className="pointer-events-none absolute -top-24 -left-24 size-72 rounded-full bg-sky-500/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 -right-28 size-72 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="relative h-full">
          <SidebarContent user={user} nav={nav} layoutKey="desk" pulse={pulse} compact={collapsed} />
        </div>
      </aside>
      <button
        type="button"
        onClick={toggleSidebar}
        aria-label={collapsed ? "Expand sidebar" : "Minimise sidebar"}
        aria-expanded={!collapsed}
        title={collapsed ? "Expand sidebar" : "Minimise sidebar"}
        className={cn(
          "fixed top-[30px] z-40 hidden size-7 place-items-center rounded-full border border-white/80 bg-white/90 text-ink-600 shadow-[0_6px_16px_-6px_rgb(16_24_40/0.5)] backdrop-blur transition-[left,transform,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-110 hover:text-brand active:scale-95 lg:grid",
          collapsed ? "left-[70px]" : "left-[250px]",
        )}
      >
        <ChevronsLeft className={cn("size-4 transition-transform duration-300", collapsed && "rotate-180")} />
      </button>

      {/* Phone: everything else (and the account) in a sheet from the bottom bar's "More" */}
      <AnimatePresence>{open && <MoreSheet user={user} nav={nav} tabs={tabs} pulse={pulse} onClose={() => setOpen(false)} />}</AnimatePresence>

      <div className={cn("flex min-h-dvh flex-col transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]", collapsed ? "lg:pl-[84px]" : "lg:pl-[264px]")}>
        {/* Top bar */}
        <header className="glass sticky top-0 z-20 border-b border-white/70 shadow-[0_1px_0_0_rgb(16_24_40/0.03)] max-lg:bg-white/[0.86]">
          <div className="flex h-14 items-center gap-2.5 px-4 md:px-8">
            <Link href={user.home} className="flex min-w-0 items-center gap-2.5 lg:hidden">
              <Monogram className="w-9 shrink-0" shine={false} />
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[14.5px] font-extrabold tracking-tight text-ink-900">{user.portal}</span>
                <span className="block truncate text-[11px] font-medium text-ink-500">{user.name}</span>
              </span>
            </Link>
            {user.canSearch && <SearchBox className="ml-auto hidden w-full max-w-sm sm:block lg:ml-0" />}
            {user.canSearch && (
              <button
                type="button"
                onClick={() => setSearching((v) => !v)}
                aria-expanded={searching}
                aria-label={searching ? "Close search" : "Search sample orders"}
                className={cn(
                  "ml-auto grid size-10 shrink-0 place-items-center rounded-xl border border-ink-200/70 bg-white/80 text-ink-600 transition-colors active:scale-95 sm:hidden",
                  searching && "border-brand/40 text-brand",
                )}
              >
                {searching ? <X className="size-4.5" aria-hidden /> : <Search className="size-4.5" aria-hidden />}
              </button>
            )}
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
                  "relative grid size-10 shrink-0 place-items-center rounded-xl border border-ink-200/70 bg-white/80 text-ink-600 transition-colors hover:border-brand/40 hover:text-brand active:scale-95 sm:size-9",
                  pathname === "/notifications" && "border-brand/40 text-brand",
                  !user.canSearch && "max-md:ml-auto",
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
          <AnimatePresence initial={false}>
            {searching && (
              <motion.div
                className="overflow-hidden sm:hidden"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="px-4 pb-3">
                  <SearchBox autoFocus onDone={() => setSearching(false)} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        {/* The chat fills the viewport: no page padding on phones and no footer. */}
        <main
          className={cn(
            "flex-1",
            pathname === "/chat"
              ? "md:px-8 md:pt-6"
              : fullBleed
                ? "px-3 pt-3 md:px-5 md:pt-5"
                : "px-4 pt-5 pb-[calc(1.5rem+var(--bottom-nav))] md:px-8 md:pt-8 md:pb-[calc(2rem+var(--bottom-nav))]",
          )}
        >
          {children}
        </main>

        {pathname !== "/chat" && !fullBleed && <footer className="hidden px-4 pb-6 text-[11px] text-ink-400 md:px-8 lg:block">UK Textiles · Sample Tracker</footer>}
      </div>

      <BottomNav tabs={tabs} pulse={pulse} pathname={pathname} nav={nav} moreOpen={open} onMore={() => setOpen((v) => !v)} />
    </div>
  );
}
