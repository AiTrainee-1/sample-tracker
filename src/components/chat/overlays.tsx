"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronLeft, ChevronRight, Download, Forward, Search, Users, X } from "lucide-react";
import { Busy } from "@/components/ui/busy";
import { toast } from "sonner";
import { forwardMessage } from "@/app/actions/chat";
import { Avatar, buttonStyles } from "@/components/ui/primitives";
import { messagePreview, type AttachmentView, type ChatPerson, type MessageView, type RoomView } from "@/lib/chat-types";
import { cn } from "@/lib/format";
import { ROLE_INFO, isRole } from "@/lib/roles";

const noop = () => () => {};
function useMounted() {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

export function roleLabel(role: string) {
  return isRole(role) ? ROLE_INFO[role].label : "";
}
export function roleTone(role: string) {
  return role === "md" ? ("violet" as const) : ("indigo" as const);
}

/** Controlled modal (portal) used by the chat overlays. */
export function ChatModal({ open, onClose, title, icon, children }: { open: boolean; onClose: () => void; title: string; icon?: ReactNode; children: ReactNode }) {
  const mounted = useMounted();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div className="absolute inset-0 bg-ink-950/45 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className="relative flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/70 bg-white/97 shadow-popover sm:max-w-md sm:rounded-3xl"
            initial={{ opacity: 0, y: 30, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
          >
            <div className="flex items-center gap-3 border-b border-ink-100 px-5 py-4">
              {icon}
              <h2 className="flex-1 text-base font-extrabold tracking-tight text-ink-900">{title}</h2>
              <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label="Close">
                <X className="size-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative px-5 pt-4">
      <Search className="pointer-events-none absolute top-1/2 left-8 mt-2 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
      <input
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 w-full rounded-xl border border-ink-200 bg-white pr-3 pl-9 text-sm focus:border-brand/50 focus:ring-4 focus:ring-brand/10 focus:outline-none"
      />
    </div>
  );
}

/* ------------------------------------------------------------ new message */

export function PeoplePicker({ open, onClose, people, onPick }: { open: boolean; onClose: () => void; people: ChatPerson[]; onPick: (p: ChatPerson) => void }) {
  const [q, setQ] = useState("");
  const shown = people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <ChatModal open={open} onClose={onClose} title="New message">
      <SearchBox value={q} onChange={setQ} placeholder="Search people…" />
      <ul className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {shown.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-ink-50">
              <Avatar name={p.name} tone={roleTone(p.role)} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink-900">{p.name}</span>
                <span className="block text-xs text-ink-500">{roleLabel(p.role)}</span>
              </span>
            </button>
          </li>
        ))}
        {!shown.length && <li className="px-3 py-8 text-center text-sm text-ink-400">Nobody matches “{q}”.</li>}
      </ul>
    </ChatModal>
  );
}

/* ---------------------------------------------------------------- forward */

