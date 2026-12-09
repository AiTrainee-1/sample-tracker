import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models/user";
import { isRole, type Role } from "@/lib/roles";
import { repairUserIndexes } from "@/lib/server/user-indexes";

/** Compares two secrets in constant time (hashing first equalises the lengths). */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb);
}

/** The default administrator configured in the environment (ADMIN_USERNAME / ADMIN_PASSWORD). */
export function envAdmin(): { username: string; password: string; name: string } | null {
  const username = process.env.ADMIN_USERNAME?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) return null;
  return { username, password, name: process.env.ADMIN_NAME?.trim() || "System Administrator" };
}

/**
 * Makes sure the env administrator has a User document (so activity, ownership and
 * sessions work like any other user). Its password is never stored: it is checked
 * against ADMIN_PASSWORD on every sign-in.
 */
export async function ensureSystemAdmin() {
  const admin = envAdmin();
  if (!admin) return null;
  await connectDB();
  await repairUserIndexes();
  // An older env admin (ADMIN_USERNAME changed) loses the flag; it has no stored password, so it cannot sign in.
  await User.updateMany({ isSystemAdmin: true, username: { $ne: admin.username } }, { $set: { isSystemAdmin: false, active: false } });
  return User.findOneAndUpdate(
    { username: admin.username },
    { $set: { role: "admin", isSystemAdmin: true, active: true, name: admin.name } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  ).lean();
}

// Comparing against a real hash keeps the response time the same whether or not
// the username exists (no user enumeration by timing).
let dummyHash: string | null = null;
function getDummyHash(): string {
  return (dummyHash ??= bcrypt.hashSync("timing-equaliser", 10));
}

export type AuthResult = { ok: true; user: { id: string; name: string; role: Role } } | { ok: false; reason: "invalid" | "disabled" | "misconfigured" | "no_portal" };

export async function authenticate(username: string, password: string): Promise<AuthResult> {
  const login = username.trim().toLowerCase();
  const admin = envAdmin();

  if (admin && login === admin.username) {
    if (!safeEqual(password, admin.password)) return { ok: false, reason: "invalid" };
    const user = await ensureSystemAdmin();
    if (!user) return { ok: false, reason: "misconfigured" };
    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
    return { ok: true, user: { id: String(user._id), name: user.name, role: user.role } };
  }

  await connectDB();
  const user = await User.findOne({ username: login }).select("+passwordHash name role active isSystemAdmin");
  if (!user || !user.passwordHash || user.isSystemAdmin) {
    await bcrypt.compare(password, getDummyHash());
    return { ok: false, reason: "invalid" };
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return { ok: false, reason: "invalid" };
  if (!user.active) return { ok: false, reason: "disabled" };
  // A role from the first version of the app (sample_manager, pattern_master, ...): no portal yet.
  if (!isRole(user.role)) return { ok: false, reason: "no_portal" };

  user.lastLoginAt = new Date();
  await user.save();
  return { ok: true, user: { id: String(user._id), name: user.name, role: user.role } };
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyUserPassword(userId: string, password: string): Promise<boolean> {
  await connectDB();
  const user = await User.findById(userId).select("+passwordHash isSystemAdmin username");
  if (!user) return false;
  if (user.isSystemAdmin) {
    const admin = envAdmin();
    return !!admin && admin.username === user.username && safeEqual(password, admin.password);
  }
  return !!user.passwordHash && bcrypt.compare(password, user.passwordHash);
}
