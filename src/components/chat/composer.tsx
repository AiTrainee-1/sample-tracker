"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent, type MutableRefObject } from "react";
import { CornerUpLeft, ImagePlus, LoaderCircle, Mic, SendHorizontal, Trash2, TriangleAlert, X } from "lucide-react";
import { BusyDot } from "@/components/ui/busy";
import { toast } from "sonner";
import { uploadFile } from "@/components/files/upload";
import { Avatar } from "@/components/ui/primitives";
import { FILE_LIMITS } from "@/lib/domain";
import { formatDuration, messagePreview, type ChatPerson, type MessageView, type OutgoingAttachment } from "@/lib/chat-types";
import { cn } from "@/lib/format";
import type { FileView } from "@/lib/types";
import { roleLabel, roleTone } from "./overlays";
import { extensionFor, useRecorder } from "./voice";

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/heic", "image/heif"]);
const MAX_IMAGES = 10;
const MAX_TEXT = 4000;

type PendingImage = { key: string; name: string; preview: string; progress: number; file: FileView | null; failed: boolean };
export type ComposerSend = (input: { text: string; mentionIds: string[]; attachments: OutgoingAttachment[] }) => Promise<boolean>;

export function Composer({
  people,
  replyTo,
  onCancelReply,
  onSend,
  dropRef,
  placeholder,
}: {
  /** People who can be @mentioned here (not including me). */
  people: ChatPerson[];
  replyTo: MessageView | null;
  onCancelReply: () => void;
  onSend: ComposerSend;
  /** The chat pane calls this with files dropped anywhere on it. */
  dropRef: MutableRefObject<((files: File[]) => void) | null>;
  placeholder: string;
}) {
  const [text, setText] = useState("");
  const [mentions, setMentions] = useState<Array<{ id: string; name: string }>>([]);
  const [menu, setMenu] = useState<{ start: number; query: string; index: number } | null>(null);
  const [images, setImages] = useState<PendingImage[]>([]);
  const [sending, setSending] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const previews = useRef(new Set<string>());
  const sendVoiceRef = useRef<() => void>(() => {});
  const recorder = useRecorder(() => sendVoiceRef.current());

  const matches = menu
    ? people
        .filter((p) => {
          const q = menu.query.toLowerCase();
          const name = p.name.toLowerCase();
          return !q || name.startsWith(q) || name.split(/\s+/).some((w) => w.startsWith(q));
        })
        .slice(0, 6)
    : [];
  const uploading = images.some((i) => !i.file && !i.failed);
  const ready = images.filter((i) => i.file);
  const hasContent = text.trim().length > 0 || ready.length > 0;

  // Grow the textarea with its content (up to ~7 lines).
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  // Free image previews when the composer goes away.
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const focusAt = (pos: number) =>
    requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(pos, pos);
    });

  useEffect(() => {
    if (replyTo) area.current?.focus();
  }, [replyTo]);

  /* ------------------------------------------------------------ images */

  const addFiles = (files: File[]) => {
    const room = MAX_IMAGES - images.length;
    const accepted = files.filter((f) => {
      if (!IMAGE_TYPES.has(f.type)) {
        toast.error(`${f.name}: only photos (PNG, JPEG, GIF, WebP, HEIC) can be sent`);
        return false;
      }
      if (f.size > FILE_LIMITS["chat-image"]) {
        toast.error(`${f.name} is larger than ${Math.round(FILE_LIMITS["chat-image"] / 1024 / 1024)} MB`);
        return false;
      }
      return true;
    });
    if (accepted.length > room) toast.error(`You can send up to ${MAX_IMAGES} photos at once`);
    for (const file of accepted.slice(0, Math.max(0, room))) {
      const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      setImages((list) => [...list, { key, name: file.name, preview, progress: 0, file: null, failed: false }]);
      uploadFile(file, "chat-image", { onProgress: (r) => setImages((list) => list.map((i) => (i.key === key ? { ...i, progress: r } : i))) })
        .then((stored) => setImages((list) => list.map((i) => (i.key === key ? { ...i, file: stored, progress: 1 } : i))))
        .catch((error: unknown) => {
          toast.error(`${file.name}: ${error instanceof Error ? error.message : "upload failed"}`);
          setImages((list) => list.map((i) => (i.key === key ? { ...i, failed: true } : i)));
        });
    }
  };

  useEffect(() => {
    dropRef.current = addFiles;
    return () => {
      dropRef.current = null;
    };
  });

  const removeImage = (key: string) =>
    setImages((list) => {
      const gone = list.find((i) => i.key === key);
      if (gone) {
        URL.revokeObjectURL(gone.preview);
        previews.current.delete(gone.preview);
      }
      return list.filter((i) => i.key !== key);
    });

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
    if (files.length) {
      e.preventDefault();
      addFiles(files);
    }
  };

  /* ---------------------------------------------------------- mentions */

  const detectMention = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const m = /(^|\s)@([^@\n]{0,30})$/.exec(before);
    if (!m) return setMenu(null);
    const query = m[2] ?? "";
    const q = query.toLowerCase();
    const any = people.some((p) => {
      const name = p.name.toLowerCase();
      return !q || name.startsWith(q) || name.split(/\s+/).some((w) => w.startsWith(q));
    });
    if (!any && /\s/.test(query)) return setMenu(null);
    setMenu({ start: caret - query.length - 1, query, index: 0 });
  };

  const pickMention = (p: ChatPerson) => {
    const el = area.current;
    if (!el || !menu) return;
    const caret = el.selectionStart ?? text.length;
    const insert = `@${p.name} `;
    const next = text.slice(0, menu.start) + insert + text.slice(caret);
    setText(next.slice(0, MAX_TEXT));
    setMentions((list) => (list.some((x) => x.id === p.id) ? list : [...list, { id: p.id, name: p.name }]));
    setMenu(null);
    focusAt(menu.start + insert.length);
  };

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value.slice(0, MAX_TEXT);
    setText(value);
    detectMention(value, e.target.selectionStart ?? value.length);
  };

  /* -------------------------------------------------------------- send */

  const submit = async () => {
    if (sending || uploading || !hasContent) return;
    const body = text.trim();
    setSending(true);
    const ok = await onSend({
      text: body,
      mentionIds: mentions.filter((m) => body.includes(`@${m.name}`)).map((m) => m.id),
      attachments: ready.map((i) => ({ id: i.file!.id, kind: "image" as const })),
    });
    setSending(false);
    if (!ok) return;
    setText("");
    setMentions([]);
    setMenu(null);
    images.forEach((i) => {
      URL.revokeObjectURL(i.preview);
      previews.current.delete(i.preview);
    });
    setImages([]);
    focusAt(0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (menu && matches.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setMenu({ ...menu, index: (menu.index + step + matches.length) % matches.length });
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pickMention(matches[menu.index] ?? matches[0]!);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMenu(null);
        return;
      }
    }
    if (e.key === "Escape" && replyTo) onCancelReply();
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  };

  /* ------------------------------------------------------------- voice */

  const startVoice = async () => {
    try {
      await recorder.start();
    } catch (error) {
      const name = (error as { name?: string }).name;
      toast.error(
        name === "NotAllowedError" ? "Allow microphone access in the browser to record a voice note." : error instanceof Error ? error.message : "Could not start recording",
      );
    }
  };

  const sendVoice = async () => {
    const rec = await recorder.stop();
    if (!rec) return;
    if (rec.duration < 0.8) {
      toast.error("That voice note was too short");
      return;
    }
    setSending(true);
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const stored = await uploadFile(rec.blob, "chat-voice", { name: `voice-note-${stamp}.${extensionFor(rec.type)}` });
      await onSend({ text: "", mentionIds: [], attachments: [{ id: stored.id, kind: "voice", duration: rec.duration }] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send the voice note");
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    sendVoiceRef.current = () => void sendVoice();
  });

  return (
    <div className="border-t border-ink-100 bg-white/85 px-3 pt-2.5 pb-3 backdrop-blur md:px-4">
      {replyTo && (
        <div className="mb-2 flex items-start gap-2 rounded-xl border-l-4 border-brand/60 bg-brand/[0.04] px-3 py-1.5">
          <CornerUpLeft className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          <div className="min-w-0 flex-1 text-[12.5px]">
            <p className="font-bold text-ink-700">Replying to {replyTo.sender.name}</p>
            <p className="truncate text-ink-500">{messagePreview(replyTo)}</p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="grid size-6 place-items-center rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-700"
            aria-label="Cancel reply"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {images.length > 0 && (
        <div className="scroll-thin mb-2 flex gap-2 overflow-x-auto pb-1">
          {images.map((i) => (
            <div key={i.key} className="relative size-20 shrink-0 overflow-hidden rounded-xl ring-1 ring-ink-200">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview (object URL) */}
              <img src={i.preview} alt={i.name} className={cn("size-full object-cover", !i.file && "opacity-60")} />
              {!i.file && !i.failed && (
                <span className="absolute inset-x-1.5 bottom-1.5 h-1 overflow-hidden rounded-full bg-white/60">
                  <span className="block h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.max(6, i.progress * 100)}%` }} />
                </span>
              )}
              {i.failed && (
                <span className="absolute inset-0 grid place-items-center bg-rose-600/60 text-white" title="Upload failed">
                  <TriangleAlert className="size-5" />
                </span>
              )}
              <button
                type="button"
                onClick={() => removeImage(i.key)}
                className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-ink-950/70 text-white hover:bg-ink-950"
                aria-label={`Remove ${i.name}`}
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {recorder.recording ? (
        <div className="flex items-center gap-3 rounded-2xl bg-rose-50 px-3 py-2 ring-1 ring-rose-200">
          <button type="button" onClick={recorder.cancel} className="grid size-9 place-items-center rounded-full text-rose-600 hover:bg-rose-100" aria-label="Discard voice note">
            <Trash2 className="size-4.5" />
          </button>
          <span className="relative flex size-3" aria-hidden>
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex size-3 rounded-full bg-rose-500" />
          </span>
          <span className="font-mono text-sm font-bold text-rose-700 tabular-nums">{formatDuration(recorder.seconds)}</span>
          <span className="hidden text-xs text-rose-600/80 sm:inline">Recording… max {formatDuration(recorder.maxSeconds)}</span>
          <button
            type="button"
            onClick={() => void sendVoice()}
            className="ml-auto grid size-10 place-items-center rounded-full bg-gradient-to-br from-brand to-indigo-600 text-white shadow-lg shadow-brand/30 hover:brightness-110"
            aria-label="Send voice note"
          >
            <SendHorizontal className="size-4.5" />
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => picker.current?.click()}
            disabled={sending}
            className="grid size-10 shrink-0 place-items-center rounded-full text-ink-500 transition-colors hover:bg-ink-100 hover:text-brand"
            aria-label="Attach photos"
            title="Attach photos"
          >
            <ImagePlus className="size-5" />
          </button>
          <input
            ref={picker}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,image/heic,image/heif"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
          <div className="relative min-w-0 flex-1">
            {menu && matches.length > 0 && (
              <ul
                className="absolute bottom-full left-0 z-30 mb-2 w-72 max-w-full overflow-hidden rounded-2xl bg-white p-1 shadow-popover ring-1 ring-ink-200"
                role="listbox"
                aria-label="Mention someone"
              >
                {matches.map((p, i) => (
                  <li key={p.id} role="option" aria-selected={i === menu.index}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pickMention(p);
                      }}
                      onMouseEnter={() => setMenu({ ...menu, index: i })}
                      className={cn("flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left", i === menu.index ? "bg-brand/[0.08]" : "hover:bg-ink-50")}
                    >
                      <Avatar name={p.name} tone={roleTone(p.role)} size="sm" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink-900">{p.name}</span>
                        <span className="block text-[11px] text-ink-500">{roleLabel(p.role)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <textarea
              ref={area}
              value={text}
              onChange={onChange}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              onBlur={() => setMenu(null)}
              rows={1}
              placeholder={placeholder}
              aria-label="Message"
              className="block max-h-[180px] min-h-10 w-full resize-none rounded-2xl border border-ink-200 bg-white px-4 py-2.5 text-[14px] leading-snug text-ink-900 shadow-[inset_0_1px_2px_rgb(16_24_40/0.04)] transition-colors placeholder:text-ink-400 focus:border-brand/50 focus:ring-4 focus:ring-brand/10 focus:outline-none"
            />
          </div>
          {hasContent || uploading ? (
            <button
              key="send"
              type="button"
              onClick={() => void submit()}
              disabled={sending || uploading}
              className="group grid size-10 shrink-0 animate-pop-in place-items-center rounded-full bg-gradient-to-br from-brand to-indigo-600 text-white shadow-lg shadow-brand/30 transition-transform hover:scale-105 hover:brightness-110 active:scale-95 disabled:opacity-80"
              aria-label="Send message"
              title={uploading ? "Waiting for photos to upload" : "Send (Enter)"}
            >
              {uploading ? (
                <LoaderCircle className="size-4.5 animate-spin" />
              ) : sending ? (
                <BusyDot eta={2} />
              ) : (
                <SendHorizontal className="size-4.5 transition-transform group-hover:translate-x-0.5" />
              )}
            </button>
          ) : (
            <button
              key="voice"
              type="button"
              onClick={() => void startVoice()}
              disabled={sending}
              className="grid size-10 shrink-0 animate-pop-in place-items-center rounded-full bg-ink-900 text-white shadow-md transition-colors hover:bg-ink-800 disabled:opacity-60"
              aria-label="Record a voice note"
              title="Record a voice note"
            >
              {sending ? <BusyDot eta={3} /> : <Mic className="size-4.5" />}
            </button>
          )}
        </div>
      )}
      <p className="mt-1.5 hidden px-1 text-[10.5px] text-ink-400 md:block">
        <b>Enter</b> to send · <b>Shift + Enter</b> new line · type <b>@</b> to mention someone · paste or drop photos
      </p>
    </div>
  );
}