export function ForwardDialog({
  message,
  onClose,
  rooms,
  people,
  onDone,
}: {
  message: MessageView | null;
  onClose: () => void;
  rooms: RoomView[];
  people: ChatPerson[];
  onDone: () => void;
}) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();

  // People without a direct room yet are offered as new chats.
  const options = useMemo(() => {
    const withRoom = new Set(rooms.map((r) => r.other?.id).filter(Boolean) as string[]);
    return [
      ...rooms.map((r) => ({
        key: `room:${r.id}`,
        title: r.title,
        hint: r.kind === "team" ? `${r.members} members` : roleLabel(r.other?.role ?? ""),
        team: r.kind === "team",
        tone: roleTone(r.other?.role ?? ""),
      })),
      ...people.filter((p) => !withRoom.has(p.id)).map((p) => ({ key: `user:${p.id}`, title: p.name, hint: roleLabel(p.role), team: false, tone: roleTone(p.role) })),
    ];
  }, [rooms, people]);
  const shown = options.filter((o) => o.title.toLowerCase().includes(q.trim().toLowerCase()));

  const close = () => {
    setPicked(new Set());
    setQ("");
    onClose();
  };

  const submit = () => {
    if (!message || !picked.size) return;
    const keys = [...picked];
    start(async () => {
      const res = await forwardMessage(message.id, {
        conversationIds: keys.filter((k) => k.startsWith("room:")).map((k) => k.slice(5)),
        userIds: keys.filter((k) => k.startsWith("user:")).map((k) => k.slice(5)),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Forwarded to ${res.count} chat${res.count === 1 ? "" : "s"}`);
      onDone();
      close();
    });
  };

  return (
    <ChatModal open={!!message} onClose={close} title="Forward message" icon={<Forward className="size-5 text-brand" />}>
      {message && (
        <div className="mx-5 mt-4 rounded-xl border-l-4 border-brand/50 bg-ink-50 px-3 py-2 text-[13px] text-ink-700">
          <p className="text-[11px] font-bold text-ink-500">{message.forwardedFrom?.senderName ?? message.sender.name}</p>
          <p className="line-clamp-2">{messagePreview(message)}</p>
        </div>
      )}
      <SearchBox value={q} onChange={setQ} placeholder="Search chats and people…" />
      <ul className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {shown.map((o) => {
          const on = picked.has(o.key);
          return (
            <li key={o.key}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setPicked((prev) => {
                    const next = new Set(prev);
                    if (next.has(o.key)) next.delete(o.key);
                    else next.add(o.key);
                    return next;
                  })
                }
                className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors", on ? "bg-brand/[0.07]" : "hover:bg-ink-50")}
              >
                {o.team ? (
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-400 to-violet-500 text-white shadow-md ring-2 ring-white">
                    <Users className="size-4" />
                  </span>
                ) : (
                  <Avatar name={o.title} tone={o.tone} />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink-900">{o.title}</span>
                  <span className="block text-xs text-ink-500">{o.hint}</span>
                </span>
                <span className={cn("grid size-5 place-items-center rounded-md border-2 transition-colors", on ? "border-brand bg-brand text-white" : "border-ink-300")}>
                  {on && <Check className="size-3.5" />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-3 border-t border-ink-100 px-5 py-3.5">
        <span className="text-xs text-ink-500">{picked.size ? `${picked.size} selected` : "Pick one or more chats"}</span>
        <button type="button" onClick={submit} disabled={!picked.size || pending} className={buttonStyles("primary", "sm")}>
          {pending ? (
            <Busy eta={2} label="Forwarding…" />
          ) : (
            <>
              <Forward /> Forward
            </>
          )}
        </button>
      </div>
    </ChatModal>
  );
}

/* --------------------------------------------------------------- lightbox */

export function Lightbox({ images, index, onClose, onIndex }: { images: AttachmentView[]; index: number; onClose: () => void; onIndex: (i: number) => void }) {
  const mounted = useMounted();
  const open = images.length > 0;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") onIndex(Math.min(images.length - 1, index + 1));
      if (e.key === "ArrowLeft") onIndex(Math.max(0, index - 1));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, images.length, index, onClose, onIndex]);
  if (!mounted) return null;
  const img = images[index];
  return createPortal(
    <AnimatePresence>
      {open && img && (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-ink-950/90 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Photo"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- streamed upload, not a static asset */}
          <img src={img.url} alt={img.name} className="max-h-[85dvh] max-w-[92vw] rounded-xl object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
          <div className="absolute top-4 right-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
            <a href={`${img.url}?download=1`} className="grid size-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Download photo">
              <Download className="size-5" />
            </a>
            <button type="button" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Close">
              <X className="size-5" />
            </button>
          </div>
          {images.length > 1 && (
            <>
              <button
                type="button"
                disabled={index === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  onIndex(index - 1);
                }}
                className="absolute left-4 grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30"
                aria-label="Previous photo"
              >
                <ChevronLeft className="size-6" />
              </button>
              <button
                type="button"
                disabled={index === images.length - 1}
                onClick={(e) => {
                  e.stopPropagation();
                  onIndex(index + 1);
                }}
                className="absolute right-4 grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30"
                aria-label="Next photo"
              >
                <ChevronRight className="size-6" />
              </button>
              <p className="absolute bottom-5 rounded-full bg-white/10 px-3 py-1 font-mono text-xs text-white">
                {index + 1} / {images.length}
              </p>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
