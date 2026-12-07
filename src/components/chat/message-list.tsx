"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowDown, CornerUpLeft, Forward, LoaderCircle, MessagesSquare, SmilePlus, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/primitives";
import { REACTIONS } from "@/lib/domain";
import type { AttachmentView, ChatPerson, MessageView } from "@/lib/chat-types";
import { addDaysISO, cn, formatDateTime, formatTime, formatWeekday, todayISO } from "@/lib/format";
import { Lightbox, roleLabel, roleTone } from "./overlays";
import { VoicePlayer } from "./voice";

const GROUP_GAP_MS = 5 * 60_000;
const FLASH = ["bg-amber-100/80", "ring-4", "ring-amber-200/70"];

const noop = () => () => {};
/** Factory-local today (null during server render, so labels never mismatch on hydration). */
export function useToday(): string | null {
  return useSyncExternalStore(
    noop,
    () => todayISO(),
    () => null,
  );
}

const dayOf = (iso: string) => todayISO(new Date(iso));
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

function linkify(text: string, own: boolean, keyBase: string): ReactNode[] {
  return text.split(URL_RE).map((part, i) =>
    i % 2 === 1 ? (
      <a key={`${keyBase}-${i}`} href={part} target="_blank" rel="noreferrer noopener" className={cn("break-all underline underline-offset-2", own ? "text-white" : "text-brand")}>
        {part}
      </a>
    ) : (
      <Fragment key={`${keyBase}-${i}`}>{part}</Fragment>
    ),
  );
}

/** Message text with @mentions highlighted and links clickable. */
function RichText({ text, mentions, meId, own }: { text: string; mentions: MessageView["mentions"]; meId: string; own: boolean }) {
  if (!mentions.length) return <>{linkify(text, own, "t")}</>;
  const names = [...mentions].sort((a, b) => b.name.length - a.name.length);
  const re = new RegExp(`@(${names.map((m) => escapeRe(m.name)).join("|")})`, "g");
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{linkify(part, own, `p${i}`)}</Fragment>;
        const who = names.find((m) => m.name === part);
        const me = who?.id === meId;
        return (
          <span
            key={i}
            className={cn(
              "rounded-md px-1 font-semibold",
              own ? "bg-white/20 text-white" : me ? "bg-amber-100 text-amber-900" : "bg-violet-100 text-violet-800",
            )}
          >
            @{part}
          </span>
        );
      })}
    </>
  );
}

function Images({ images, onOpen, onLoad }: { images: AttachmentView[]; onOpen: (i: number) => void; onLoad: () => void }) {
  if (images.length === 1) {
    const img = images[0]!;
    return (
      <button type="button" onClick={() => onOpen(0)} className="block overflow-hidden rounded-xl" aria-label={`Open photo ${img.name}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- streamed upload */}
        <img src={img.url} alt={img.name} onLoad={onLoad} className="max-h-72 w-auto max-w-full min-w-[120px] bg-ink-100 object-cover transition-transform hover:scale-[1.02]" />
      </button>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-1">
      {images.slice(0, 4).map((img, i) => (
        <button key={img.id} type="button" onClick={() => onOpen(i)} className="relative block size-32 overflow-hidden rounded-lg sm:size-36" aria-label={`Open photo ${img.name}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- streamed upload */}
          <img src={img.url} alt={img.name} onLoad={onLoad} className="size-full bg-ink-100 object-cover transition-transform hover:scale-105" />
          {i === 3 && images.length > 4 && <span className="absolute inset-0 grid place-items-center bg-ink-950/55 text-lg font-bold text-white">+{images.length - 4}</span>}
        </button>
      ))}
    </div>
  );
}

export type MessageListProps = {
  me: ChatPerson;
  roomId: string;
  messages: MessageView[];
  loaded: boolean;
  hasMore: boolean;
  loadingOlder: boolean;
  focusId: string | null;
  onFocusDone: () => void;
  /** Ask the parent to find (and load, if needed) a message that is not on screen. */
  onFocus: (id: string) => void;
  onLoadOlder: () => void;
  onReact: (m: MessageView, emoji: string) => void;
  onReply: (m: MessageView) => void;
  onForward: (m: MessageView) => void;
  onDelete: (m: MessageView) => void;
  empty: ReactNode;
};

