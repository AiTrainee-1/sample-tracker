"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/dal";
import { safeRedirectPath } from "@/lib/format";
import { ROLE_INFO, ROUTE_GUARDS } from "@/lib/roles";
import { authenticate } from "@/lib/server/auth";
import { logActivity } from "@/lib/server/core";
import { createSession, deleteSession } from "@/lib/session";
import { fieldErrors, loginSchema, type FormState } from "@/lib/validations";

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ username: formData.get("username"), password: formData.get("password") });
  const values = { username: String(formData.get("username") ?? ""), from: String(formData.get("from") ?? "") };
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  let result;
  try {
    result = await authenticate(parsed.data.username, parsed.data.password);
  } catch (error) {
    console.error("[login] database error", error);
    return { message: "Cannot reach the database right now. Please try again in a moment.", values };
  }

  if (!result.ok) {
    const message =
      result.reason === "disabled"
        ? "This account has been disabled. Please contact the administrator."
        : result.reason === "no_portal"
          ? "This account has no portal yet. Ask the administrator to set it to Merchandiser or MD."
          : result.reason === "misconfigured"
            ? "The administrator account is not configured on the server."
            : "Incorrect username or password.";
    return { message, values };
  }

  await createSession({ userId: result.user.id, role: result.user.role });
  await logActivity(result.user, { kind: "auth", action: "login", message: `${result.user.name} signed in` });

  // Only honour ?from= when the role may open it; otherwise go to the role's home.
  const home = ROLE_INFO[result.user.role].home;
  let target = safeRedirectPath(formData.get("from"), home);
  const guard = ROUTE_GUARDS.find((g) => target === g.prefix || target.startsWith(`${g.prefix}/`));
  if ((guard && !guard.roles.includes(result.user.role)) || target === "/" || target.startsWith("/login")) target = home;
  redirect(target);
}

export async function logout() {
  const user = await getCurrentUser();
  await deleteSession();
  if (user) await logActivity(user, { kind: "auth", action: "logout", message: `${user.name} signed out` });
  redirect("/login");
}
