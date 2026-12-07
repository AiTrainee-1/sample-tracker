"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import { markNotificationRead } from "@/app/actions/notifications";
import { Icon } from "@/components/ui/icon";
import { TONE } from "@/components/ui/tone";
import { NOTIFICATION_META } from "@/lib/domain";
import { cn, formatDateTime } from "@/lib/format";
import type { NotificationView } from "@/lib/types";

/** One notification: clicking marks it read and opens what it is about. */
export function NotificationItem({ n, timeLabel }: { n: NotificationView; timeLabel: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const meta = NOTIFICATION_META[n.kind];

  const open = () =>
    start(async () => {
      if (!n.read) {
        await markNotificationRead(n.id);
        window.dispatchEvent(new Event("pulse-refresh"));
      }
      if (n.href) router.push(n.href);
    });

  return (
    <button
      type="button"
      onClick={open}
      disabled={pending}
      className={cn(
        "group flex w-full items-start gap-3 rounded-2xl px-4 py-3.5 text-left transition-colors",
        n.read ? "hover:bg-ink-50/80" : "bg-brand/[0.04] hover:bg-brand/[0.07]",
      )}
    >
      <span className={cn("relative mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md [&_svg]:size-4.5", TONE[meta.tone].tile)}>
        <Icon name={meta.icon} />
        {!n.read && <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-brand ring-2 ring-white" aria-label="Unread" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className={cn("text-[13.5px] text-ink-900", n.read ? "font-medium" : "font-bold")}>{n.title}</span>
          <span className={cn("rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase ring-1 ring-inset", TONE[meta.tone].badge)}>{meta.label}</span>
        </span>
        {n.body && <span className="mt-0.5 line-clamp-2 block text-[13px] whitespace-pre-line text-ink-600">{n.body}</span>}
        <span className="mt-1 block text-[11.5px] text-ink-400" title={formatDateTime(n.createdAt)}>
          {n.fromName ? <span className="font-semibold text-ink-500">{n.fromName} · </span> : null}
          {timeLabel}
        </span>
      </span>
      {pending ? (
        <LoaderCircle className="mt-1 size-4 shrink-0 animate-spin text-brand" aria-hidden />
      ) : n.href ? (
        <ArrowUpRight className="mt-1 size-4 shrink-0 text-ink-300 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand" aria-hidden />
      ) : null}
    </button>
  );
}
