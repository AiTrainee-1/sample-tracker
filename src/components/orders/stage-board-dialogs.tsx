"use client";

import { useState, useTransition } from "react";
import { AlarmClock, CheckCheck, CircleCheck, Forward, MessageSquareText, Paperclip, RotateCcw, Trash2 } from "lucide-react";
import { Busy } from "@/components/ui/busy";
import { toast } from "sonner";
import { addRemark, attachStageFiles, markStageDone, recordDelay, removeStageFile, reopenStage } from "@/app/actions/stage-updates";
import { FilePicker } from "@/components/files/file-picker";
import { FileList } from "@/components/files/file-list";
import { ActionButton, Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, Field, FormMessage, SubmitButton, TextField, TextareaField, controlClass, useFormCtx } from "@/components/ui/form";
import { buttonStyles, type ButtonSize } from "@/components/ui/primitives";
import { SelectMenu } from "@/components/ui/select-menu";
import { addDaysISO, cn, diffDays, formatDate, formatDateTime } from "@/lib/format";
import { nextStageKey } from "@/lib/stages";
import type { FileView, OrderView, StageView } from "@/lib/types";

type Ctx = { order: OrderView; stage: StageView; today: string; size?: ButtonSize };

const maxIso = (a: string, b: string) => (a > b ? a : b);
const minIso = (a: string, b: string) => (a < b ? a : b);

/** Stages whose plan moves when `key` gets more days (it, its group, and everything timed after them). */
export function dependentsOf(stages: StageView[], key: string): StageView[] {
  const self = stages.find((s) => s.key === key);
  const affected = new Set<string>([key]);
  if (self?.parent) affected.add(self.parent);
  const out: StageView[] = [];
  for (const s of stages) {
    if (affected.has(s.key)) continue;
    if (s.after.some((a) => affected.has(a))) {
      affected.add(s.key);
      out.push(s);
    }
  }
  return out;
}

/* ===================================================================== Done */

export function DoneButton({ order, stage, today, size = "xs" }: Ctx) {
  if (!stage.canDone) {
    const why = stage.health === "overdue" ? "Overdue: record the delay first, then mark it done" : "Not available";
    return (
      <span title={why} className="inline-flex">
        <button type="button" disabled className={buttonStyles("success", size)} aria-label={`Done (${why})`}>
          <CircleCheck /> Done
        </button>
      </span>
    );
  }
  return (
    <Dialog
      size="md"
      title={`Mark "${stage.name}" done`}
      description={`${order.code} · ${order.name}`}
      icon={
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-lg [&_svg]:size-5">
          <CheckCheck />
        </span>
      }
      trigger={
        <button type="button" className={buttonStyles("success", size)}>
          <CircleCheck /> Done
        </button>
      }
    >
      <DoneForm order={order} stage={stage} today={today} />
    </Dialog>
  );
}

