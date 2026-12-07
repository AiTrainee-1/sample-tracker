"use client";

import { useState } from "react";
import { useDialog } from "@/components/ui/dialog";
import { ActionForm, FormMessage, SubmitButton, TextField, type FormAction } from "@/components/ui/form";
import { MANAGED_ROLES, ROLE_INFO } from "@/lib/roles";
import type { UserView } from "@/lib/types";

type ManagedRole = (typeof MANAGED_ROLES)[number];

/** Create or edit a merchandiser / MD account. Closes its Dialog after a successful save. */
export function UserForm({ action, user }: { action: FormAction; user?: UserView }) {
  const { close } = useDialog();
  const [role, setRole] = useState<ManagedRole>(user?.role === "md" ? "md" : "merchandiser");

  return (
    <ActionForm action={action} onSuccess={() => close()} className="space-y-4">
      <FormMessage />
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-ink-700">Portal</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {MANAGED_ROLES.map((r) => {
            const info = ROLE_INFO[r];
            return (
              <label
                key={r}
                className="cursor-pointer rounded-2xl border border-ink-200 bg-white/80 p-3 transition-all hover:border-brand/40 has-[:checked]:border-brand/60 has-[:checked]:bg-brand/[0.05] has-[:checked]:ring-4 has-[:checked]:ring-brand/10"
              >
                <span className="flex items-center gap-2">
                  <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="size-4 accent-[#155eef]" />
                  <span className="text-sm font-bold text-ink-900">{info.label}</span>
                </span>
                <span className="mt-1 block pl-6 text-xs leading-snug text-ink-500">{info.description}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="name" label="Full name" required defaultValue={user?.name} placeholder="e.g. Kavya Ramesh" autoComplete="off" fieldClassName="sm:col-span-2" />
        {user ? (
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-ink-700">Username</p>
            <p className="rounded-xl bg-ink-50 px-3.5 py-2.5 font-mono text-sm text-ink-700 ring-1 ring-ink-100">{user.username}</p>
          </div>
        ) : (
          <TextField name="username" label="Username" required placeholder="e.g. kavya.r" autoComplete="off" autoCapitalize="none" spellCheck={false} hint="Lowercase letters, digits, . - _" />
        )}
        <TextField
          name="password"
          type="password"
          label={user ? "New password" : "Password"}
          required={!user}
          autoComplete="new-password"
          hint={user ? "Leave blank to keep the current one" : "At least 8 characters"}
        />
        <TextField name="phone" label="Phone" defaultValue={user?.phone} inputMode="tel" placeholder="+91 98xxx xxxxx" />
        <TextField name="email" label="Email" type="email" defaultValue={user?.email} placeholder="name@company.com" />
      </div>
      <div className="flex justify-end pt-1">
        <SubmitButton pendingLabel="Saving…">{user ? "Save changes" : "Create account"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

