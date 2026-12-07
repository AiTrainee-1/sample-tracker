import "server-only";
import { revalidatePath } from "next/cache";
import type { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { Activity, type ActivityKind } from "@/lib/models/activity";
import type { CurrentUser } from "@/lib/dal";

/* ------------------------------------------------------------------ activity */

export type ActivityInput = {
  kind: ActivityKind;
  action: string;
  message: string;
  order?: Types.ObjectId | string;
  stageKey?: string;
  buyer?: Types.ObjectId | string;
  meta?: Record<string, unknown>;
  isDemo?: boolean;
};

/** Appends to the audit trail. Never throws: a logging failure must not undo the user's change. */
export async function logActivity(actor: Pick<CurrentUser, "id" | "name" | "role"> | null, entry: ActivityInput) {
  try {
    await connectDB();
    await Activity.create({
      ...entry,
      actor: actor?.id,
      actorName: actor?.name ?? "System",
      actorRole: actor?.role,
      message: entry.message.slice(0, 500),
    });
  } catch (error) {
    console.error("[activity] failed to log", entry.kind, entry.action, error);
  }
}

/**
 * After a mutation: every page reads live data, so refresh the whole app tree
 * (the current page re-renders immediately; prefetched pages refetch on visit).
 */
export function touch() {
  revalidatePath("/", "layout");
}