export function MessageList({ me, roomId, messages, loaded, hasMore, loadingOlder, focusId, onFocusDone, onFocus, onLoadOlder, onReact, onReply, onForward, onDelete, empty }: MessageListProps) {
  const today = useToday();
  const box = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const prev = useRef<{ roomId: string; first?: string; last?: string; height: number; top: number }>({ roomId: "", height: 0, top: 0 });
  const [atBottom, setAtBottom] = useState(true);
  const [seenLast, setSeenLast] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [picker, setPicker] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ images: AttachmentView[]; index: number } | null>(null);
  const press = useRef<number | null>(null);

  const lastId = messages.at(-1)?.id;
  const seenIndex = seenLast ? messages.findIndex((m) => m.id === seenLast) : messages.length - 1;
  const unseen = seenIndex >= 0 ? messages.slice(seenIndex + 1).filter((m) => m.sender.id !== me.id).length : 0;

  const flash = useCallback((id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return false;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add(...FLASH);
    window.setTimeout(() => el.classList.remove(...FLASH), 2200);
    return true;
  }, []);

  const toBottom = (smooth = true) => {
    const el = box.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };

  // Keep the view pinned to the newest message, keep the position when older
  // messages are added on top, and jump to the bottom when the room changes.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const p = prev.current;
    const first = messages[0]?.id;
    const last = messages.at(-1)?.id;
    if (p.roomId !== roomId || (!p.last && last)) {
      el.scrollTop = el.scrollHeight;
      atBottomRef.current = true;
    } else if (p.first && first !== p.first && last === p.last) {
      el.scrollTop = el.scrollHeight - p.height + p.top;
    } else if (last && last !== p.last) {
      const mine = messages.at(-1)?.sender.id === me.id;
      if (atBottomRef.current || mine) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
    prev.current = { roomId, first, last, height: el.scrollHeight, top: el.scrollTop };
  }, [messages, roomId, me.id]);

  // Deep link (?m=) or a click on a reply quote: scroll to the message and flash it.
  useEffect(() => {
    if (!focusId || !loaded) return;
    if (flash(focusId)) onFocusDone();
    else if (hasMore && !loadingOlder) onLoadOlder();
    else onFocusDone();
  }, [focusId, loaded, messages, hasMore, loadingOlder, flash, onFocusDone, onLoadOlder]);

  const onScroll = () => {
    const el = box.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    atBottomRef.current = bottom;
    prev.current.height = el.scrollHeight;
    prev.current.top = el.scrollTop;
    if (bottom !== atBottom) setAtBottom(bottom);
    if (bottom && lastId && seenLast !== lastId) setSeenLast(lastId);
    if (el.scrollTop < 80 && hasMore && !loadingOlder) onLoadOlder();
    if (picker) setPicker(null);
  };

  const onMediaLoad = () => {
    if (atBottomRef.current) toBottom(false);
  };

  const startPress = (id: string) => {
    press.current = window.setTimeout(() => setSelected(id), 450);
  };
  const endPress = () => {
    if (press.current) window.clearTimeout(press.current);
    press.current = null;
  };

  const yesterday = today ? addDaysISO(today, -1) : null;
  const dayLabel = (day: string) => (day === today ? "Today" : day === yesterday ? "Yesterday" : formatWeekday(day));

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={box} onScroll={onScroll} onClick={() => setSelected(null)} className="scroll-thin h-full overflow-y-auto overscroll-contain py-4" role="log" aria-live="polite" aria-label="Messages">
        {!loaded ? (
          <div className="grid h-full place-items-center">
            <LoaderCircle className="size-6 animate-spin text-brand" aria-label="Loading messages" />
          </div>
        ) : messages.length === 0 ? (
          <div className="grid h-full place-items-center px-6 text-center">
            <div>
              <span className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-sky-400 to-violet-500 text-white shadow-lg">
                <MessagesSquare className="size-6" />
              </span>
              {empty}
            </div>
          </div>
        ) : (
          <>
            {hasMore && (
              <div className="flex justify-center py-2">
                {loadingOlder ? (
                  <LoaderCircle className="size-4 animate-spin text-ink-400" aria-label="Loading older messages" />
                ) : (
                  <button type="button" onClick={onLoadOlder} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-ink-600 shadow-card ring-1 ring-ink-200 hover:text-brand">
                    Load older messages
                  </button>
                )}
              </div>
            )}
            {messages.map((m, i) => {
              const before = messages[i - 1];
              const day = dayOf(m.createdAt);
              const newDay = !before || dayOf(before.createdAt) !== day;
              const grouped =
                !newDay &&
                !!before &&
                before.sender.id === m.sender.id &&
                !before.deleted &&
                Date.parse(m.createdAt) - Date.parse(before.createdAt) < GROUP_GAP_MS;
              const own = m.sender.id === me.id;
              const images = m.attachments.filter((a) => a.kind === "image");
              const voice = m.attachments.find((a) => a.kind === "voice");
              const showTools = selected === m.id || picker === m.id;
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    <div className="sticky top-0 z-10 my-3 flex justify-center">
                      <span className="rounded-full bg-white/90 px-3 py-1 text-[11px] font-bold text-ink-500 shadow-card ring-1 ring-ink-200/70 backdrop-blur">{dayLabel(day)}</span>
                    </div>
                  )}
                  <div
                    id={`msg-${m.id}`}
                    className={cn("group/msg relative mx-2 flex gap-2 rounded-2xl px-2 transition-all duration-700 md:mx-3", own && "flex-row-reverse", grouped ? "mt-0.5" : "mt-3")}
                    onContextMenu={(e) => {
                      if (m.deleted) return;
                      e.preventDefault();
                      setSelected(m.id);
                    }}
                    onTouchStart={() => !m.deleted && startPress(m.id)}
                    onTouchEnd={endPress}
                    onTouchMove={endPress}
                  >
                    {!own && <div className="w-8 shrink-0 pt-0.5">{!grouped && <Avatar name={m.sender.name} tone={roleTone(m.sender.role)} size="sm" />}</div>}
                    <div className={cn("flex max-w-[80%] min-w-0 flex-col md:max-w-[68%]", own ? "items-end" : "items-start")}>
                      {!grouped && !own && (
                        <p className="mb-0.5 px-1 text-[11.5px] font-semibold text-ink-700">
                          {m.sender.name} <span className="font-normal text-ink-400">· {roleLabel(m.sender.role)}</span>
                        </p>
                      )}
                      <div className="relative">
                        {m.deleted ? (
                          <div className="rounded-2xl border border-dashed border-ink-300 px-3 py-2 text-[13px] text-ink-400 italic">This message was deleted</div>
                        ) : (
                          <div
                            className={cn(
                              "relative rounded-2xl px-3 py-2 text-[14px] leading-relaxed shadow-sm",
                              own ? "rounded-br-md bg-gradient-to-br from-brand to-indigo-600 text-white" : "rounded-bl-md bg-white text-ink-800 ring-1 ring-ink-200/70",
                              (images.length > 0 || voice) && !m.text && "px-1.5 pt-1.5",
                            )}
                          >
                            {m.forwardedFrom && (
                              <p className={cn("mb-1 flex items-center gap-1 text-[11px] italic", own ? "text-white/75" : "text-ink-400", !m.text && "px-1.5")}>
                                <Forward className="size-3" /> Forwarded from {m.forwardedFrom.senderName}
                              </p>
                            )}
                            {m.replyTo && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!flash(m.replyTo!.id)) onFocus(m.replyTo!.id);
                                }}
                                className={cn(
                                  "mb-1.5 block w-full rounded-lg border-l-[3px] px-2 py-1 text-left text-[12px]",
                                  own ? "border-white/70 bg-white/15 text-white/90 hover:bg-white/20" : "border-brand/60 bg-ink-50 text-ink-600 hover:bg-ink-100",
                                )}
                                title="Show the original message"
                              >
                                <span className="block font-bold">{m.replyTo.senderName}</span>
                                <span className="line-clamp-2">{m.replyTo.preview}</span>
                              </button>
                            )}
                            {images.length > 0 && (
                              <div className={cn(m.text && "mb-1.5")}>
                                <Images images={images} onOpen={(index) => setLightbox({ images, index })} onLoad={onMediaLoad} />
                              </div>
                            )}
                            {voice && <VoicePlayer url={voice.url} duration={voice.duration} own={own} />}
                            {m.text && (
                              <p className="break-words whitespace-pre-wrap">
                                <RichText text={m.text} mentions={m.mentions} meId={me.id} own={own} />
                              </p>
                            )}
                            <p className={cn("mt-0.5 text-right text-[10.5px] tabular-nums", own ? "text-white/70" : "text-ink-400", !m.text && "px-1.5 pb-0.5")} title={formatDateTime(m.createdAt)}>
                              {formatTime(m.createdAt)}
                            </p>
                          </div>
                        )}

                        {!m.deleted && (
                          <div
                            className={cn(
                              "absolute top-1/2 z-20 flex -translate-y-1/2 items-center gap-0.5 rounded-xl bg-white p-0.5 shadow-lift ring-1 ring-ink-200 transition-opacity",
                              own ? "right-full mr-1.5" : "left-full ml-1.5",
                              showTools ? "opacity-100" : "pointer-events-none opacity-0 group-hover/msg:pointer-events-auto group-hover/msg:opacity-100",
                            )}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ToolButton label="React" onClick={() => setPicker(picker === m.id ? null : m.id)}>
                              <SmilePlus />
                            </ToolButton>
                            <ToolButton
                              label="Reply"
                              onClick={() => {
                                setSelected(null);
                                onReply(m);
                              }}
                            >
                              <CornerUpLeft />
                            </ToolButton>
                            <ToolButton
                              label="Forward"
                              onClick={() => {
                                setSelected(null);
                                onForward(m);
                              }}
                            >
                              <Forward />
                            </ToolButton>
                            {own && (
                              <ToolButton
                                label="Delete"
                                danger
                                onClick={() => {
                                  setSelected(null);
                                  onDelete(m);
                                }}
                              >
                                <Trash2 />
                              </ToolButton>
                            )}
                          </div>
                        )}

                        {picker === m.id && (
                          <div
                            className={cn("absolute bottom-full z-30 mb-1.5 flex gap-0.5 rounded-full bg-white p-1 shadow-lift ring-1 ring-ink-200", own ? "right-0" : "left-0")}
                            onClick={(e) => e.stopPropagation()}
                            role="menu"
                            aria-label="Reactions"
                          >
                            {REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                role="menuitem"
                                aria-label={`React ${emoji}`}
                                onClick={() => {
                                  setPicker(null);
                                  setSelected(null);
                                  onReact(m, emoji);
                                }}
                                className="grid size-8 place-items-center rounded-full text-lg transition-transform hover:scale-125 hover:bg-ink-100"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {m.reactions.length > 0 && (
                        <div className={cn("relative z-10 -mt-1 flex flex-wrap gap-1 px-1", own && "justify-end")}>
                          {m.reactions.map((r) => (
                            <button
                              key={r.emoji}
                              type="button"
                              onClick={() => onReact(m, r.emoji)}
                              title={r.names.join(", ")}
                              aria-label={`${r.emoji} ${r.count}: ${r.names.join(", ")}`}
                              aria-pressed={r.mine}
                              className={cn(
                                "inline-flex h-6 items-center gap-1 rounded-full px-1.5 text-[12px] shadow-sm ring-1 transition-colors",
                                r.mine ? "bg-brand/10 ring-brand/40" : "bg-white ring-ink-200 hover:bg-ink-50",
                              )}
                            >
                              <span>{r.emoji}</span>
                              <span className={cn("font-mono text-[11px] font-bold", r.mine ? "text-brand" : "text-ink-600")}>{r.count}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </Fragment>
              );
            })}
          </>
        )}
      </div>

      {!atBottom && (
        <button
          type="button"
          onClick={() => toBottom()}
          className="absolute right-4 bottom-4 z-20 inline-flex items-center gap-1.5 rounded-full bg-ink-900 px-3 py-2 text-xs font-semibold text-white shadow-lift hover:bg-ink-800"
        >
          <ArrowDown className="size-3.5" />
          {unseen > 0 ? `${unseen} new message${unseen === 1 ? "" : "s"}` : "Latest"}
        </button>
      )}

      <Lightbox images={lightbox?.images ?? []} index={lightbox?.index ?? 0} onClose={() => setLightbox(null)} onIndex={(index) => setLightbox((l) => (l ? { ...l, index } : l))} />
    </div>
  );
}

function ToolButton({ label, onClick, children, danger }: { label: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cn("grid size-7 place-items-center rounded-lg text-ink-500 [&_svg]:size-4", danger ? "hover:bg-rose-50 hover:text-rose-600" : "hover:bg-ink-100 hover:text-ink-800")}
    >
      {children}
    </button>
  );
}
