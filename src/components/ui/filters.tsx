"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { LoaderCircle, Search, X } from "lucide-react";
import { cn } from "@/lib/format";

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

/** Pills that set one search param (?tab=...). Counts are optional. */
export function FilterTabs({ param, options, className }: { param: string; options: Array<{ value: string; label: string; count?: number }>; className?: string }) {
  const { params, update, pending } = useQueryUpdater();
  const current = params.get(param) ?? options[0]?.value ?? "";
  return (
    <div className={cn("scroll-thin flex items-center gap-1 overflow-x-auto rounded-2xl bg-white/70 p-1 shadow-card ring-1 ring-ink-200/60", className)} role="tablist">
      {options.map((o) => {
        const on = o.value === current;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={on}
            onClick={() => update({ [param]: o.value === options[0]?.value ? null : o.value })}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-all",
              on ? "bg-ink-900 text-white shadow-md" : "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
            )}
          >
            {o.label}
            {o.count !== undefined && (
              <span className={cn("rounded-md px-1.5 font-mono text-[11px] tabular-nums", on ? "bg-white/20 text-white" : "bg-ink-100 text-ink-500")}>{o.count}</span>
            )}
          </button>
        );
      })}
      {pending && <LoaderCircle className="mx-2 size-4 shrink-0 animate-spin text-brand" aria-hidden />}
    </div>
  );
}

/** Select bound to a search param. */
export function FilterSelect({ param, options, placeholder, className, label }: { param: string; options: Array<{ value: string; label: string }>; placeholder: string; className?: string; label: string }) {
  const { params, update } = useQueryUpdater();
  return (
    <select
      aria-label={label}
      value={params.get(param) ?? ""}
      onChange={(e) => update({ [param]: e.target.value || null })}
      className={cn(
        "h-9 cursor-pointer rounded-xl border border-ink-200 bg-white/80 px-3 pr-8 text-[13px] font-medium text-ink-700 shadow-card transition-colors hover:border-ink-300 focus:border-brand/50 focus:ring-4 focus:ring-brand/10 focus:outline-none",
        className,
      )}
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** Search box bound to ?q= (submits on Enter, clears with ×). */
export function SearchInput({ placeholder = "Search…", className }: { placeholder?: string; className?: string }) {
  const { params, update, pending } = useQueryUpdater();
  const [value, setValue] = useState(params.get("q") ?? "");
  return (
    <form
      className={cn("relative", className)}
      onSubmit={(e) => {
        e.preventDefault();
        update({ q: value.trim() || null });
      }}
    >
      {pending ? (
        <LoaderCircle className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-brand" aria-hidden />
      ) : (
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
      )}
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-xl border border-ink-200 bg-white/80 pr-8 pl-9 text-[13px] text-ink-800 shadow-card transition-colors placeholder:text-ink-400 hover:border-ink-300 focus:border-brand/50 focus:ring-4 focus:ring-brand/10 focus:outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            setValue("");
            update({ q: null });
          }}
          className="absolute top-1/2 right-2 grid size-5 -translate-y-1/2 place-items-center rounded text-ink-400 hover:text-ink-700"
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
  if (pages <= 1) return <p className="px-1 text-xs text-ink-500">{total.toLocaleString("en-IN")} {label}</p>;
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

export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mb-5 flex flex-wrap items-center gap-2", className)}>{children}</div>;
}
