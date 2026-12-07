import "server-only";
import type { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import type { NotificationKind } from "@/lib/domain";
import { Notification } from "@/lib/models/notification";

export type NotifyInput = {
  kind: NotificationKind;
  title: string;
  body?: string;
  href?: string;
  order?: string | Types.ObjectId;
  stageKey?: string;
  fromName?: string;
  /** Same key for the same user is stored once (daily reminders). */
  dedupeKey?: string;
  isDemo?: boolean;
};

/** Creates an in-app notification for each user. Never throws. Returns how many were new. */
export async function notify(userIds: Array<string | Types.ObjectId>, input: NotifyInput): Promise<number> {
  const users = [...new Set(userIds.map(String))];
  if (!users.length) return 0;
  try {
    await connectDB();
    const res = await Notification.insertMany(
      users.map((user) => ({ ...input, user, title: input.title.slice(0, 200), body: input.body?.slice(0, 2000) })),
      { ordered: false },
    );
    return res.length;
  } catch (error) {
    // Duplicate dedupe keys are expected (already notified); count what went in.
    const e = error as { code?: number; writeErrors?: unknown[]; insertedDocs?: unknown[] };
    if (e.code === 11000 || e.writeErrors) return e.insertedDocs?.length ?? 0;
    console.error("[notify] failed", input.kind, error);
    return 0;
  }
}

export async function unreadNotifications(userId: string): Promise<number> {
  await connectDB();
  return Notification.countDocuments({ user: userId, read: false });
}
