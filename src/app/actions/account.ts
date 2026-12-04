"use server";

import { connectDB } from "@/lib/db";
import { requireUser } from "@/lib/dal";
import { User } from "@/lib/models/user";
import { hashPassword, verifyUserPassword } from "@/lib/server/auth";
import { logActivity } from "@/lib/server/core";
import { fieldErrors, passwordChangeSchema, type FormState } from "@/lib/validations";

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.isSystemAdmin) return { message: "The default administrator's password is set by ADMIN_PASSWORD on the server." };
  const parsed = passwordChangeSchema.safeParse({ current: formData.get("current"), password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  if (!(await verifyUserPassword(user.id, parsed.data.current))) return { errors: { current: ["Current password is incorrect"] } };

  await connectDB();
  await User.updateOne({ _id: user.id }, { $set: { passwordHash: await hashPassword(parsed.data.password) } });
  await logActivity(user, { kind: "user", action: "password", message: `${user.name} changed their password` });
  return { ok: true, message: "Password changed" };
}
