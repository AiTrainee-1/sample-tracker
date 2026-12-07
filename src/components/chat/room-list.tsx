"use client";

import { useState } from "react";
import { MessageSquarePlus, Search, Users } from "lucide-react";
import { Avatar } from "@/components/ui/primitives";
import type { RoomView } from "@/lib/chat-types";
import { addDaysISO, cn, formatDateShort, formatTime, formatWeekday, todayISO } from "@/lib/format";
import { roleLabel, roleTone } from "./overlays";
import { useToday } from "./message-list";

function countLabel(n: number) {
  return n > 99 ? "99+" : String(n);
}

export function RoomList({ rooms, activeId, onOpen, onNew }: { rooms: RoomView[]; activeId: string; onOpen: (id: string) => void; onNew: () => void }) {
  const [q, setQ] = useState("");
  const today = useToday();
  const query = q.trim().toLowerCase();
  const shown = query ? rooms.filter((r) => r.title.toLowerCase().includes(query) || r.lastMessagePreview.toLowerCase().includes(query)) : rooms;

  const when = (iso: string | null) => {
    if (!iso || !today) return "";
    const day = todayISO(new Date(iso));
    if (day === today) return formatTime(iso);
    if (day === addDaysISO(today, -1)) return "Yesterday";
    if (day > addDaysISO(today, -7)) return formatWeekday(day).split(",")[0] ?? "";
    return formatDateShort(day);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 px-4 pt-4 pb-3">
        <h2 className="flex-1 text-lg font-extrabold tracking-tight text-ink-900">Chats</h2>
        <button
          type="button"
          onClick={onNew}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-br from-brand to-indigo-600 px-3 text-[13px] font-semibold text-white shadow-md shadow-brand/25 hover:brightness-110"
        >
          <MessageSquarePlus className="size-4" aria-hidden />
          New
        </button>
      </div>
      <div className="relative px-4 pb-3">
        <Search className="pointer-events-none absolute top-1/2 left-7 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search chats"
          aria-label="Search chats"
          className="h-9 w-full rounded-xl border border-ink-200 bg-ink-50/60 pr-3 pl-9 text-sm focus:border-brand/50 focus:bg-white focus:ring-4 focus:ring-brand/10 focus:outline-none"
        />
      </div>
      <ul className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {shown.map((r) => {
          const active = r.id === activeId;
          return (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onOpen(r.id)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "group flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors",
                  active ? "bg-brand/[0.08] ring-1 ring-brand/15" : "hover:bg-ink-50",
                )}
              >
                {r.kind === "team" ? (
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-sky-400 via-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-500/25">
                    <Users className="size-5" aria-hidden />
                  </span>
                ) : (
                  <span className="shrink-0">
                    <Avatar name={r.title} tone={roleTone(r.other?.role ?? "")} size="lg" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className={cn("min-w-0 flex-1 truncate text-[14px] text-ink-900", r.unread ? "font-extrabold" : "font-semibold")}>{r.title}</span>
                    <span className={cn("shrink-0 text-[11px] tabular-nums", r.unread ? "font-bold text-brand" : "text-ink-400")}>{when(r.lastMessageAt)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className={cn("min-w-0 flex-1 truncate text-[12.5px]", r.unread ? "font-medium text-ink-700" : "text-ink-500")}>
                      {r.lastMessagePreview ||
                        (r.kind === "team" ? `${r.members} merchandisers & MDs` : r.other?.role ? `${roleLabel(r.other.role)} · say hello 👋` : "No messages yet")}
                    </span>
                    {r.unread > 0 && (
                      <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand to-indigo-600 px-1.5 text-[10.5px] font-bold text-white tabular-nums shadow-sm">
                        {countLabel(r.unread)}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="px-3 py-10 text-center text-sm text-ink-400">No chats match “{q}”.</li>}
        {!query && rooms.length === 1 && (
          <li className="mx-2 mt-3 rounded-2xl border border-dashed border-ink-200 px-4 py-4 text-center text-[12.5px] text-ink-500">
            Start a private chat with anyone on the team using <b>New</b>.
          </li>
        )}
      </ul>
    </div>
  );
}
