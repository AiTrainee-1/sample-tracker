"use client";

import { useState } from "react";
import { Eye, EyeOff, Lock, Save, ShieldAlert } from "lucide-react";
import { saveMailSettings } from "@/app/actions/mail";
import { ActionForm, CheckboxField, Field, FormMessage, SelectField, SubmitButton, TextField, controlClass, useFormCtx } from "@/components/ui/form";
import { cn, formatDateTime } from "@/lib/format";
import type { MailSettingsView } from "@/lib/server/mail";

type Props = {
  settings: Omit<MailSettingsView, "lastRunAt" | "lastRunDate" | "lastRunSummary">;
};

/** Gmail address, App Password (write-only) and follow-up options. */
export function MailSettingsForm({ settings }: Props) {
  return (
    <ActionForm action={saveMailSettings} className="space-y-5">
      <FormMessage />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          name="gmailUser"
          type="email"
          label="Gmail address"
          defaultValue={settings.gmailUser}
          placeholder="samples@yourcompany.com"
          autoComplete="off"
          hint="Gmail or Google Workspace account that sends the emails"
        />
        {/* Remounts (and empties) once a new password is stored, so it never lingers in the page. */}
        <AppPasswordField key={settings.passwordSetAt ?? "none"} settings={settings} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_200px]">
        <TextField name="fromName" label="Sender name" required defaultValue={settings.fromName} hint="Shown as the sender in the inbox" />
        <SelectField
          name="dueSoonDays"
          label="List “coming up” stages due within"
          defaultValue={String(settings.dueSoonDays)}
          options={[1, 2, 3, 4, 5, 6, 7].map((d) => ({
            value: String(d),
            label: `${d} day${d === 1 ? "" : "s"}`,
          }))}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CheckboxField
          name="enabled"
          label="Send daily follow-up emails"
          hint="Every morning around 9:00 AM IST, each merchandiser gets their overdue, due-today and coming-up stages."
          defaultChecked={settings.enabled}
        />
        <CheckboxField name="ccMd" label="Copy MD users" hint="The MD receives a copy of each merchandiser's follow-up email." defaultChecked={settings.ccMd} />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-ink-100 pt-4">
        <p className="mr-auto text-xs text-ink-400">Saving a new address or App Password also checks the Gmail login.</p>
        <SubmitButton pendingLabel="Saving & checking…" eta={6}>
          <Save /> Save settings
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

/**
 * Write-only password input. What is typed stays in the browser (it survives a failed save) and is only
 * sent with the form; the stored value is encrypted on the server and never comes back.
 */
function AppPasswordField({ settings }: Props) {
  const { state } = useFormCtx();
  const error = state.errors?.appPassword?.[0];
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const saved = settings.hasPassword;

  const status = !saved ? null : settings.passwordReadable ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
      <Lock className="size-3" aria-hidden /> Saved · encrypted
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">
      <ShieldAlert className="size-3" aria-hidden /> Saved but unreadable
    </span>
  );

  return (
    <Field
      label="App Password"
      name="appPassword"
      error={error}
      hint={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {status}
          <span>
            {!saved
              ? "16 letters from Google (spaces are fine)"
              : !settings.passwordReadable
                ? "The server key changed. Enter the App Password again and save."
                : `Set ${settings.passwordSetAt ? formatDateTime(settings.passwordSetAt) : "earlier"}${settings.passwordSetBy ? ` by ${settings.passwordSetBy}` : ""}. Leave blank to keep it.`}
          </span>
        </span>
      }
    >
      <div className="relative">
        <input
          id="appPassword"
          name="appPassword"
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={saved ? "•••• •••• •••• ••••  (saved)" : "abcd efgh ijkl mnop"}
          autoComplete="new-password"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={error ? "appPassword-error" : undefined}
          className={controlClass(!!error, cn("h-10 pr-10 font-mono tracking-wide"))}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute inset-y-0 right-0 grid w-10 place-items-center text-ink-400 hover:text-ink-700"
          aria-label={show ? "Hide what you typed" : "Show what you typed"}
          title={show ? "Hide" : "Show what you typed (the saved password is never shown)"}
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </Field>
  );
}
