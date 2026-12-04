import type { Metadata } from "next";
import { CalendarOff, Clock, IndianRupee, MessageSquareReply, Repeat2 } from "lucide-react";
import type { ReactNode } from "react";
import { saveSettings } from "@/app/actions/admin";
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { Reveal } from "@/components/ui/motion";
import { Card, PageHeader } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { DEFAULT_SETTINGS } from "@/lib/domain";
import { formatMoney } from "@/lib/format";
import { getSettings } from "@/lib/server/core";

export const metadata: Metadata = { title: "Settings" };

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Section({ icon, title, children, note }: { icon: ReactNode; title: string; children: ReactNode; note: ReactNode }) {
  return (
    <div className="grid gap-4 border-b border-ink-100 py-6 first:pt-0 last:border-0 last:pb-0 md:grid-cols-[1fr_1.4fr]">
      <div>
        <h2 className="flex items-center gap-2 text-[15px] font-bold text-ink-900">
          <span className="grid size-7 place-items-center rounded-lg bg-brand/10 text-brand [&_svg]:size-4">{icon}</span>
          {title}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-500">{note}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}

export default async function SettingsPage() {
  await requirePermission("manageSettings");
  const s = await getSettings();
  const dayValue = s.costPerMinute * s.workdayHours * 60;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Admin Portal" title="Settings" subtitle="Factory rules the planner, the conversion clock and the sample-room maths use." icon="Settings2" tone="slate" />
      <Reveal>
        <Card className="p-6 md:p-8">
          <ActionForm action={saveSettings} className="space-y-0">
            <FormMessage />
            <Section
              icon={<Repeat2 />}
              title="Bulk conversion"
              note={
                <>
                  Dispatching a sample marked <b>final</b> starts the clock. A style with no bulk PO after this many calendar days is reported as{" "}
                  <b>Not converted</b>. Changing it re-evaluates every open style immediately.
                </>
              }
            >
              <TextField
                name="conversionWindowDays"
                label="Conversion window (days)"
                type="number"
                min={7}
                max={180}
                required
                defaultValue={String(s.conversionWindowDays)}
                hint={`Default ${DEFAULT_SETTINGS.conversionWindowDays}`}
              />
            </Section>

            <Section
              icon={<MessageSquareReply />}
              title="Buyer feedback"
              note="How long the merchandiser expects to wait for the buyer's comments after courier dispatch. The feedback stage is planned this many days after the actual dispatch date."
            >
              <TextField name="feedbackDays" label="Feedback wait (days)" type="number" min={1} max={60} required defaultValue={String(s.feedbackDays)} hint={`Default ${DEFAULT_SETTINGS.feedbackDays}`} />
            </Section>

            <Section
              icon={<CalendarOff />}
              title="Working calendar"
              note="Planned dates skip the weekly off. Stage days in Workflow Stages are counted in working days."
            >
              <SelectField
                name="weeklyOff"
                label="Weekly off"
                required
                defaultValue={String(s.weeklyOff)}
                options={[...WEEKDAYS.map((d, i) => ({ value: String(i), label: d })), { value: "-1", label: "No weekly off (7-day week)" }]}
              />
            </Section>

            <Section
              icon={<Clock />}
              title="Sample room"
              note={
                <>
                  Shift hours set each tailor&apos;s available minutes; <b>₹ per standard minute</b> values their output (pieces × SAM × rate). A full shift at 100%
                  efficiency is worth <b>{formatMoney(dayValue)}</b> today: a tailor earning more than that per day can only cover their wage with overtime or above-standard
                  efficiency.
                </>
              }
            >
              <TextField name="workdayHours" label="Shift hours per day" type="number" step="0.5" min={4} max={12} required defaultValue={String(s.workdayHours)} />
              <TextField
                name="costPerMinute"
                label="₹ per standard minute"
                type="number"
                step="0.05"
                min={0.1}
                max={50}
                required
                defaultValue={String(s.costPerMinute)}
                hint={`Default ₹${DEFAULT_SETTINGS.costPerMinute}`}
              />
            </Section>

            <div className="flex items-center justify-between gap-3 pt-6">
              <p className="flex items-center gap-1.5 text-xs text-ink-500">
                <IndianRupee className="size-3.5" /> Saved production days keep their wage and rate snapshots.
              </p>
              <SubmitButton pendingLabel="Saving…">Save settings</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </Reveal>
    </div>
  );
}
