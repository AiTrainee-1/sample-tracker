import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models/user";
import { readSession } from "@/lib/session";
import { can, isRole, ROLE_INFO, type Permission, type Role } from "@/lib/roles";
import { isObjectId } from "@/lib/validations";

/** The narrow user object that is safe to pass around (never the password hash). */
export type CurrentUser = {
  id: string;
  name: string;
  username: string;
  role: Role;
  isSystemAdmin: boolean;
};

/**
 * Data Access Layer entry point: reads the session cookie and re-loads the user
 * from MongoDB (role and active flag are always fresh, never trusted from the
 * cookie). Wrapped in React `cache` so it runs once per request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await readSession();
  if (!session || !isObjectId(session.userId)) return null;

  await connectDB();
  const user = await User.findById(session.userId).select("name username role active isSystemAdmin").lean();
  if (!user || !user.active || !isRole(user.role)) return null;

  return { id: String(user._id), name: user.name, username: user.username, role: user.role, isSystemAdmin: !!user.isSystemAdmin };
});

/** Use in pages, Server Actions and Route Handlers that need a signed-in user. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (user) return user;
  // A cookie that verifies but points to a missing / disabled user must be cleared,
  // otherwise proxy.ts would bounce between /login and the home page.
  const session = await readSession();
  redirect(session ? "/api/auth/signout" : "/login");
}

/** Page guard: signed in AND allowed, otherwise sent to the user's own home. */
export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.role, permission)) redirect(ROLE_INFO[user.role].home);
  return user;
}

/** Page guard for a list of roles. */
export async function requireRoles(roles: readonly Role[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect(ROLE_INFO[user.role].home);
  return user;
}