function DoneForm({ order, stage, today }: Ctx) {
  const { close } = useDialog();
  const open = order.stages.filter((s) => s.isLeaf && s.status !== "done" && s.key !== stage.key);
  const suggested = nextStageKey(order.stages, stage.key);
  const [forwardTo, setForwardTo] = useState<string>(suggested ?? open[0]?.key ?? "");
  const target = open.find((s) => s.key === forwardTo);
  const startDefault = minIso(maxIso(stage.plannedStart, order.orderDate), today);
  const isCosting = stage.role === "costing";

  return (
    <ActionForm action={markStageDone.bind(null, order.id, stage.key)} onSuccess={close} className="space-y-4">
      <div className="rounded-xl bg-ink-50 px-3.5 py-2.5 text-[12.5px] text-ink-600">
        Planned {formatDate(stage.plannedStart)} → <b className="text-ink-800">{formatDate(stage.plannedEnd)}</b>
        {stage.dueInDays > 0 ? ` · due in ${stage.dueInDays} day${stage.dueInDays === 1 ? "" : "s"}` : stage.dueInDays === 0 ? " · due today" : ""}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {stage.actualStart ? (
          <Field label="Started on" name="startedOnShown">
            <p className="flex h-10 items-center rounded-xl border border-ink-100 bg-ink-50 px-3.5 text-sm text-ink-700">{formatDate(stage.actualStart)}</p>
          </Field>
        ) : (
          <TextField name="startedOn" type="date" label="Started on" defaultValue={startDefault} min={order.orderDate} max={today} required />
        )}
        <TextField name="completedOn" type="date" label="Completed on" defaultValue={today} min={stage.actualStart ?? order.orderDate} max={today} required />
      </div>
      <TextareaField name="remark" label="Remark (optional)" rows={2} placeholder="Anything the team or MD should know about this stage…" />

      {isCosting && (
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-ink-700">Costing sheet & documents</p>
          <FilePicker name="costingFiles" kind="costing" compact hint="Costing sheet (Excel / PDF) and supporting documents" />
          {stage.files.length > 0 && <p className="mt-1.5 text-xs text-ink-400">{stage.files.length} file(s) already attached.</p>}
        </div>
      )}

      {open.length > 0 && (
        <div className="rounded-2xl border border-brand/20 bg-brand/[0.03] p-3.5">
          <label htmlFor="forwardTo" className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink-700">
            <Forward className="size-4 text-brand" /> Forward to next stage
          </label>
          <input type="hidden" name="forwardTo" value={forwardTo} />
          <SelectMenu
            id="forwardTo"
            label="Forward to next stage"
            placeholder="Choose the next stage"
            value={forwardTo}
            onChange={setForwardTo}
            options={open.map((s) => ({
              value: s.key,
              label: `${s.number}. ${s.name}`,
              hint: [s.key === suggested ? "Next in the plan" : "", s.status === "in_progress" ? "Already started" : ""].filter(Boolean).join(" · ") || undefined,
            }))}
          />
          <p className="mt-1.5 text-xs text-ink-500">The sample order moves to this stage, which starts on the completion date.</p>
        </div>
      )}

      <FormMessage />
      <div className="flex flex-wrap justify-end gap-2 border-t border-ink-100 pt-4">
        <SubmitButton name="mode" value="done" variant="secondary" pendingLabel="Saving…">
          <CircleCheck /> Mark done
        </SubmitButton>
        {target && (
          <SubmitButton name="mode" value="forward" variant="success" pendingLabel="Forwarding…">
            <Forward /> Done & forward to {target.name.length > 26 ? `${target.name.slice(0, 24)}…` : target.name}
          </SubmitButton>
        )}
      </div>
    </ActionForm>
  );
}

/* ==================================================================== Delay */

export function DelayButton({ order, stage, today, size = "xs" }: Ctx) {
  if (!stage.canDelay) {
    return (
      <span title="Delay can be recorded once the stage is overdue" className="inline-flex">
        <button type="button" disabled className={buttonStyles("secondary", size)}>
          <AlarmClock /> Delay
        </button>
      </span>
    );
  }
  return (
    <Dialog
      size="md"
      title={`Record delay · ${stage.name}`}
      description={`${order.code} · ${order.name}`}
      icon={
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-lg [&_svg]:size-5">
          <AlarmClock />
        </span>
      }
      trigger={
        <button type="button" className={buttonStyles("danger", size)}>
          <AlarmClock /> Delay
        </button>
      }
    >
      <DelayForm order={order} stage={stage} today={today} />
    </Dialog>
  );
}

