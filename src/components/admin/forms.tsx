"use client";

import { useState } from "react";
import { useDialog } from "@/components/ui/dialog";
import { ActionForm, CheckboxField, FormMessage, SelectField, SubmitButton, TextField, TextareaField, type FormAction } from "@/components/ui/form";
import { DEPARTMENT_KEYS, DEPARTMENTS } from "@/lib/domain";
import { ROLE_INFO, ROLES, type Role } from "@/lib/roles";
import type { StageTemplateDTO } from "@/lib/server/core";
import type { UserView } from "@/lib/types";

const ROLE_OPTIONS = ROLES.map((r) => ({ value: r, label: ROLE_INFO[r].label }));

/** Create or edit a user. Closes its Dialog after a successful save. */
export function UserForm({ action, user }: { action: FormAction; user?: UserView }) {
  const { close } = useDialog();
  const [role, setRole] = useState<Role>(user?.role ?? "merchandiser");
  const info = ROLE_INFO[role];

  return (
    <ActionForm action={action} onSuccess={() => close()} className="space-y-4">
      <FormMessage />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="name" label="Full name" required defaultValue={user?.name} placeholder="e.g. Kavya Ramesh" autoComplete="off" fieldClassName="sm:col-span-2" />
        {user ? (
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-[13px] font-semibold text-ink-700">Username</p>
            <p className="rounded-xl bg-ink-50 px-3.5 py-2.5 font-mono text-sm text-ink-700 ring-1 ring-ink-100">{user.username}</p>
          </div>
        ) : (
          <TextField
            name="username"
            label="Username"
            required
            placeholder="e.g. kavya.r"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            hint="Used to sign in. Lowercase letters, digits, . - _"
          />
        )}
        <SelectField
          name="role"
          label="Role"
          required
          defaultValue={role}
          options={ROLE_OPTIONS}
          onChange={(e) => setRole(e.target.value as Role)}
          fieldClassName={user ? "sm:col-span-2" : undefined}
        />
        <p className="-mt-1 rounded-xl bg-brand/[0.05] px-3 py-2 text-xs text-ink-600 ring-1 ring-brand/10 sm:col-span-2">
          <b className="text-ink-800">{info.portal}:</b> {info.description}
          {info.departments.length > 0 && role !== "admin" && (
            <>
              {" "}
              Updates stages in {info.departments.map((d) => DEPARTMENTS[d].label).join(", ")}.
            </>
          )}
        </p>
        <TextField
          name="password"
          type="password"
          label={user ? "New password" : "Password"}
          required={!user}
          autoComplete="new-password"
          hint={user ? "Leave blank to keep the current password" : "At least 8 characters. Share it with the user privately."}
        />
        <TextField name="phone" label="Phone" defaultValue={user?.phone} inputMode="tel" placeholder="+91 98xxx xxxxx" />
        <TextField name="email" label="Email" type="email" defaultValue={user?.email} placeholder="name@company.com" fieldClassName="sm:col-span-2" />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <SubmitButton pendingLabel="Saving…">{user ? "Save changes" : "Create user"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Create or edit a workflow stage. System stages keep their department and are always on. */
export function StageForm({ action, stage }: { action: FormAction; stage?: StageTemplateDTO }) {
  const { close } = useDialog();
  const [optional, setOptional] = useState(stage?.optional ?? false);
  const locked = !!stage?.system;

  return (
    <ActionForm action={action} onSuccess={() => close()} className="space-y-4">
      <FormMessage />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField name="name" label="Stage name" required defaultValue={stage?.name} placeholder="e.g. Washing" fieldClassName="sm:col-span-2" />
        <TextField name="days" label="Planned days" type="number" min={0} max={60} required defaultValue={String(stage?.days ?? 1)} hint="Working days" />
        {locked ? (
          <div className="sm:col-span-3">
            <p className="mb-1.5 text-[13px] font-semibold text-ink-700">Department</p>
            <p className="rounded-xl bg-ink-50 px-3.5 py-2.5 text-sm text-ink-700 ring-1 ring-ink-100">
              {DEPARTMENTS[stage!.department].label} <span className="text-ink-400">· fixed for system stages</span>
            </p>
            <input type="hidden" name="department" value={stage!.department} />
          </div>
        ) : (
          <SelectField
            name="department"
            label="Department (who updates it)"
            required
            defaultValue={stage?.department ?? "fabric"}
            options={DEPARTMENT_KEYS.map((d) => ({ value: d, label: DEPARTMENTS[d].label }))}
            fieldClassName="sm:col-span-3"
          />
        )}
        <TextareaField name="description" label="What happens in this stage" defaultValue={stage?.description} rows={2} fieldClassName="sm:col-span-3" />
      </div>
      {!locked && (
        <div className="grid gap-3 sm:grid-cols-2" onChange={(e) => (e.target as HTMLInputElement).name === "optional" && setOptional((e.target as HTMLInputElement).checked)}>
          <CheckboxField name="optional" label="Optional stage" hint="Merchandisers can switch it on or off per sample" defaultChecked={stage?.optional ?? false} />
          {optional && <CheckboxField name="defaultOn" label="On by default" hint="Ticked when a new sample is planned" defaultChecked={stage?.defaultOn ?? true} />}
          {!optional && <input type="hidden" name="defaultOn" value="on" />}
        </div>
      )}
      <div className="flex justify-end pt-1">
        <SubmitButton pendingLabel="Saving…">{stage ? "Save stage" : "Add stage"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
