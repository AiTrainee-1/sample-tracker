"use server";

import { z } from "zod";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { DEPARTMENT_KEYS, DEPARTMENTS, SYSTEM_STAGE } from "@/lib/domain";
import { Order } from "@/lib/models/order";
import { Sample } from "@/lib/models/sample";
import { Settings } from "@/lib/models/settings";
import { StageTemplate } from "@/lib/models/stage-template";
import { User } from "@/lib/models/user";
import { ROLE_INFO } from "@/lib/roles";
import { otherActiveAdmins } from "@/lib/server/admin";
import { envAdmin, hashPassword } from "@/lib/server/auth";
import { logActivity, touch } from "@/lib/server/core";
import { loadDemoData, removeDemoData, totalDemo } from "@/lib/server/demo";
import {
  checkbox,
  fieldErrors,
  formValues,
  isObjectId,
  optionalText,
  requiredNumber,
  requiredText,
  userCreateSchema,
  userUpdateSchema,
  type FormState,
} from "@/lib/validations";

/* ==================================================================== users */

function readUser(formData: FormData) {
  return {
    name: formData.get("name"),
    username: formData.get("username"),
    role: formData.get("role"),
    password: formData.get("password"),
    phone: formData.get("phone"),
    email: formData.get("email"),
  };
}

