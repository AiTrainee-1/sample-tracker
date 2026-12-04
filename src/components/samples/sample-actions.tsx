"use client";

import { useState } from "react";
import { BadgeCheck, CalendarClock, CalendarRange, CheckCheck, Pause, Play, Plus, RotateCcw, SkipForward, Trash2, Truck, XCircle } from "lucide-react";
import { addCost, dispatchSample, editStageDates, quickStage, recordFeedback, removeCost, replanSample, updateStage, type StageOp } from "@/app/actions/samples";
import { ActionButton, Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextField, TextareaField, useFormCtx } from "@/components/ui/form";
import { buttonStyles } from "@/components/ui/primitives";
import { COST_CATEGORIES, COURIERS, SAMPLE_TYPES, type FeedbackOutcome, type SampleTypeKey } from "@/lib/domain";
import { cn } from "@/lib/format";
import type { StageView } from "@/lib/types";

/* ------------------------------------------------------------ stage forms */

function StageOpForm({ sampleId, stage, op, today }: { sampleId: string; stage: StageView; op: StageOp; today: string }) {
  const { close } = useDialog();
  const label = op === "start" ? "Start stage" : op === "complete" ? "Mark complete" : op === "hold" ? "Put on hold" : "Save";
  return (
    <ActionForm action={updateStage.bind(null, sampleId, stage.id, op)} onSuccess={close} className="space-y-4">
      {(op === "start" || op === "complete") && (
        <TextField
          name="date"
          type="date"
          label={op === "start" ? "Started on" : "Completed on"}
          defaultValue={today}
          max={today}
          min={op === "complete" ? (stage.actualStart ?? undefined) : undefined}
          hint={`Planned ${op === "start" ? "start" : "finish"}: ${op === "start" ? stage.plannedStart : stage.plannedEnd}`}
        />
      )}
      {op === "hold" && <TextField name="holdReason" label="Why is it on hold?" required placeholder="Waiting for trims / lab dip approval / buyer comments…" autoFocus />}
      <TextareaField name="remarks" label="Remarks" rows={2} placeholder="Optional note for the team" />
      <div className="flex justify-end">
        <SubmitButton variant={op === "complete" ? "success" : op === "hold" ? "secondary" : "primary"} pendingLabel="Saving…">
          {op === "complete" ? <CheckCheck /> : op === "hold" ? <Pause /> : <Play />}
          {label}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function StageDatesForm({ sampleId, stage }: { sampleId: string; stage: StageView }) {
  const { close } = useDialog();
  return (
    <ActionForm action={editStageDates.bind(null, sampleId, stage.id)} onSuccess={close} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="plannedStart" type="date" label="Planned start" required defaultValue={stage.plannedStart} />
        <TextField name="plannedEnd" type="date" label="Planned end" required defaultValue={stage.plannedEnd} />
        <TextField name="actualStart" type="date" label="Actual start" defaultValue={stage.actualStart} disabled={stage.status === "skipped"} />
        <TextField name="actualEnd" type="date" label="Actual end" defaultValue={stage.actualEnd} disabled={stage.status !== "completed"} />
      </div>
      <p className="text-xs text-ink-500">Corrections are logged in the activity trail.</p>
      <div className="flex justify-end">
        <SubmitButton pendingLabel="Saving…">
          <CalendarRange /> Save dates
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Per-stage controls shown in the Gantt rows. */
export function StageActions({ sampleId, stage, today, canAct, canOverride, locked }: { sampleId: string; stage: StageView; today: string; canAct: boolean; canOverride: boolean; locked: boolean }) {
  if (locked) return null;
  const special = stage.key === "dispatch" || stage.key === "feedback";
  const open = stage.status !== "completed" && stage.status !== "skipped";
  const icon = "grid size-8 place-items-center rounded-lg text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-800 [&_svg]:size-4";

  return (
    <div className="flex items-center gap-1">
      {canAct && !special && stage.status === "pending" && (
        <Dialog title={`Start ${stage.name}`} trigger={<button type="button" className={buttonStyles("soft", "xs")}><Play /> Start</button>}>
          <StageOpForm sampleId={sampleId} stage={stage} op="start" today={today} />
        </Dialog>
      )}
      {canAct && !special && (stage.status === "in_progress" || stage.status === "pending") && (
        <Dialog title={`Complete ${stage.name}`} trigger={<button type="button" className={buttonStyles(stage.status === "in_progress" ? "success" : "secondary", "xs")}><CheckCheck /> Done</button>}>
          <StageOpForm sampleId={sampleId} stage={stage} op="complete" today={today} />
        </Dialog>
      )}
      {canAct && stage.status === "on_hold" && (
        <ActionButton action={quickStage.bind(null, sampleId, stage.id, "resume")} variant="soft" size="xs">
          <Play /> Resume
        </ActionButton>
      )}
      {canAct && open && stage.status !== "on_hold" && !special && (
        <Dialog title={`Hold ${stage.name}`} trigger={<button type="button" className={icon} title="Put on hold" aria-label="Put on hold"><Pause /></button>}>
          <StageOpForm sampleId={sampleId} stage={stage} op="hold" today={today} />
        </Dialog>
      )}
      {canOverride && open && !special && stage.key !== "stitching" && (
        <ActionButton action={quickStage.bind(null, sampleId, stage.id, "skip")} confirm={`Skip "${stage.name}" for this sample?`} variant="ghost" size="xs" title="Skip stage" className="px-2">
          <SkipForward />
        </ActionButton>
      )}
      {canOverride && !open && !special && (
        <ActionButton action={quickStage.bind(null, sampleId, stage.id, "reopen")} confirm={`Reopen "${stage.name}"?`} variant="ghost" size="xs" title="Reopen stage" className="px-2">
          <RotateCcw />
        </ActionButton>
      )}
      {canOverride && (
        <Dialog title={`Correct dates · ${stage.name}`} trigger={<button type="button" className={icon} title="Correct dates" aria-label="Correct dates"><CalendarClock /></button>}>
          <StageDatesForm sampleId={sampleId} stage={stage} />
        </Dialog>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- dispatch */

export function DispatchForm({ sampleId, today, quantity, blockers }: { sampleId: string; today: string; quantity: number; blockers: string[] }) {
  return (
    <ActionForm action={dispatchSample.bind(null, sampleId)} className="space-y-4">
      {blockers.length > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 ring-1 ring-amber-200">Still open before dispatch: {blockers.join(", ")}</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="date" type="date" label="Dispatch date" required defaultValue={today} max={today} />
        <SelectField name="courier" label="Courier" required defaultValue="DHL Express" options={COURIERS.map((c) => ({ value: c, label: c }))} />
        <TextField name="awb" label="AWB / tracking no." placeholder="1234567890" />
        <TextField name="pieces" type="number" label="Pieces sent" defaultValue={quantity} min={1} />
      </div>
      <TextField name="remarks" label="Remarks" placeholder="Sent with measurement sheet and trim card" />
      <SubmitButton className="w-full" disabled={blockers.length > 0} pendingLabel="Dispatching…">
        <Truck /> Record dispatch
      </SubmitButton>
    </ActionForm>
  );
}

/* ---------------------------------------------------------------- feedback */

const OUTCOMES: Array<{ value: FeedbackOutcome; label: string; hint: string; cls: string; icon: typeof BadgeCheck }> = [
  { value: "approved", label: "Approved", hint: "Buyer accepted it", cls: "peer-checked:border-emerald-400 peer-checked:bg-emerald-50 peer-checked:text-emerald-800", icon: BadgeCheck },
  { value: "revision", label: "Revision", hint: "Changes requested", cls: "peer-checked:border-orange-400 peer-checked:bg-orange-50 peer-checked:text-orange-800", icon: RotateCcw },
  { value: "rejected", label: "Rejected", hint: "Dropped / failed", cls: "peer-checked:border-rose-400 peer-checked:bg-rose-50 peer-checked:text-rose-800", icon: XCircle },
];

function FeedbackFields({ today, minDate, type }: { today: string; minDate: string | null; type: SampleTypeKey }) {
  const { state } = useFormCtx();
  const [outcome, setOutcome] = useState<FeedbackOutcome | "">((state.values?.outcome as FeedbackOutcome) ?? "");
  const nextSuggestion: SampleTypeKey = outcome === "revision" ? type : type === "proto" ? "fit" : type === "fit" ? "size_set" : type === "size_set" ? "pp" : type === "salesman" ? "pp" : "top";
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Buyer decision">
        {OUTCOMES.map((o) => (
          <label key={o.value} className="cursor-pointer">
            <input type="radio" name="outcome" value={o.value} className="peer sr-only" checked={outcome === o.value} onChange={() => setOutcome(o.value)} />
            <span className={cn("flex flex-col items-center gap-1 rounded-xl border-2 border-ink-200 bg-white px-2 py-3 text-center text-ink-600 transition-all hover:border-ink-300", o.cls)}>
              <o.icon className="size-5" />
              <span className="text-[13px] font-bold">{o.label}</span>
              <span className="text-[10.5px] opacity-75">{o.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {state.errors?.outcome && <p className="text-xs font-medium text-rose-600">{state.errors.outcome[0]}</p>}
      <TextField name="date" type="date" label="Feedback received on" required defaultValue={today} max={today} min={minDate ?? undefined} />
      <TextareaField name="comments" label="Buyer comments" rows={3} placeholder="Fit: increase chest by 1 cm; print placement 2 cm lower…" />
      {outcome && outcome !== "rejected" && (
        <div className="space-y-3 rounded-2xl bg-ink-50/80 p-3 ring-1 ring-ink-100">
          <CheckboxField name="createNext" defaultChecked={outcome === "revision"} label={outcome === "revision" ? "Plan the revised sample now" : "Plan the next sample now"} hint="Creates the next sample with the same stage route, starting next working day." />
          <SelectField key={outcome} name="nextType" label="Next sample type" defaultValue={nextSuggestion} options={SAMPLE_TYPES.map((t) => ({ value: t.key, label: t.label }))} />
        </div>
      )}
    </div>
  );
}

export function FeedbackForm({ sampleId, today, minDate, type }: { sampleId: string; today: string; minDate: string | null; type: SampleTypeKey }) {
  return (
    <ActionForm action={recordFeedback.bind(null, sampleId)} className="space-y-4">
      <FeedbackFields today={today} minDate={minDate} type={type} />
      <SubmitButton className="w-full" pendingLabel="Saving…">
        <BadgeCheck /> Save buyer feedback
      </SubmitButton>
    </ActionForm>
  );
}

/* ------------------------------------------------------------------- costs */

function CostForm({ sampleId, today }: { sampleId: string; today: string }) {
  const { close } = useDialog();
  return (
    <ActionForm action={addCost.bind(null, sampleId)} onSuccess={close} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="category" label="Category" required defaultValue="fabric" options={COST_CATEGORIES.map((c) => ({ value: c.key, label: c.label }))} />
        <TextField name="amount" type="number" step="0.01" min={0} label="Amount ₹" required placeholder="850" autoFocus />
        <TextField name="date" type="date" label="Date" required defaultValue={today} max={today} />
        <TextField name="note" label="Note" placeholder="2 kg navy jersey, lab dip ×3…" />
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingLabel="Adding…">
          <Plus /> Add cost
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

export function AddCostButton({ sampleId, today }: { sampleId: string; today: string }) {
  return (
    <Dialog
      title="Add a sample cost"
      description="Material, processing, trims, embellishment or courier spent on this sample."
      trigger={
        <button type="button" className={buttonStyles("soft", "xs")}>
          <Plus /> Add cost
        </button>
      }
    >
      <CostForm sampleId={sampleId} today={today} />
    </Dialog>
  );
}

export function RemoveCostButton({ sampleId, costId }: { sampleId: string; costId: string }) {
  return (
    <ActionButton action={removeCost.bind(null, sampleId, costId)} confirm="Remove this cost line?" variant="ghost" size="xs" title="Remove" className="px-1.5 text-ink-400 hover:text-rose-600" successMessage="Cost removed">
      <Trash2 />
    </ActionButton>
  );
}

/* ------------------------------------------------------------------ replan */

function ReplanForm({ sampleId, today }: { sampleId: string; today: string }) {
  const { close } = useDialog();
  return (
    <ActionForm action={replanSample.bind(null, sampleId)} onSuccess={close} className="space-y-4">
      <TextField name="from" type="date" label="Re-plan pending stages from" required defaultValue={today} hint="Stages not yet started are laid out again from this date, keeping their durations. Started and completed stages keep their dates." />
      <div className="flex justify-end">
        <SubmitButton pendingLabel="Re-planning…">
          <CalendarRange /> Re-plan
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

export function ReplanButton({ sampleId, today }: { sampleId: string; today: string }) {
  return (
    <Dialog
      title="Re-plan open stages"
      trigger={
        <button type="button" className={buttonStyles("secondary")}>
          <CalendarRange /> Re-plan
        </button>
      }
    >
      <ReplanForm sampleId={sampleId} today={today} />
    </Dialog>
  );
}
