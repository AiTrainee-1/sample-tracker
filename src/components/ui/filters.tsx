"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { motion } from "motion/react";
import { Building2, ListFilter, LoaderCircle, Search, Tags, UserRound, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/format";
import { SelectMenu } from "./select-menu";

/** Updates one or more search params, keeping the rest (resets ?page). */
export function useQueryUpdater() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    if (!("page" in changes)) next.delete("page");
    const qs = next.toString();
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  return { params, update, pending };
}

/**
 * Segmented control bound to one search param (?tab=...). Counts are optional.
 * Phones: full width; up to three options share the row equally, more scroll sideways.
 */
export function FilterTabs({ param, options, className }: { param: string; options: Array<{ value: string; label: string; count?: number }>; className?: string }) {
  const { params, update, pending } = useQueryUpdater();
  const current = params.get(param) ?? options[0]?.value ?? "";
  const pillId = useId();
  const even = options.length <= 3;
  return (
    <div
      className={cn(
        "scroll-none relative flex w-full items-center gap-1 overflow-x-auto rounded-2xl bg-ink-900/[0.05] p-1 ring-1 ring-ink-900/[0.04] ring-inset sm:w-auto",
        !even && "snap-x",
        className,
      )}
      role="tablist"
    >
      {options.map((o) => {
        const on = o.value === current;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => update({ [param]: o.value === options[0]?.value ? null : o.value })}
            className={cn(
              "relative flex h-9 shrink-0 snap-start items-center justify-center gap-1.5 rounded-xl px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors duration-200 sm:h-8",
              even && "flex-1 sm:flex-none",
              on ? "text-ink-900" : "text-ink-500 hover:text-ink-800",
            )}
          >
            {on && (
              <motion.span
                layoutId={`tab-${pillId}`}
                className="absolute inset-0 rounded-xl bg-white shadow-[0_1px_2px_rgb(16_24_40/0.08),0_4px_12px_-4px_rgb(16_24_40/0.12)] ring-1 ring-ink-900/[0.06]"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative">{o.label}</span>
            {o.count !== undefined && (
              <span
                className={cn(
                  "relative min-w-5 rounded-full px-1.5 text-center font-mono text-[10.5px] leading-[18px] tabular-nums transition-colors",
                  on ? "bg-brand text-white" : "bg-ink-900/[0.06] text-ink-500",
                )}
              >
                {o.count}
              </span>
            )}
          </button>
        );
      })}
      {pending && <LoaderCircle className="mx-1.5 size-4 shrink-0 animate-spin text-brand" aria-hidden />}
    </div>
  );
}

const SELECT_ICONS: Record<string, LucideIcon> = { buyer: Building2, merch: UserRound, merchandiser: UserRound, kind: Tags, type: Tags, status: ListFilter };

/** Dropdown bound to a search param ("" = all). Two of them share a row on phones. */
export function FilterSelect({
  param,
  options,
  placeholder,
  className,
  label,
}: {
  param: string;
  options: Array<{ value: string; label: string }>;
  placeholder: string;
  className?: string;
  label: string;
}) {
  const { params, update } = useQueryUpdater();
  return (
    <div className={cn("min-w-0 max-sm:flex-1 max-sm:basis-[calc(50%-5px)] sm:w-52", className)}>
      <SelectMenu
        label={label}
        value={params.get(param) ?? ""}
        onChange={(v) => update({ [param]: v || null })}
        options={options}
        placeholder={placeholder}
        icon={SELECT_ICONS[param] ?? ListFilter}
        clearable
        highlightActive
      />
    </div>
  );
}

/** Search box bound to ?q=. Searches as you type (after a short pause) and on Enter; × clears. */
export function SearchInput({ placeholder = "Search…", className }: { placeholder?: string; className?: string }) {
  const { params, update, pending } = useQueryUpdater();
  const applied = params.get("q") ?? "";
  const [value, setValue] = useState(applied);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const apply = (v: string) => {
    if (timer.current) clearTimeout(timer.current);
    if (v.trim() !== applied) update({ q: v.trim() || null });
  };
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return (
    <form
      role="search"
      className={cn("group relative w-full", className)}
      onSubmit={(e) => {
        e.preventDefault();
        apply(value);
      }}
    >
      {pending ? (
        <LoaderCircle className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 animate-spin text-brand" aria-hidden />
      ) : (
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-400 transition-colors group-focus-within:text-brand" aria-hidden />
      )}
      <input
        type="search"
        enterKeyHint="search"
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => apply(v), 450);
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 w-full rounded-xl border border-ink-200/90 bg-white/85 pr-9 pl-10 text-[13.5px] text-ink-900 shadow-[0_1px_2px_rgb(16_24_40/0.05)] backdrop-blur transition-all placeholder:text-ink-400 hover:border-ink-300 focus:border-brand/50 focus:bg-white focus:ring-4 focus:ring-brand/10 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            setValue("");
            apply("");
          }}
          className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-full bg-ink-100 text-ink-500 transition-colors hover:bg-ink-200 hover:text-ink-800"
          aria-label="Clear search"
        >
          <X className="size-3.5" />
        </button>
      )}
    </form>
  );
}

/** Previous / next pagination using ?page=. */
export function Pager({ page, pages, total, label = "items" }: { page: number; pages: number; total: number; label?: string }) {
  const params = useSearchParams();
  const pathname = usePathname();
  if (pages <= 1)
    return (
      <p className="px-1 text-xs text-ink-500">
        {total.toLocaleString("en-IN")} {label}
      </p>
    );
  const href = (p: number) => {
    const next = new URLSearchParams(params.toString());
    if (p <= 1) next.delete("page");
    else next.set("page", String(p));
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
  const btn = "rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-700 shadow-card transition hover:border-brand/40 hover:text-brand";
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-xs text-ink-500">
        Page <b className="text-ink-800">{page}</b> of {pages} · {total.toLocaleString("en-IN")} {label}
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className={btn} scroll={false}>
            Previous
          </Link>
        ) : (
          <span className={cn(btn, "pointer-events-none opacity-40")}>Previous</span>
        )}
        {page < pages ? (
          <Link href={href(page + 1)} className={btn} scroll={false}>
            Next
          </Link>
        ) : (
          <span className={cn(btn, "pointer-events-none opacity-40")}>Next</span>
        )}
      </div>
    </div>
  );
}

/** Filters row: stacked full-width controls on phones, one wrapping row from sm up. */
export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mb-5 flex flex-wrap items-center gap-2.5 sm:gap-2", className)}>{children}</div>;
}
