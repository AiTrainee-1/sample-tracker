"use server";

import { z } from "zod";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { SKILL_GRADES } from "@/lib/domain";
import { formatMoney, isoToDate, todayISO } from "@/lib/format";
import { ProductionLog } from "@/lib/models/production-log";
import { Tailor } from "@/lib/models/tailor";
import { logActivity, touch } from "@/lib/server/core";
import { nextTailorCode } from "@/lib/server/sample-ops";
import {
  fieldErrors,
  formValues,
  isObjectId,
  optionalIsoDate,
  requiredNumber,
  requiredText,
  type FormState,
} from "@/lib/validations";

const tailorSchema = z.object({
  name: requiredText("Name", 80, 2),
  phone: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^[+\d][\d\s-]{5,19}$/, "Enter a valid phone number")
      .optional(),
  ),
  grade: z.enum(SKILL_GRADES, { error: "Choose a grade" }),
  skill: requiredText("Machine skill", 40),
  dailyWage: requiredNumber("Daily wage", { min: 100, max: 5000 }),
  joinedOn: optionalIsoDate("Joining date"),
});

function read(formData: FormData) {
  return tailorSchema.safeParse({
    name: formData.get("name"),
    phone: formData.get("phone"),
    grade: formData.get("grade"),
    skill: formData.get("skill"),
    dailyWage: formData.get("dailyWage"),
    joinedOn: formData.get("joinedOn"),
  });
}

function futureJoin(joinedOn: string | undefined) {
  return joinedOn && joinedOn > todayISO() ? { joinedOn: ["Joining date cannot be in the future"] } : null;
}

export async function createTailor(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageProduction");
  const parsed = read(formData);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const future = futureJoin(parsed.data.joinedOn);
  if (future) return { errors: future, values: formValues(formData) };

  await connectDB();
  const { joinedOn, phone, ...rest } = parsed.data;
  const tailor = await Tailor.create({
    ...rest,
    ...(phone ? { phone } : {}),
    ...(joinedOn ? { joinedOn: isoToDate(joinedOn) ?? undefined } : {}),
    code: await nextTailorCode(),
    active: true,
  });
  await logActivity(user, {
    kind: "tailor",
    action: "create",
    message: `Added tailor ${tailor.name} (${tailor.code}) · grade ${tailor.grade} · ${formatMoney(tailor.dailyWage)}/day`,
  });
  touch();
  const stay = formData.get("stay") === "1";
  return { ok: true, message: `${tailor.name} added as ${tailor.code}`, redirectTo: stay ? undefined : `/sample-room/tailors/${tailor._id}` };
}

export async function updateTailor(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("manageProduction");
  if (!isObjectId(id)) return { message: "Tailor not found" };
  const parsed = read(formData);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const future = futureJoin(parsed.data.joinedOn);
  if (future) return { errors: future, values: formValues(formData) };

  await connectDB();
  const tailor = await Tailor.findById(id);
  if (!tailor) return { message: "Tailor not found" };
  const before = tailor.dailyWage;
  const { joinedOn, phone, ...rest } = parsed.data;
  tailor.set(rest);
  tailor.phone = phone ?? undefined;
  tailor.joinedOn = joinedOn ? isoToDate(joinedOn)! : undefined;
  await tailor.save();

  const wageNote = before !== tailor.dailyWage ? ` · wage ${formatMoney(before)} → ${formatMoney(tailor.dailyWage)}/day` : "";
  await logActivity(user, { kind: "tailor", action: "update", message: `Updated tailor ${tailor.name} (${tailor.code})${wageNote}` });
  touch();
  return { ok: true, message: `${tailor.name} saved` };
}

/** Activates / deactivates a tailor. Inactive tailors leave the daily sheet but keep their history. */
export async function toggleTailorActive(id: string): Promise<FormState> {
  const user = await requirePermission("manageProduction");
  if (!isObjectId(id)) return { message: "Tailor not found" };
  await connectDB();
  const tailor = await Tailor.findById(id);
  if (!tailor) return { message: "Tailor not found" };
  tailor.active = !tailor.active;
  await tailor.save();
  await logActivity(user, {
    kind: "tailor",
    action: tailor.active ? "activate" : "deactivate",
    message: `${tailor.active ? "Reactivated" : "Deactivated"} tailor ${tailor.name} (${tailor.code})`,
  });
  touch();
  return { ok: true, message: tailor.active ? `${tailor.name} is active again` : `${tailor.name} deactivated (history kept)` };
}

/** Hard delete, only for a tailor with no production history (e.g. added by mistake). */
export async function deleteTailor(id: string): Promise<FormState> {
  const user = await requirePermission("manageProduction");
  if (!isObjectId(id)) return { message: "Tailor not found" };
  await connectDB();
  const tailor = await Tailor.findById(id);
  if (!tailor) return { message: "Tailor not found" };
  if (await ProductionLog.exists({ tailor: tailor._id })) {
    return { message: `${tailor.name} has production history, so the record is kept. Deactivate instead.` };
  }
  await tailor.deleteOne();
  await logActivity(user, { kind: "tailor", action: "delete", message: `Deleted tailor ${tailor.name} (${tailor.code})` });
  touch();
  return { ok: true, message: `${tailor.name} deleted`, redirectTo: "/sample-room/tailors" };
}
