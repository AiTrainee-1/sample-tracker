"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Pause, Play } from "lucide-react";
import { formatDuration } from "@/lib/chat-types";
import { cn } from "@/lib/format";

/* -------------------------------------------------------------- recording */

const MAX_SECONDS = 300;
const MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return MIME_TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
}

export function extensionFor(type: string): string {
  if (type.includes("mp4") || type.includes("aac")) return "m4a";
  if (type.includes("ogg")) return "ogg";
  if (type.includes("mpeg")) return "mp3";
  return "webm";
}

export type Recording = { blob: Blob; duration: number; type: string };

/**
 * Voice-note recorder on MediaRecorder. `start()` asks for the microphone,
 * `stop()` resolves with the recording, `cancel()` throws it away. Stops by
 * itself after five minutes.
 */
export function useRecorder(onAutoStop?: () => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const timer = useRef<number | null>(null);
  const autoStop = useRef(onAutoStop);
  useEffect(() => {
    autoStop.current = onAutoStop;
  });

  const cleanup = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    recorder.current?.stream.getTracks().forEach((t) => t.stop());
    recorder.current = null;
    setRecording(false);
    setSeconds(0);
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const start = useCallback(async () => {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      throw new Error("Voice notes are not supported in this browser.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mimeType = pickMimeType();
    const rec = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 48_000 } : undefined);
    chunks.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.current.push(e.data);
    };
    rec.start(500);
    recorder.current = rec;
    startedAt.current = performance.now();
    setSeconds(0);
    setRecording(true);
    timer.current = window.setInterval(() => {
      const s = Math.floor((performance.now() - startedAt.current) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS) autoStop.current?.();
    }, 250);
  }, []);

  const stop = useCallback(async (): Promise<Recording | null> => {
    const rec = recorder.current;
    if (!rec) return null;
    // Detach first so a second stop() (send button + auto-stop) is a no-op.
    recorder.current = null;
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    const duration = (performance.now() - startedAt.current) / 1000;
    await new Promise<void>((resolve) => {
      if (rec.state === "inactive") return resolve();
      rec.onstop = () => resolve();
      rec.stop();
    });
    rec.stream.getTracks().forEach((t) => t.stop());
    const type = rec.mimeType || chunks.current[0]?.type || "audio/webm";
    const blob = new Blob(chunks.current, { type: type.split(";")[0] });
    cleanup();
    return blob.size ? { blob, duration, type: blob.type } : null;
  }, [cleanup]);

  const cancel = useCallback(() => {
    const rec = recorder.current;
    if (rec && rec.state !== "inactive") {
      rec.onstop = null;
      rec.stop();
    }
    chunks.current = [];
    cleanup();
  }, [cleanup]);

  return { recording, seconds, start, stop, cancel, maxSeconds: MAX_SECONDS };
}

/* --------------------------------------------------------------- playback */

/** Compact voice-note player: play / pause, seekable progress bar and time. */
export function VoicePlayer({ url, duration, own }: { url: string; duration: number | null; own: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [loaded, setLoaded] = useState<number | null>(null);
  const total = duration ?? loaded ?? 0;

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      // Only one voice note plays at a time.
      document.querySelectorAll("audio").forEach((a) => a !== el && a.pause());
      void el.play().catch(() => setPlaying(false));
    } else el.pause();
  };

  const seek = (ratio: number) => {
    const el = audio.current;
    if (!el || !total) return;
    el.currentTime = Math.max(0, Math.min(total, ratio * total));
    setCurrent(el.currentTime);
  };

  const pct = total ? Math.min(100, (current / total) * 100) : 0;

  return (
    <div className={cn("flex w-[230px] max-w-full items-center gap-2.5 py-0.5", own ? "text-white" : "text-ink-800")}>
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause voice note" : "Play voice note"}
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-full transition-transform active:scale-95",
          own ? "bg-white/20 hover:bg-white/30" : "bg-brand text-white shadow-md shadow-brand/30 hover:brightness-110",
        )}
      >
        {playing ? <Pause className="size-4" fill="currentColor" /> : <Play className="ml-0.5 size-4" fill="currentColor" />}
      </button>
      <div className="min-w-0 flex-1">
        <div
          role="slider"
          tabIndex={0}
          aria-label="Voice note position"
          aria-valuemin={0}
          aria-valuemax={Math.round(total)}
          aria-valuenow={Math.round(current)}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            seek((e.clientX - r.left) / r.width);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") seek((current + 5) / (total || 1));
            if (e.key === "ArrowLeft") seek((current - 5) / (total || 1));
          }}
          className="group relative flex h-5 cursor-pointer items-center"
        >
          <div className={cn("h-1.5 w-full overflow-hidden rounded-full", own ? "bg-white/25" : "bg-ink-200")}>
            <div className={cn("h-full rounded-full", own ? "bg-white" : "bg-brand")} style={{ width: `${pct}%` }} />
          </div>
          <span
            className={cn("absolute size-3 -translate-x-1/2 rounded-full shadow ring-2", own ? "bg-white ring-white/40" : "bg-brand ring-white")}
            style={{ left: `${pct}%` }}
            aria-hidden
          />
        </div>
        <div className={cn("flex items-center gap-1 font-mono text-[10.5px]", own ? "text-white/75" : "text-ink-500")}>
          <Mic className="size-3" aria-hidden />
          {playing || current > 0 ? formatDuration(current) : formatDuration(total)}
        </div>
      </div>
      <audio
        ref={audio}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setLoaded(d);
        }}
      />
    </div>
  );
}
