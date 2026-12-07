"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from "react";
import { ChevronLeft, ImagePlus, Trash2, Users } from "lucide-react";
import { Busy } from "@/components/ui/busy";
import { toast } from "sonner";
import { deleteMessage, markRead, openDirect, sendMessage, toggleReaction } from "@/app/actions/chat";
import { Avatar, buttonStyles } from "@/components/ui/primitives";
import type { ChatPerson, MessageView, ReactionView, RoomView, SyncResponse } from "@/lib/chat-types";
import { messagePreview } from "@/lib/chat-types";
import { cn } from "@/lib/format";
import { Composer, type ComposerSend } from "./composer";
import { MessageList } from "./message-list";
import { ChatModal, ForwardDialog, PeoplePicker, roleLabel, roleTone } from "./overlays";
import { RoomList } from "./room-list";

const POLL_MS = 2_500;
/** A room not synced for this long is reloaded from its latest page instead of diffed. */
const STALE_MS = 120_000;

type RoomStore = { messages: MessageView[]; hasMore: boolean; loaded: boolean; loadingOlder: boolean };

/* --------------------------------------------------------------- helpers */

const byTime = (a: MessageView, b: MessageView) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/**
 * Merge messages from the server into what is shown. Known messages are
 * replaced when the server copy is newer; unknown ones are added unless they
 * are older than the oldest loaded message (a reaction on a message from an
 * unloaded page) — history pages pass allowOlder.
 */
function mergeMessages(current: MessageView[], incoming: MessageView[], allowOlder: boolean): MessageView[] {
  if (!incoming.length) return current;
  const oldest = current[0]?.createdAt;
  const map = new Map(current.map((m) => [m.id, m]));
  let changed = false;
  for (const m of incoming) {
    const have = map.get(m.id);
    if (have) {
      if (m.updatedAt > have.updatedAt) {
        map.set(m.id, m);
        changed = true;
      }
    } else if (allowOlder || !oldest || m.createdAt >= oldest) {
      map.set(m.id, m);
      changed = true;
    }
  }
  return changed ? [...map.values()].sort(byTime) : current;
}

/** Team room first, then direct rooms by latest message. */
function sortRooms(rooms: RoomView[]): RoomView[] {
  return [...rooms].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "team" ? -1 : 1;
    return (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? "");
  });
}

function toggleLocal(reactions: ReactionView[], emoji: string, myName: string): ReactionView[] {
  const hit = reactions.find((r) => r.emoji === emoji);
  if (!hit) return [...reactions, { emoji, count: 1, mine: true, names: [myName] }];
  if (hit.mine) {
    return reactions.map((r) => (r.emoji === emoji ? { ...r, count: r.count - 1, mine: false, names: r.names.filter((n) => n !== myName) } : r)).filter((r) => r.count > 0);
  }
  return reactions.map((r) => (r.emoji === emoji ? { ...r, count: r.count + 1, mine: true, names: [...r.names, myName] } : r));
}

const desktopQuery = "(min-width: 768px)";
function subscribeDesktop(cb: () => void) {
  const mq = window.matchMedia(desktopQuery);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
function useDesktop() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(desktopQuery).matches,
    () => false,
  );
}

function hasFiles(e: DragEvent) {
  return Array.from(e.dataTransfer.types).includes("Files");
}

/* ------------------------------------------------------------------ app */