function DelayForm({ order, stage, today }: Ctx) {
  const { close } = useDialog();
  const overdueBy = Math.max(0, diffDays(stage.plannedEnd, today));
  const [days, setDays] = useState<string>(String(Math.max(1, overdueBy + 1)));
  const n = Number(days);
  const valid = Number.isInteger(n) && n >= 1 && n <= 90;
  const moved = dependentsOf(order.stages, stage.key);
  return (
    <ActionForm action={recordDelay.bind(null, order.id, stage.key)} onSuccess={close} className="space-y-4">
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] text-rose-800">
        Deadline was <b>{formatDate(stage.plannedEnd)}</b>, now {overdueBy} day{overdueBy === 1 ? "" : "s"} overdue. Record why, and how many more days it needs; then it can be
        marked done.
      </div>
      <TextareaField name="reason" label="Reason for the delay" required rows={3} placeholder="e.g. Yarn delivery delayed by supplier, dyeing shade rejected…" autoFocus />
      <ReasonDays days={days} setDays={setDays} min={Math.max(1, overdueBy)} />
      <div className="rounded-xl bg-ink-50 px-3.5 py-3 text-[12.5px] text-ink-700">
        {valid ? (
          <>
            New deadline: <b className="text-ink-900">{formatDate(addDaysISO(stage.plannedEnd, n))}</b>
            {n < overdueBy && <span className="ml-1 font-semibold text-rose-600">(still in the past: add at least {overdueBy} days)</span>}
          </>
        ) : (
          "Enter 1 to 90 days."
        )}
        {moved.length > 0 && (
          <p className="mt-1 text-ink-500">
            {moved.length} later stage{moved.length === 1 ? "" : "s"} that follow it move by up to the same days:{" "}
            {moved
              .slice(0, 5)
              .map((s) => s.name)
              .join(", ")}
            {moved.length > 5 ? ` and ${moved.length - 5} more` : ""}.
          </p>
        )}
      </div>
      <FormMessage />
      <div className="flex justify-end gap-2 border-t border-ink-100 pt-4">
        <SubmitButton variant="danger" pendingLabel="Saving…">
          <AlarmClock /> Record delay
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function ReasonDays({ days, setDays, min }: { days: string; setDays: (v: string) => void; min: number }) {
  const { state } = useFormCtx();
  const error = state.errors?.days?.[0];
  return (
    <Field label="Additional days needed" name="days" required error={error} hint={`At least ${min} to bring the deadline to today or later`}>
      <input
        id="days"
        name="days"
        type="number"
        inputMode="numeric"
        min={min}
        max={90}
        step={1}
        value={days}
        onChange={(e) => setDays(e.target.value)}
        aria-invalid={!!error}
        className={controlClass(!!error, "h-10 w-40")}
      />
    </Field>
  );
}

/* ================================================================== Remarks */

export function RemarksButton({ order, stage, size = "xs", readOnly = false }: Omit<Ctx, "today"> & { readOnly?: boolean }) {
  const count = stage.remarks.length;
  if (readOnly && !count) return null;
  return (
    <Dialog
      size="md"
      title={`Remarks · ${stage.name}`}
      description={`${order.code} · ${order.name}`}
      icon={
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-lg [&_svg]:size-5">
          <MessageSquareText />
        </span>
      }
      trigger={
        <button type="button" className={buttonStyles("secondary", size)}>
          <MessageSquareText /> Remarks
          {count > 0 && <span className="rounded-md bg-violet-100 px-1.5 font-mono text-[10px] font-bold text-violet-700">{count}</span>}
        </button>
      }
    >
      <RemarksBody order={order} stage={stage} readOnly={readOnly} />
    </Dialog>
  );
}

function RemarksBody({ order, stage, readOnly }: { order: OrderView; stage: StageView; readOnly: boolean }) {
  const [round, setRound] = useState(0);
  const list = [...stage.remarks].reverse();
  return (
    <div className="space-y-4">
      {!readOnly && (
        <ActionForm key={round} action={addRemark.bind(null, order.id, stage.key)} onSuccess={() => setRound((r) => r + 1)} className="space-y-3">
          <TextareaField name="text" label="Add a remark" rows={3} required placeholder="Status update, issue, complaint or reason for this stage…" autoFocus />
          <FormMessage />
          <div className="flex justify-end">
            <SubmitButton size="sm" pendingLabel="Adding…">
              <MessageSquareText /> Add remark
            </SubmitButton>
          </div>
        </ActionForm>
      )}
      {list.length ? (
        <ol className="scroll-thin max-h-[45dvh] space-y-2 overflow-y-auto pr-1">
          {list.map((r) => (
            <li key={r.id} className="rounded-xl border border-ink-100 bg-white px-3.5 py-2.5">
              <p className="text-sm whitespace-pre-wrap text-ink-800">{r.text}</p>
              <p className="mt-1 text-[11px] text-ink-400">
                <span className="font-semibold text-ink-500">{r.byName}</span> · {formatDateTime(r.at)}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-xl bg-ink-50 px-3.5 py-3 text-sm text-ink-500">No remarks on this stage yet.</p>
      )}
    </div>
  );
}

/* =================================================================== Reopen */

export function ReopenStageButton({ order, stage }: { order: OrderView; stage: StageView }) {
  return (
    <ActionButton
      action={() => reopenStage(order.id, stage.key)}
      confirm={`Reopen "${stage.name}"? It goes back to in progress and its completion date is cleared.`}
      variant="ghost"
      size="xs"
      title="Reopen (correct a mistake)"
    >
      <RotateCcw /> Reopen
    </ActionButton>
  );
}

/* ============================================================ Costing files */

export function CostingFilesButton({ order, stage, size = "xs", readOnly = false }: Omit<Ctx, "today"> & { readOnly?: boolean }) {
  const count = stage.files.length;
  if (readOnly && !count) return null;
  return (
    <Dialog
      size="md"
      title="Costing sheet & documents"
      description={`${order.code} · ${order.name}`}
      icon={
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg [&_svg]:size-5">
          <Paperclip />
        </span>
      }
      trigger={
        <button type="button" className={buttonStyles("secondary", size)}>
          <Paperclip /> Files
          {count > 0 && <span className="rounded-md bg-amber-100 px-1.5 font-mono text-[10px] font-bold text-amber-800">{count}</span>}
        </button>
      }
    >
      {readOnly ? <FileList files={stage.files} /> : <CostingFilesBody order={order} stage={stage} />}
    </Dialog>
  );
}

function CostingFilesBody({ order, stage }: { order: OrderView; stage: StageView }) {
  const [picked, setPicked] = useState<FileView[]>([]);
  const [round, setRound] = useState(0);
  const [pending, start] = useTransition();
  const attach = () =>
    start(async () => {
      const res = await attachStageFiles(
        order.id,
        stage.key,
        picked.map((f) => f.id),
      );
      if (res.ok) {
        toast.success(res.message ?? "Attached");
        setPicked([]);
        setRound((r) => r + 1);
      } else if (res.message) toast.error(res.message);
    });

  return (
    <div className="space-y-4">
      {stage.files.length > 0 ? (
        <ul className="space-y-1.5">
          {stage.files.map((f) => (
            <li key={f.id} className="flex items-center gap-2">
              <FileList files={[f]} className="min-w-0 flex-1" />
              <ActionButton
                action={() => removeStageFile(order.id, stage.key, f.id)}
                confirm={`Remove ${f.name}? The file is deleted.`}
                variant="ghost"
                size="xs"
                title={`Remove ${f.name}`}
              >
                <Trash2 className="text-rose-500" />
              </ActionButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-ink-50 px-3.5 py-3 text-sm text-ink-500">No costing documents yet.</p>
      )}
      <div>
        <FilePicker key={round} name="costingFiles" kind="costing" compact onChange={setPicked} hint="Costing sheet (Excel / PDF) and supporting documents" />
      </div>
      <div className="flex justify-end">
        <button type="button" disabled={!picked.length || pending} onClick={attach} className={buttonStyles("primary", "sm")}>
          {pending ? (
            <Busy eta={3} label="Attaching…" />
          ) : (
            <>
              <Paperclip /> Attach {picked.length ? `${picked.length} file${picked.length === 1 ? "" : "s"}` : "files"}
            </>
          )}
        </button>
      </div>
      <p className={cn("text-xs text-ink-400")}>Files upload as soon as you pick them; press Attach to add them to this stage.</p>
    </div>
  );
}
