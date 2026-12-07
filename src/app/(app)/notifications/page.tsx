import type { Metadata } from "next";
import { BellOff, CheckCheck, Trash2 } from "lucide-react";
import { deleteReadNotifications, markAllNotificationsRead } from "@/app/actions/notifications";
import { NotificationItem } from "@/components/notifications/notification-item";
import { ActionButton } from "@/components/ui/dialog";
import { FilterBar, FilterSelect, FilterTabs } from "@/components/ui/filters";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { NOTIFICATION_KINDS, NOTIFICATION_META, type NotificationKind } from "@/lib/domain";
import { ROLE_INFO } from "@/lib/roles";
import { formatWeekday, timeAgo, todayISO } from "@/lib/format";
import { Notification, type INotification } from "@/lib/models/notification";
import { getNow } from "@/lib/server/data";
import type { NotificationView } from "@/lib/types";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Notifications" };

const LIMIT = 200;

function toView(n: INotification): NotificationView {
  return {
    id: String(n._id),
    kind: n.kind,
    title: n.title,
    body: n.body ?? "",
    href: n.href ?? null,
    read: n.read,
    fromName: n.fromName ?? "",
    createdAt: new Date(n.createdAt).toISOString(),
  };
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("notifications");
  const sp = await searchParams;
  const unreadOnly = firstParam(sp.show) === "unread";
  const kindParam = firstParam(sp.kind);
  const kind = (NOTIFICATION_KINDS as readonly string[]).includes(kindParam ?? "") ? (kindParam as NotificationKind) : null;

  await connectDB();
  const base = { user: user.id, ...(kind ? { kind } : {}) };
  const [docs, total, unread] = await Promise.all([
    Notification.find({ ...base, ...(unreadOnly ? { read: false } : {}) })
      .sort({ createdAt: -1 })
      .limit(LIMIT)
      .lean(),
    Notification.countDocuments(base),
    Notification.countDocuments({ ...base, read: false }),
  ]);
  const items = docs.map((d) => toView(d as INotification));
  const allUnread = kind ? await Notification.countDocuments({ user: user.id, read: false }) : unread;

  const now = getNow();
  const today = todayISO(new Date(now));
  const yesterday = todayISO(new Date(now - 86_400_000));
  const groups: Array<{ day: string; label: string; items: NotificationView[] }> = [];
  for (const n of items) {
    const day = todayISO(new Date(n.createdAt));
    let g = groups[groups.length - 1];
    if (!g || g.day !== day) groups.push((g = { day, label: day === today ? "Today" : day === yesterday ? "Yesterday" : formatWeekday(day), items: [] }));
    g.items.push(n);
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow={ROLE_INFO[user.role].portal}
        title="Notifications"
        subtitle={allUnread ? `${allUnread} unread · mentions, MD questions, due and overdue stages` : "You're all caught up"}
        icon="Bell"
        tone="amber"
        actions={
          <>
            {allUnread > 0 && (
              <ActionButton action={markAllNotificationsRead} variant="secondary">
                <CheckCheck /> Mark all as read
              </ActionButton>
            )}
            {total - unread > 0 && (
              <ActionButton action={deleteReadNotifications} variant="ghost" confirm="Delete every notification you have already read?">
                <Trash2 /> Clear read
              </ActionButton>
            )}
          </>
        }
      />

      <FilterBar>
        <FilterTabs
          param="show"
          options={[
            { value: "all", label: "All", count: total },
            { value: "unread", label: "Unread", count: unread },
          ]}
        />
        <FilterSelect
          param="kind"
          label="Kind"
          placeholder="Every kind"
          options={NOTIFICATION_KINDS.map((k) => ({ value: k, label: NOTIFICATION_META[k].label }))}
          className="ml-auto"
        />
      </FilterBar>

      {groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BellOff />}
            title={unreadOnly ? "No unread notifications" : "No notifications yet"}
            description="Mentions in chat, questions from the MD and stage reminders show up here."
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.day} aria-label={g.label}>
              <h2 className="mb-2 px-1 text-[12px] font-bold tracking-wider text-ink-500 uppercase">{g.label}</h2>
              <Card className="divide-y divide-ink-100/80 p-1.5">
                {g.items.map((n) => (
                  <NotificationItem key={n.id} n={n} timeLabel={timeAgo(n.createdAt, now)} />
                ))}
              </Card>
            </section>
          ))}
          {items.length === LIMIT && <p className="text-center text-xs text-ink-400">Showing the latest {LIMIT}.</p>}
        </div>
      )}
    </div>
  );
}