export async function createUser(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requirePermission("manageUsers");
  const parsed = userCreateSchema.safeParse(readUser(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const { password, ...data } = parsed.data;

  const envName = envAdmin()?.username;
  if (envName && data.username === envName) {
    return { errors: { username: ["This username is reserved for the default administrator"] }, values: formValues(formData) };
  }
  await connectDB();
  if (await User.exists({ username: data.username })) {
    return { errors: { username: ["This username is already taken"] }, values: formValues(formData) };
  }
  const user = await User.create({ ...data, passwordHash: await hashPassword(password), active: true, isSystemAdmin: false });
  await logActivity(admin, { kind: "user", action: "create", message: `Created user ${user.username} (${ROLE_INFO[user.role].label})` });
  touch();
  return { ok: true, message: `${user.name} can now sign in as ${user.username}` };
}

export async function updateUser(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requirePermission("manageUsers");
  if (!isObjectId(id)) return { message: "User not found" };
  const parsed = userUpdateSchema.safeParse(readUser(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  const user = await User.findById(id);
  if (!user) return { message: "User not found" };
  if (user.isSystemAdmin) return { message: "The default administrator is managed through the server environment (.env)." };

  const { password, phone, email, ...rest } = parsed.data;
  if (user.role === "admin" && rest.role !== "admin" && user.active && (await otherActiveAdmins(id)) === 0) {
    return { errors: { role: ["At least one active administrator must remain"] }, values: formValues(formData) };
  }
  const roleChanged = user.role !== rest.role;
  const before = ROLE_INFO[user.role].label;
  user.name = rest.name;
  user.role = rest.role;
  user.phone = phone;
  user.email = email;
  if (password) user.passwordHash = await hashPassword(password);
  await user.save();

  const changes = [roleChanged ? `role ${before} → ${ROLE_INFO[user.role].label}` : null, password ? "password reset" : null].filter(Boolean);
  await logActivity(admin, {
    kind: "user",
    action: password ? "reset_password" : "update",
    message: `Updated user ${user.username}${changes.length ? ` (${changes.join(", ")})` : ""}`,
  });
  touch();
  return { ok: true, message: password ? `Saved. ${user.name}'s new password is active now.` : "User saved" };
}

export async function toggleUserActive(id: string): Promise<FormState> {
  const admin = await requirePermission("manageUsers");
  if (!isObjectId(id)) return { message: "User not found" };
  if (id === admin.id) return { message: "You cannot deactivate your own account." };
  await connectDB();
  const user = await User.findById(id);
  if (!user) return { message: "User not found" };
  if (user.isSystemAdmin) return { message: "The default administrator cannot be deactivated here." };
  if (user.active && user.role === "admin" && (await otherActiveAdmins(id)) === 0) return { message: "At least one active administrator must remain." };

  user.active = !user.active;
  await user.save();
  await logActivity(admin, { kind: "user", action: user.active ? "activate" : "deactivate", message: `${user.active ? "Activated" : "Deactivated"} user ${user.username}` });
  touch();
  return { ok: true, message: user.active ? `${user.name} can sign in again` : `${user.name} is signed out and can no longer sign in` };
}

/** Hard delete only for accounts with no history; everyone else is deactivated instead. */
export async function deleteUser(id: string): Promise<FormState> {
  const admin = await requirePermission("manageUsers");
  if (!isObjectId(id)) return { message: "User not found" };
  if (id === admin.id) return { message: "You cannot delete your own account." };
  await connectDB();
  const user = await User.findById(id);
  if (!user) return { message: "User not found" };
  if (user.isSystemAdmin) return { message: "The default administrator cannot be deleted." };
  const [orders, samples] = await Promise.all([
    Order.exists({ $or: [{ merchandiser: id }, { createdBy: id }] }),
    Sample.exists({ $or: [{ merchandiser: id }, { createdBy: id }] }),
  ]);
  if (orders || samples || user.lastLoginAt) {
    return { message: `${user.name} has history in the system. Deactivate the account instead, so past records keep their owner.` };
  }
  await user.deleteOne();
  await logActivity(admin, { kind: "user", action: "delete", message: `Deleted user ${user.username}` });
  touch();
  return { ok: true, message: `Deleted ${user.username}` };
}

/* ================================================================= workflow */

const stageSchema = z.object({
  name: requiredText("Stage name", 60, 2),
  department: z.enum(DEPARTMENT_KEYS, { error: "Choose a department" }),
  days: requiredNumber("Planned days", { min: 0, max: 60, int: true }),
  optional: checkbox,
  defaultOn: checkbox,
  description: optionalText(300),
});

function readStage(formData: FormData) {
  return stageSchema.safeParse({
    name: formData.get("name"),
    department: formData.get("department"),
    days: formData.get("days"),
    optional: formData.get("optional"),
    defaultOn: formData.get("defaultOn"),
    description: formData.get("description"),
  });
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30) || "stage";

/** Stages that always close the route, in this order. */
const TAIL = [SYSTEM_STAGE.dispatch, SYSTEM_STAGE.feedback] as string[];

export async function saveStage(id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requirePermission("manageWorkflow");
  const parsed = readStage(formData);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  const data = parsed.data;
  await connectDB();

  if (id) {
    if (!isObjectId(id)) return { message: "Stage not found" };
    const stage = await StageTemplate.findById(id);
    if (!stage) return { message: "Stage not found" };
    stage.name = data.name;
    stage.days = data.days;
    stage.description = data.description;
    if (!stage.system) {
      stage.department = data.department;
      stage.optional = data.optional;
      stage.defaultOn = data.optional ? data.defaultOn : true;
    }
    await stage.save();
    await logActivity(admin, { kind: "workflow", action: "update", message: `Updated stage ${stage.name} (${stage.days} day${stage.days === 1 ? "" : "s"}, ${DEPARTMENTS[stage.department].label})` });
    touch();
    return { ok: true, message: `${stage.name} saved. New samples are planned with it; existing samples keep their plan.` };
  }

  // New stage: insert just before Courier Dispatch.
  let key = slug(data.name);
  for (let n = 2; await StageTemplate.exists({ key }); n++) key = `${slug(data.name).slice(0, 27)}_${n}`;
  const all = await StageTemplate.find().sort({ seq: 1 }).select("key seq").lean();
  const dispatch = all.find((s) => s.key === SYSTEM_STAGE.dispatch);
  const prev = dispatch ? [...all].reverse().find((s) => s.seq < dispatch.seq) : all[all.length - 1];
  const seq = dispatch ? ((prev?.seq ?? 0) + dispatch.seq) / 2 : (prev?.seq ?? 0) + 10;
  const stage = await StageTemplate.create({
    key,
    name: data.name,
    department: data.department,
    days: data.days,
    optional: data.optional,
    defaultOn: data.optional ? data.defaultOn : true,
    description: data.description,
    seq,
    system: false,
    active: true,
  });
  await renumber();
  await logActivity(admin, { kind: "workflow", action: "create", message: `Added stage ${stage.name} (${DEPARTMENTS[stage.department].label}, ${stage.days} days)` });
  touch();
  return { ok: true, message: `${stage.name} added before Courier Dispatch` };
}

/** Re-spaces seq to 10, 20, 30… so moves never run out of room. */
async function renumber() {
  const all = await StageTemplate.find().sort({ seq: 1 }).select("_id").lean();
  await StageTemplate.bulkWrite(all.map((s, i) => ({ updateOne: { filter: { _id: s._id }, update: { $set: { seq: (i + 1) * 10 } } } })));
}

export async function moveStage(id: string, direction: "up" | "down"): Promise<FormState> {
  const admin = await requirePermission("manageWorkflow");
  if (!isObjectId(id)) return { message: "Stage not found" };
  await connectDB();
  const all = await StageTemplate.find().sort({ seq: 1 });
  const i = all.findIndex((s) => String(s._id) === id);
  if (i < 0) return { message: "Stage not found" };
  const j = direction === "up" ? i - 1 : i + 1;
  const a = all[i]!;
  const b = all[j];
  if (!b) return { message: direction === "up" ? "Already the first stage" : "Already the last stage" };
  if (TAIL.includes(a.key) || TAIL.includes(b.key)) return { message: "Courier Dispatch and Buyer Feedback always close the route." };
  [a.seq, b.seq] = [b.seq, a.seq];
  await Promise.all([a.save(), b.save()]);
  await logActivity(admin, { kind: "workflow", action: "reorder", message: `Moved stage ${a.name} ${direction === "up" ? "before" : "after"} ${b.name}` });
  touch();
  return { ok: true };
}

export async function toggleStageActive(id: string): Promise<FormState> {
  const admin = await requirePermission("manageWorkflow");
  if (!isObjectId(id)) return { message: "Stage not found" };
  await connectDB();
  const stage = await StageTemplate.findById(id);
  if (!stage) return { message: "Stage not found" };
  if (stage.system) return { message: `${stage.name} is a system stage and cannot be switched off.` };
  stage.active = !stage.active;
  await stage.save();
  await logActivity(admin, { kind: "workflow", action: stage.active ? "activate" : "deactivate", message: `${stage.active ? "Enabled" : "Disabled"} stage ${stage.name}` });
  touch();
  return { ok: true, message: stage.active ? `${stage.name} is back in the route for new samples` : `${stage.name} removed from the route for new samples` };
}

export async function deleteStage(id: string): Promise<FormState> {
  const admin = await requirePermission("manageWorkflow");
  if (!isObjectId(id)) return { message: "Stage not found" };
  await connectDB();
  const stage = await StageTemplate.findById(id);
  if (!stage) return { message: "Stage not found" };
  if (stage.system) return { message: `${stage.name} is a system stage and cannot be deleted.` };
  const used = await Sample.exists({ "stages.key": stage.key });
  if (used) return { message: `${stage.name} is used by existing samples. Disable it instead so their history stays readable.` };
  await stage.deleteOne();
  await renumber();
  await logActivity(admin, { kind: "workflow", action: "delete", message: `Deleted stage ${stage.name}` });
  touch();
  return { ok: true, message: `Deleted ${stage.name}` };
}

/* ================================================================= settings */

const settingsSchema = z.object({
  conversionWindowDays: requiredNumber("Conversion window", { min: 7, max: 180, int: true }),
  feedbackDays: requiredNumber("Feedback wait", { min: 1, max: 60, int: true }),
  workdayHours: requiredNumber("Shift hours", { min: 4, max: 12 }),
  costPerMinute: requiredNumber("Value per minute", { min: 0.1, max: 50 }),
  weeklyOff: requiredNumber("Weekly off", { min: -1, max: 6, int: true }),
});

export async function saveSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requirePermission("manageSettings");
  const parsed = settingsSchema.safeParse({
    conversionWindowDays: formData.get("conversionWindowDays"),
    feedbackDays: formData.get("feedbackDays"),
    workdayHours: formData.get("workdayHours"),
    costPerMinute: formData.get("costPerMinute"),
    weeklyOff: formData.get("weeklyOff"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };
  await connectDB();
  const before = await Settings.findById("global").lean();
  await Settings.findByIdAndUpdate("global", { $set: parsed.data }, { upsert: true, setDefaultsOnInsert: true });
  const changed = Object.entries(parsed.data)
    .filter(([k, v]) => (before as Record<string, unknown> | null)?.[k] !== v)
    .map(([k, v]) => `${k} → ${v}`);
  await logActivity(admin, { kind: "settings", action: "update", message: `Updated settings${changed.length ? `: ${changed.join(", ")}` : ""}` });
  touch();
  return { ok: true, message: "Settings saved" };
}

/* ================================================================ demo data */

export async function loadDemo(): Promise<FormState> {
  const admin = await requirePermission("manageSettings");
  const res = await loadDemoData(admin);
  if (!res.ok) return { message: res.message };
  await logActivity(admin, {
    kind: "system",
    action: "demo_load",
    message: `Loaded demo data: ${res.counts.buyers} buyers, ${res.counts.orders} styles, ${res.counts.samples} samples, ${res.counts.tailors} tailors`,
  });
  touch();
  return { ok: true, message: `Demo data loaded (${totalDemo(res.counts)} records)` };
}

export async function removeDemo(): Promise<FormState> {
  const admin = await requirePermission("manageSettings");
  const counts = await removeDemoData();
  await logActivity(admin, { kind: "system", action: "demo_remove", message: `Removed demo data (${totalDemo(counts)} records)` });
  touch();
  return { ok: true, message: `Removed ${totalDemo(counts)} demo records` };
}
