"use server";

import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { Notification } from "@/lib/models/notification";
import { isObjectId, type FormState } from "@/lib/validations";

export async function markNotificationRead(id: string): Promise<void> {
  const user = await requirePermission("notifications");
  if (!isObjectId(id)) return;
  await connectDB();
  await Notification.updateOne({ _id: id, user: user.id }, { $set: { read: true } });
  revalidatePath("/notifications");
}

export async function markAllNotificationsRead(): Promise<FormState> {
  const user = await requirePermission("notifications");
  await connectDB();
  const res = await Notification.updateMany({ user: user.id, read: false }, { $set: { read: true } });
  revalidatePath("/notifications");
  return { ok: true, message: res.modifiedCount ? `Marked ${res.modifiedCount} as read` : "Everything is already read" };
}

export async function deleteReadNotifications(): Promise<FormState> {
  const user = await requirePermission("notifications");
  await connectDB();
  const res = await Notification.deleteMany({ user: user.id, read: true });
  revalidatePath("/notifications");
  return { ok: true, message: res.deletedCount ? `Cleared ${res.deletedCount} read notification${res.deletedCount === 1 ? "" : "s"}` : "Nothing to clear" };
}
