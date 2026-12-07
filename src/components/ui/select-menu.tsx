"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Search, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/format";

export type SelectOption = { value: string; label: string; hint?: string };

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  /** Shown when nothing is picked; also the first row of the list when `clearable` (value ""). */
  placeholder: string;
  /** Accessible name, and the title of the phone sheet. */
  label: string;
  icon?: LucideIcon;
  /** Adds the placeholder as an "all / none" row that sets the value to "". */
  clearable?: boolean;
  /** Filters: tint the button once something other than "all" is picked. */
  highlightActive?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  /** Trigger height. */
  size?: "md" | "lg";
  describedBy?: string;
};

const PHONE = "(max-width: 767.98px)";

/**
 * A modern replacement for <select>: a popover list on larger screens and a bottom sheet on phones.
 * Keyboard: Enter/Space/↓ opens, ↑↓ move, Enter picks, Esc closes; long lists get a search box.
 */
export function SelectMenu({
  value,
  onChange,
  options,
  placeholder,
  label,
  icon: Icon,
  clearable = false,
  highlightActive = false,
  invalid,
  disabled,
  id,
  className,
  size = "md",
  describedBy,
}: Props) {
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean; maxH: number } | null>(null);

  const rows = useMemo(() => (clearable ? [{ value: "", label: placeholder }, ...options] : options), [clearable, options, placeholder]);
  const searchable = options.length > 8;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((r) => r.label.toLowerCase().includes(q) || r.hint?.toLowerCase().includes(q)) : rows;
  }, [rows, query]);
  const current = options.find((o) => o.value === value);
  const isSet = highlightActive && value !== "" && !!current;

  const place = () => {
    const el = trigger.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 260 && above > below;
    setPos({
      left: Math.min(r.left, innerWidth - Math.max(r.width, 240) - 8),
      top: up ? r.top - 6 : r.bottom + 6,
      width: Math.max(r.width, 240),
      up,
      maxH: Math.min(340, up ? above : below),
    });
  };

  const show = () => {
    if (disabled) return;
    const phone = matchMedia(PHONE).matches;
    setSheet(phone);
    if (!phone) place();
    setQuery("");
    setActive(
      Math.max(
        0,
        rows.findIndex((r) => r.value === value),
      ),
    );
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };
  const pick = (v: string) => {
    if (v !== value) onChange(v);
    close();
  };

  // Keep the popover glued to its button while the page scrolls or resizes.
  useEffect(() => {
    if (!open || sheet) return;
    const on = () => place();
    addEventListener("scroll", on, true);
    addEventListener("resize", on);
    return () => {
      removeEventListener("scroll", on, true);
      removeEventListener("resize", on);
    };
  }, [open, sheet]);

  // Phone sheet: no page scroll behind it.
  useEffect(() => {
    if (!open || !sheet) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, sheet]);

  const onKey = (e: ReactKeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    if (e.key === "Escape") {
      // Keep a dialog underneath open: Escape closes only the list.
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(shown.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : shown.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const r = shown[active];
      if (r) pick(r.value);
    } else if (e.key === "Tab") {
      close(false);
    }
  };

  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={onKey}
        className={cn(
          "group relative inline-flex w-full min-w-0 items-center gap-2.5 rounded-xl border text-left text-[13.5px] font-medium shadow-[0_1px_2px_rgb(16_24_40/0.05)] transition-all duration-200 outline-none",
          "focus-visible:border-brand/60 focus-visible:ring-4 focus-visible:ring-brand/12 disabled:cursor-not-allowed disabled:opacity-60",
          size === "lg" ? "h-11 px-3.5" : "h-10 px-3",
          invalid
            ? "border-rose-300 bg-white text-ink-900"
            : isSet
              ? "border-brand/35 bg-brand/[0.06] text-brand hover:border-brand/50"
              : "border-ink-200/90 bg-white/85 text-ink-800 backdrop-blur hover:border-ink-300 hover:bg-white",
          open && "border-brand/50 ring-4 ring-brand/10",
          className,
        )}
      >
        {Icon && <Icon className={cn("size-4 shrink-0 transition-colors", isSet ? "text-brand" : "text-ink-400 group-hover:text-ink-500")} aria-hidden />}
        <span className={cn("min-w-0 flex-1 truncate", !current && !isSet && "text-ink-500")}>{current?.label ?? placeholder}</span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform duration-200", isSet ? "text-brand" : "text-ink-400", open && "rotate-180")} aria-hidden />
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open &&
              (sheet ? (
                <div key="sheet" className="fixed inset-0 z-[70]" onKeyDown={onKey}>
                  <motion.div
                    className="absolute inset-0 bg-ink-950/45 backdrop-blur-[2px]"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => close()}
                  />
                  <motion.div
                    role="dialog"
                    aria-label={label}
                    className="absolute inset-x-0 bottom-0 flex max-h-[78dvh] flex-col rounded-t-[28px] bg-white pb-[max(env(safe-area-inset-bottom),0.75rem)] shadow-[0_-20px_50px_-20px_rgb(16_24_40/0.45)]"
                    initial={{ y: "100%" }}
                    animate={{ y: 0 }}
                    exit={{ y: "100%" }}
                    transition={{ type: "spring", stiffness: 420, damping: 40 }}
                  >
                    <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-ink-200" aria-hidden />
                    <div className="flex items-center justify-between gap-3 px-5 pt-3 pb-2">
                      <p className="text-[16px] font-extrabold tracking-tight text-ink-900">{label}</p>
                      <button
                        type="button"
                        onClick={() => close()}
                        className="grid size-9 place-items-center rounded-full bg-ink-100 text-ink-500 active:scale-95"
                        aria-label="Close"
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                    {searchable && <ListSearch value={query} onChange={setQuery} className="mx-5 mb-2" autoFocus={false} />}
                    <List id={listId} rows={shown} value={value} active={active} setActive={setActive} onPick={pick} big />
                  </motion.div>
                </div>
              ) : (
                pos && (
                  <div key="pop" className="fixed inset-0 z-[70]" onMouseDown={(e) => e.target === e.currentTarget && close(false)} onKeyDown={onKey}>
                    <motion.div
                      className={cn(
                        "absolute flex flex-col overflow-hidden rounded-2xl border border-white/80 bg-white/95 shadow-[0_24px_50px_-18px_rgb(16_24_40/0.35)] ring-1 ring-ink-900/5 backdrop-blur-xl",
                        pos.up && "-translate-y-full",
                      )}
                      style={{ left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxH, transformOrigin: pos.up ? "bottom" : "top" }}
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    >
                      {searchable && <ListSearch value={query} onChange={setQuery} className="m-2 mb-1" autoFocus />}
                      <List id={listId} rows={shown} value={value} active={active} setActive={setActive} onPick={pick} />
                    </motion.div>
                  </div>
                )
              ))}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}