export function ChatApp({
  me,
  people,
  initial,
  initialFocus,
  initialView,
}: {
  me: ChatPerson;
  /** Active merchandisers and MDs, not including me. */
  people: ChatPerson[];
  initial: SyncResponse;
  initialFocus: string | null;
  initialView: "list" | "chat";
}) {
  const [rooms, setRooms] = useState<RoomView[]>(initial.rooms);
  const [activeId, setActiveId] = useState(initial.roomId);
  const [store, setStore] = useState<Record<string, RoomStore>>({
    [initial.roomId]: { messages: initial.messages, hasMore: initial.hasMore, loaded: true, loadingOlder: false },
  });
  const [view, setView] = useState<"list" | "chat">(initialView);
  // Phones: an open conversation takes the whole screen, so the shell hides its bottom bar.
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-chat-open", view === "chat");
    return () => root.removeAttribute("data-chat-open");
  }, [view]);
  const [focusId, setFocusId] = useState<string | null>(initialFocus);
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);
  const [forwarding, setForwarding] = useState<MessageView | null>(null);
  const [deleting, setDeleting] = useState<MessageView | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);
  const [picking, setPicking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const desktop = useDesktop();

  /** Per room: the server time of the last sync (the next `since`) and when it happened on this device. */
  const cursors = useRef<Record<string, { since: string; at: number }>>({});
  const dropRef = useRef<((files: File[]) => void) | null>(null);
  const dragDepth = useRef(0);

  // The server-rendered first page counts as a sync.
  useEffect(() => {
    cursors.current[initial.roomId] ??= { since: initial.serverTime, at: Date.now() };
  }, [initial.roomId, initial.serverTime]);

  const room = rooms.find((r) => r.id === activeId) ?? null;
  const current = store[activeId];
  const viewing = desktop || view === "chat";
  const lastId = current?.messages.at(-1)?.id;

  /* ------------------------------------------------------- store updates */

  const apply = useCallback((data: SyncResponse, mode: "latest" | "since" | "older") => {
    const nextRooms = sortRooms(data.rooms);
    setRooms((prev) => (JSON.stringify(prev) === JSON.stringify(nextRooms) ? prev : nextRooms));
    if (mode !== "older") cursors.current[data.roomId] = { since: data.serverTime, at: Date.now() };
    setStore((prev) => {
      const cur = prev[data.roomId];
      let next: RoomStore;
      if (!cur || !cur.loaded || mode === "latest") {
        next = { messages: data.messages, hasMore: data.hasMore, loaded: true, loadingOlder: false };
      } else if (mode === "older") {
        next = { ...cur, messages: mergeMessages(cur.messages, data.messages, true), hasMore: data.hasMore, loadingOlder: false };
      } else {
        const messages = mergeMessages(cur.messages, data.messages, false);
        if (messages === cur.messages) return prev;
        next = { ...cur, messages };
      }
      return { ...prev, [data.roomId]: next };
    });
  }, []);

  /** Put a message the server just returned in place (or add it). */
  const putMessage = useCallback((m: MessageView) => {
    setStore((prev) => {
      const cur = prev[m.conversationId];
      if (!cur) return prev;
      const exists = cur.messages.some((x) => x.id === m.id);
      const messages = exists ? cur.messages.map((x) => (x.id === m.id ? m : x)) : [...cur.messages, m].sort(byTime);
      return { ...prev, [m.conversationId]: { ...cur, messages } };
    });
  }, []);

  /* ------------------------------------------------------------- polling */

  useEffect(() => {
    let stopped = false;
    let inFlight = false;
    let timer: number | undefined;
    const roomId = activeId;

    const tick = async () => {
      window.clearTimeout(timer);
      if (stopped || inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      const cursor = cursors.current[roomId];
      const fresh = !!cursor && Date.now() - cursor.at < STALE_MS;
      const params = new URLSearchParams({ c: roomId });
      if (fresh) params.set("since", cursor.since);
      try {
        const res = await fetch(`/api/chat/sync?${params}`, { cache: "no-store" });
        if (res.status === 401) {
          stopped = true;
          toast.error("Your session has ended. Please sign in again.");
          return;
        }
        if (res.ok && !stopped) apply((await res.json()) as SyncResponse, fresh ? "since" : "latest");
      } catch {
        // Offline or the server restarted: try again on the next tick.
      } finally {
        inFlight = false;
      }
      if (!stopped && document.visibilityState === "visible") timer = window.setTimeout(tick, POLL_MS);
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    // Sync straight away when switching rooms (unless this room was synced a moment ago).
    const last = cursors.current[roomId];
    timer = window.setTimeout(tick, last && Date.now() - last.at < POLL_MS ? POLL_MS : 0);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [activeId, apply]);

  // Mark the room read while it is on screen and tell the shell badges.
  useEffect(() => {
    if (!viewing || !lastId) return;
    let cancelled = false;
    const run = () => {
      if (document.visibilityState !== "visible") return;
      markRead(activeId)
        .then(() => {
          if (!cancelled) window.dispatchEvent(new Event("pulse-refresh"));
        })
        .catch(() => {});
    };
    run();
    document.addEventListener("visibilitychange", run);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", run);
    };
  }, [activeId, lastId, viewing]);

  /* ------------------------------------------------------------- actions */

  const openRoom = useCallback((id: string) => {
    setActiveId(id);
    setView("chat");
    setReplyTo(null);
    setFocusId(null);
    window.history.replaceState(null, "", `/chat?c=${encodeURIComponent(id)}`);
  }, []);

  const backToList = () => {
    setView("list");
    window.history.replaceState(null, "", "/chat");
  };

  const loadOlder = useCallback(() => {
    const roomId = activeId;
    const s = store[roomId];
    const oldest = s?.messages[0];
    if (!s || !oldest || !s.hasMore || s.loadingOlder) return;
    setStore((prev) => ({ ...prev, [roomId]: { ...prev[roomId]!, loadingOlder: true } }));
    const params = new URLSearchParams({ c: roomId, before: oldest.createdAt });
    fetch(`/api/chat/sync?${params}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load older messages");
        apply((await res.json()) as SyncResponse, "older");
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Could not load older messages");
        setStore((prev) => ({ ...prev, [roomId]: { ...prev[roomId]!, loadingOlder: false } }));
      });
  }, [activeId, store, apply]);

  const onFocusDone = useCallback(() => setFocusId(null), []);

  const send: ComposerSend = async ({ text, mentionIds, attachments }) => {
    const roomId = activeId;
    try {
      const res = await sendMessage({ conversationId: roomId, text, mentionIds, attachments, replyToId: replyTo?.id ?? null });
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      setReplyTo(null);
      putMessage(res.message);
      setRooms((list) => sortRooms(list.map((r) => (r.id === roomId ? { ...r, lastMessageAt: res.message.createdAt, lastMessagePreview: messagePreview(res.message) } : r))));
      return true;
    } catch {
      toast.error("Could not send — check your connection and try again.");
      return false;
    }
  };

  const react = async (m: MessageView, emoji: string) => {
    putMessage({ ...m, reactions: toggleLocal(m.reactions, emoji, me.name) });
    try {
      const res = await toggleReaction(m.id, emoji);
      if (res.ok) putMessage(res.message);
      else {
        putMessage(m);
        toast.error(res.error);
      }
    } catch {
      putMessage(m);
      toast.error("Could not update the reaction");
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusyDelete(true);
    try {
      const res = await deleteMessage(deleting.id);
      if (res.ok) {
        putMessage(res.message);
        if (replyTo?.id === deleting.id) setReplyTo(null);
        setDeleting(null);
      } else toast.error(res.error);
    } catch {
      toast.error("Could not delete the message");
    } finally {
      setBusyDelete(false);
    }
  };

  const startDirect = async (p: ChatPerson) => {
    setPicking(false);
    const existing = rooms.find((r) => r.kind === "direct" && r.other?.id === p.id);
    if (existing) return openRoom(existing.id);
    try {
      const res = await openDirect(p.id);
      if (!res.ok) return void toast.error(res.error);
      setRooms((list) =>
        list.some((r) => r.id === res.conversationId)
          ? list
          : sortRooms([...list, { id: res.conversationId, key: "", kind: "direct", title: p.name, other: p, members: 2, lastMessageAt: null, lastMessagePreview: "", unread: 0 }]),
      );
      openRoom(res.conversationId);
    } catch {
      toast.error("Could not open the chat");
    }
  };

  /* ---------------------------------------------------------- drag & drop */

  const onDragEnter = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };
  const onDragLeave = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) dropRef.current?.(files);
  };

  /* --------------------------------------------------------------- render */

  const shownRooms = viewing ? rooms.map((r) => (r.id === activeId && r.unread ? { ...r, unread: 0 } : r)) : rooms;
  const mentionPeople = room?.kind === "direct" ? people.filter((p) => p.id === room.other?.id) : people;
  const subtitle = !room
    ? ""
    : room.kind === "team"
      ? `${room.members} members · every merchandiser and MD`
      : room.other?.role
        ? roleLabel(room.other.role)
        : "No longer on the team";

  return (
    <div className="flex h-full min-h-0 overflow-hidden rounded-none border-ink-200/70 bg-white/80 shadow-card backdrop-blur md:rounded-3xl md:border">
      {/* Rooms */}
      <aside className={cn("w-full min-h-0 flex-col border-ink-100 md:flex md:w-80 md:border-r lg:w-[340px]", view === "chat" ? "hidden" : "flex")}>
        <RoomList rooms={shownRooms} activeId={viewing ? activeId : ""} onOpen={openRoom} onNew={() => setPicking(true)} />
      </aside>

      {/* Conversation */}
      <section
        className={cn("relative min-h-0 min-w-0 flex-1 flex-col bg-gradient-to-b from-ink-50/40 to-white md:flex", view === "list" ? "hidden" : "flex")}
        onDragEnter={onDragEnter}
        onDragOver={(e) => hasFiles(e) && e.preventDefault()}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        aria-label={room ? `Chat: ${room.title}` : "Chat"}
      >
        <header className="flex items-center gap-3 border-b border-ink-100 bg-white/85 px-3 py-2.5 backdrop-blur md:px-5 md:py-3">
          <button
            type="button"
            onClick={backToList}
            className="grid size-9 place-items-center rounded-xl text-ink-500 hover:bg-ink-100 hover:text-ink-800 md:hidden"
            aria-label="Back to chats"
          >
            <ChevronLeft className="size-5" />
          </button>
          {room?.kind === "direct" ? (
            <Avatar name={room.title} tone={roleTone(room.other?.role ?? "")} />
          ) : (
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-sky-400 via-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-500/25">
              <Users className="size-5" aria-hidden />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-extrabold tracking-tight text-ink-900">{room?.title ?? "Chat"}</h1>
            <p className="truncate text-xs text-ink-500">{subtitle}</p>
          </div>
        </header>

        <MessageList
          me={me}
          roomId={activeId}
          messages={current?.messages ?? []}
          loaded={!!current?.loaded}
          hasMore={!!current?.hasMore}
          loadingOlder={!!current?.loadingOlder}
          focusId={focusId}
          onFocusDone={onFocusDone}
          onFocus={setFocusId}
          onLoadOlder={loadOlder}
          onReact={(m, emoji) => void react(m, emoji)}
          onReply={setReplyTo}
          onForward={setForwarding}
          onDelete={setDeleting}
          empty={
            room?.kind === "direct" ? (
              <>
                <p className="text-[15px] font-bold text-ink-800">This is the start of your chat with {room.title}</p>
                <p className="mt-1 text-sm text-ink-500">Only the two of you can see these messages.</p>
              </>
            ) : (
              <>
                <p className="text-[15px] font-bold text-ink-800">Say hello to the team 👋</p>
                <p className="mt-1 text-sm text-ink-500">Every merchandiser and MD sees this room. Type @ to mention someone.</p>
              </>
            )
          }
        />

        <Composer
          key={activeId}
          people={mentionPeople}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
          onSend={send}
          dropRef={dropRef}
          placeholder={room?.kind === "direct" ? `Message ${room.title}` : "Message the team"}
        />

        {dragging && (
          <div className="pointer-events-none absolute inset-3 z-20 grid place-items-center rounded-3xl border-2 border-dashed border-brand/60 bg-brand/[0.06] backdrop-blur-[2px]">
            <div className="text-center">
              <ImagePlus className="mx-auto size-8 text-brand" aria-hidden />
              <p className="mt-2 text-sm font-bold text-brand">Drop photos to attach</p>
            </div>
          </div>
        )}
      </section>

      <PeoplePicker open={picking} onClose={() => setPicking(false)} people={people} onPick={(p) => void startDirect(p)} />
      <ForwardDialog message={forwarding} onClose={() => setForwarding(null)} rooms={rooms} people={people} onDone={() => setForwarding(null)} />
      <ChatModal
        open={!!deleting}
        onClose={() => !busyDelete && setDeleting(null)}
        title="Delete message?"
        icon={
          <span className="grid size-9 place-items-center rounded-xl bg-rose-50 text-rose-600">
            <Trash2 className="size-4.5" aria-hidden />
          </span>
        }
      >
        <div className="px-5 py-4 text-sm text-ink-600">
          <p>It will be removed for everyone in this chat. This can’t be undone.</p>
          {deleting && <p className="mt-3 truncate rounded-xl bg-ink-50 px-3 py-2 text-ink-700 ring-1 ring-ink-100">{messagePreview(deleting) || "Message"}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-ink-100 px-5 py-3">
          <button type="button" onClick={() => setDeleting(null)} disabled={busyDelete} className={buttonStyles("ghost", "sm")}>
            Cancel
          </button>
          <button type="button" onClick={() => void confirmDelete()} disabled={busyDelete} className={buttonStyles("danger", "sm")}>
            {busyDelete ? (
              <Busy eta={2} label="Deleting…" />
            ) : (
              <>
                <Trash2 /> Delete
              </>
            )}
          </button>
        </div>
      </ChatModal>
    </div>
  );
}
