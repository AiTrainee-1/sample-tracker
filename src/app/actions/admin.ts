"use server";
// Admin portal: MD and merchandiser accounts, plus the demo dataset.

import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { SampleOrder } from "@/lib/models/sample-order";
import { User } from "@/lib/models/user";
import { ROLE_INFO } from "@/lib/roles";
import { envAdmin, hashPassword } from "@/lib/server/auth";
import { logActivity, touch } from "@/lib/server/core";
import { duplicateKeyField, duplicateMessage, repairUserIndexes } from "@/lib/server/user-indexes";
import { loadDemoData, removeDemoData, totalDemo } from "@/lib/server/demo";
import { fieldErrors, formValues, isObjectId, userCreateSchema, userUpdateSchema, type FormState } from "@/lib/validations";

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

  if (data.username === envAdmin()?.username) {
    return { errors: { username: ["This username is reserved for the administrator"] }, values: formValues(formData) };
  }
  await connectDB();
  await repairUserIndexes();
  if (await User.exists({ username: data.username })) {
    return { errors: { username: ["This username is already taken"] }, values: formValues(formData) };
  }
  let user;
  try {
    user = await User.create({ ...data, passwordHash: await hashPassword(password), active: true, isSystemAdmin: false });
  } catch (error) {
    // A unique index rejected the account (e.g. a username taken a moment ago): say which field, never crash the page.
    const field = duplicateKeyField(error);
    if (!field) throw error;
    const key = field === "username" || field === "email" || field === "phone" ? field : null;
    return key ? { errors: { [key]: [duplicateMessage(field)] }, values: formValues(formData) } : { message: duplicateMessage(field), values: formValues(formData) };
  }
  await logActivity(admin, { kind: "user", action: "create", message: `Created ${ROLE_INFO[user.role].label} account ${user.username}` });
  touch();
  return { ok: true, message: `${user.name} can now sign in as ${user.username}` };
}

export async function updateUser(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requirePermission("manageUsers");
  if (!isObjectId(id)) return { message: "User not found" };
  const parsed = userUpdateSchema.safeParse(readUser(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: formValues(formData) };

  await connectDB();
  await repairUserIndexes();
  const user = await User.findById(id);
  if (!user) return { message: "User not found" };
  if (user.isSystemAdmin || user.role === "admin") return { message: "The administrator account is managed through the server environment (.env)." };

  const { password, phone, email, name, role } = parsed.data;
  const roleChanged = user.role !== role;
  user.name = name;
  user.role = role;
  user.phone = phone;
  user.email = email;
  if (password) user.passwordHash = await hashPassword(password);
  try {
    await user.save();
  } catch (error) {
    const field = duplicateKeyField(error);
    if (!field) throw error;
    const key = field === "email" || field === "phone" ? field : null;
    return key ? { errors: { [key]: [duplicateMessage(field)] }, values: formValues(formData) } : { message: duplicateMessage(field), values: formValues(formData) };
  }

  const changes = [roleChanged ? `now ${ROLE_INFO[role].label}` : null, password ? "password reset" : null].filter(Boolean);
  await logActivity(admin, {
    kind: "user",
    action: password ? "reset_password" : "update",
    message: `Updated account ${user.username}${changes.length ? ` (${changes.join(", ")})` : ""}`,
  });
  touch();
  return { ok: true, message: password ? `Saved. ${user.name}'s new password works now.` : "Account saved" };
}

export async function toggleUserActive(id: string): Promise<FormState> {
  const admin = await requirePermission("manageUsers");
  if (!isObjectId(id) || id === admin.id) return { message: "User not found" };
  await connectDB();
  const user = await User.findById(id);
  if (!user) return { message: "User not found" };
  if (user.isSystemAdmin || user.role === "admin") return { message: "The administrator account cannot be switched off here." };

  user.active = !user.active;
  await user.save();
  await logActivity(admin, { kind: "user", action: user.active ? "activate" : "deactivate", message: `${user.active ? "Restored" : "Removed"} access for ${user.username}` });
  touch();
  return { ok: true, message: user.active ? `${user.name} can sign in again` : `${user.name} is signed out and can no longer sign in` };
}

/** Hard delete only for accounts with no history; anyone else is switched off instead. */
export async function deleteUser(id: string): Promise<FormState> {
  const admin = await requirePermission("manageUsers");
  if (!isObjectId(id) || id === admin.id) return { message: "User not found" };
  await connectDB();
  const user = await User.findById(id);
  if (!user) return { message: "User not found" };
  if (user.isSystemAdmin || user.role === "admin") return { message: "The administrator account cannot be deleted." };
  const orders = await SampleOrder.exists({ $or: [{ merchandiser: id }, { createdBy: id }] });
  if (orders || user.lastLoginAt) {
    return { message: `${user.name} has history in the system. Switch off their access instead, so past records keep their owner.` };
  }
  await user.deleteOne();
  await logActivity(admin, { kind: "user", action: "delete", message: `Deleted account ${user.username}` });
  touch();
  return { ok: true, message: `Deleted ${user.username}` };
}

/* ================================================================ demo data */

export async function loadDemo(): Promise<FormState> {
  const admin = await requirePermission("manageUsers");
  const res = await loadDemoData(admin);
  if (!res.ok) return { message: res.message };
  await logActivity(admin, {
    kind: "system",
    action: "demo_load",
    message: `Loaded demo data: ${res.counts.users} users, ${res.counts.buyers} buyers, ${res.counts.orders} sample orders, ${res.counts.messages} chat messages`,
  });
  touch();
  return { ok: true, message: `Demo data loaded (${totalDemo(res.counts)} records)` };
}

export async function removeDemo(): Promise<FormState> {
  const admin = await requirePermission("manageUsers");
  const counts = await removeDemoData();
  await logActivity(admin, { kind: "system", action: "demo_remove", message: `Removed demo data (${totalDemo(counts)} records)` });
  touch();
  return { ok: true, message: `Removed ${totalDemo(counts)} demo records` };
}