/** Key handling comes from the panel around it (the events bubble up to it). */
function ListSearch({ value, onChange, className, autoFocus }: { value: string; onChange: (v: string) => void; className?: string; autoFocus: boolean }) {
  return (
    <label className={cn("relative block shrink-0", className)}>
      <span className="sr-only">Search the list</span>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
      <input
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search…"
        className="h-10 w-full rounded-xl border border-ink-200 bg-ink-50/60 pr-3 pl-9 text-[14px] text-ink-900 placeholder:text-ink-400 focus:border-brand/50 focus:bg-white focus:ring-4 focus:ring-brand/10 focus:outline-none"
      />
    </label>
  );
}

function List({
  id,
  rows,
  value,
  active,
  setActive,
  onPick,
  big,
}: {
  id: string;
  rows: SelectOption[];
  value: string;
  active: number;
  setActive: (i: number) => void;
  onPick: (v: string) => void;
  big?: boolean;
}) {
  const ref = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    ref.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  if (!rows.length) return <p className="px-4 py-6 text-center text-sm text-ink-400">Nothing matches.</p>;
  return (
    <ul ref={ref} id={id} role="listbox" className={cn("scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain", big ? "px-3 pb-2" : "p-1.5")}>
      {rows.map((r, i) => {
        const on = r.value === value;
        return (
          <li
            key={r.value || "__all"}
            id={`${id}-${i}`}
            data-i={i}
            role="option"
            aria-selected={on}
            onMouseEnter={() => setActive(i)}
            onClick={() => onPick(r.value)}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-xl transition-colors",
              big ? "min-h-12 px-3 text-[15px]" : "min-h-9 px-2.5 text-[13.5px]",
              i === active ? "bg-ink-100/80" : "",
              on ? "font-semibold text-brand" : "text-ink-800",
            )}
          >
            <span className="min-w-0 flex-1 py-1.5">
              <span className="block truncate">{r.label}</span>
              {r.hint && <span className="block truncate text-[11.5px] font-normal text-ink-400">{r.hint}</span>}
            </span>
            <Check className={cn("size-4 shrink-0 text-brand transition-opacity", on ? "opacity-100" : "opacity-0")} aria-hidden />
          </li>
        );
      })}
    </ul>
  );
}

/** Form version: posts its value through a hidden input, so it drops into server-action forms like a <select>. */
export function FormSelect({
  name,
  defaultValue,
  onValueChange,
  ...rest
}: Omit<Props, "value" | "onChange"> & { name: string; defaultValue?: string; onValueChange?: (v: string) => void }) {
  const [value, setValue] = useState(defaultValue ?? "");
  return (
    <>
      <input type="hidden" name={name} value={value} />
      <SelectMenu
        {...rest}
        value={value}
        onChange={(v) => {
          setValue(v);
          onValueChange?.(v);
        }}
      />
    </>
  );
}
