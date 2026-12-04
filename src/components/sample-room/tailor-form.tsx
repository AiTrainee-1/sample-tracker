"use client";

import { IndianRupee } from "lucide-react";
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField, type FormAction } from "@/components/ui/form";
import { useDialog } from "@/components/ui/dialog";
import { MACHINE_SKILLS, SKILL_GRADES } from "@/lib/domain";
import type { TailorView } from "@/lib/types";

const GRADE_LABEL: Record<(typeof SKILL_GRADES)[number], string> = {
  A: "A · All operations, complex styles",
  B: "B · Most operations",
  C: "C · Simple operations / trainee",
};

/** Create / edit a tailor. Closes its Dialog (when inside one) after a successful save. */
export function TailorForm({
  action,
  tailor,
  today,
  stay = false,
  submitLabel,
}: {
  action: FormAction;
  tailor?: TailorView | null;
  today: string;
  /** Stay on the current page after creating (no redirect to the profile). */
  stay?: boolean;
  submitLabel?: string;
}) {
  const { close } = useDialog();
  const skills: string[] = [...MACHINE_SKILLS];
  if (tailor?.skill && !skills.includes(tailor.skill)) skills.push(tailor.skill);

  return (
    <ActionForm action={action} onSuccess={() => close()} className="space-y-4">
      {stay && <input type="hidden" name="stay" value="1" />}
      <FormMessage />
      {tailor && (
        <p className="rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-500 ring-1 ring-ink-100">
          Tailor code <b className="font-mono text-ink-800">{tailor.code}</b> stays the same. Wage changes apply to days saved from now on; saved days keep
          their wage snapshot.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="name" label="Full name" required defaultValue={tailor?.name} placeholder="e.g. Selvi Murugan" autoComplete="off" fieldClassName="sm:col-span-2" />
        <SelectField
          name="grade"
          label="Skill grade"
          required
          defaultValue={tailor?.grade ?? "B"}
          options={SKILL_GRADES.map((g) => ({ value: g, label: GRADE_LABEL[g] }))}
        />
        <SelectField name="skill" label="Machine skill" required defaultValue={tailor?.skill ?? MACHINE_SKILLS[0]} options={skills.map((s) => ({ value: s, label: s }))} />
        <TextField
          name="dailyWage"
          label="Daily wage (₹)"
          required
          type="number"
          inputMode="decimal"
          min={100}
          max={5000}
          step={10}
          defaultValue={tailor?.dailyWage ?? 650}
          hint={
            <span className="inline-flex items-center gap-1">
              <IndianRupee className="size-3" aria-hidden />
              Sample-room tailors in Tiruppur typically earn ₹550–750 a day.
            </span>
          }
        />
        <TextField name="joinedOn" label="Joined on" type="date" max={today} defaultValue={tailor?.joinedOn ?? ""} />
        <TextField name="phone" label="Phone" type="tel" inputMode="tel" defaultValue={tailor?.phone} placeholder="+91 98xxx xxxxx" autoComplete="off" fieldClassName="sm:col-span-2" />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <SubmitButton pendingLabel="Saving…">{submitLabel ?? (tailor ? "Save changes" : "Add tailor")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
