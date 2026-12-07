"use client";

import { useEffect, useState } from "react";

export type Pulse = { notifications: number; chat: number };

const INTERVAL = 20_000;

/**
 * Unread counts for the shell badges. Polls /api/pulse every 20 s while the tab
 * is visible, on focus, on navigation and whenever something dispatches a
 * "pulse-refresh" window event (e.g. after reading chat or a notification).
 */
export function usePulse(enabled: boolean, pathname: string): Pulse {
  const [pulse, setPulse] = useState<Pulse>({ notifications: 0, chat: 0 });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let inflight = false;
    const load = async () => {
      if (inflight || document.visibilityState !== "visible") return;
      inflight = true;
      try {
        const res = await fetch("/api/pulse", { cache: "no-store" });
        if (res.ok && alive) {
          const data = (await res.json()) as Pulse;
          setPulse((p) => (p.notifications === data.notifications && p.chat === data.chat ? p : data));
        }
      } catch {
        // offline: keep the last counts
      } finally {
        inflight = false;
      }
    };
    void load();
    const timer = window.setInterval(load, INTERVAL);
    const onVisible = () => void load();
    window.addEventListener("focus", onVisible);
    window.addEventListener("pulse-refresh", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("pulse-refresh", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, pathname]);

  return pulse;
}
