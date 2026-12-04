import "server-only";
import { cache } from "react";
import { revalidatePath } from "next/cache";
import type { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { DEFAULT_SETTINGS, DEFAULT_STAGES, type AppSettings, type DepartmentKey } from "@/lib/domain";
import { Activity, type ActivityKind } from "@/lib/models/activity";
import { Settings } from "@/lib/models/settings";
import { StageTemplate } from "@/lib/models/stage-template";
import type { CurrentUser } from "@/lib/dal";

/* ------------------------------------------------------------------ settings */

export const getSettings = cache(async (): Promise<AppSettings> => {
  await connectDB();
  const doc = await Settings.findById("global").lean();
  return {
    conversionWindowDays: doc?.conversionWindowDays ?? DEFAULT_SETTINGS.conversionWindowDays,
    workdayHours: doc?.workdayHours ?? DEFAULT_SETTINGS.workdayHours,
    costPerMinute: doc?.costPerMinute ?? DEFAULT_SETTINGS.costPerMinute,
    weeklyOff: doc?.weeklyOff ?? DEFAULT_SETTINGS.weeklyOff,
    feedbackDays: doc?.feedbackDays ?? DEFAULT_SETTINGS.feedbackDays,
  };
});

/* ------------------------------------------------------------ stage templates */

export type StageTemplateDTO = {
  id: string;
  key: string;
  name: string;
  department: DepartmentKey;
  days: number;
  seq: number;
  optional: boolean;
  defaultOn: boolean;
  system: boolean;
  active: boolean;
  description: string;
};

/** Seeds the stage route from DEFAULT_STAGES the first time it is needed. */
async function seedStageTemplates() {
  try {
    await StageTemplate.insertMany(
      DEFAULT_STAGES.map((s, i) => ({ ...s, seq: (i + 1) * 10, system: !!s.system, active: true })),
      { ordered: false },
    );
  } catch (error) {
    // Two requests seeding at once: the unique `key` index rejects the duplicates.
    if ((error as { code?: number }).code !== 11000) throw error;
  }
}

export const getStageTemplates = cache(async (includeInactive = false): Promise<StageTemplateDTO[]> => {
  await connectDB();
  let docs = await StageTemplate.find().sort({ seq: 1 }).lean();
  if (docs.length === 0) {
    await seedStageTemplates();
    docs = await StageTemplate.find().sort({ seq: 1 }).lean();
  }
  return docs
    .filter((d) => includeInactive || d.active)
    .map((d) => ({
      id: String(d._id),
      key: d.key,
      name: d.name,
      department: d.department,
      days: d.days,
      seq: d.seq,
      optional: d.optional,
      defaultOn: d.defaultOn,
      system: d.system,
      active: d.active,
      description: d.description ?? "",
    }));
});

/* ------------------------------------------------------------------ activity */

export type ActivityInput = {
  kind: ActivityKind;
  action: string;
  message: string;
  sample?: Types.ObjectId | string;
  order?: Types.ObjectId | string;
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
