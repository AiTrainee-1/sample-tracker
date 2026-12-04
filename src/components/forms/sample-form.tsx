"use client";

import { useMemo, useState } from "react";
import { CalendarCheck2, Save, Sparkles, TriangleAlert } from "lucide-react";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextField, TextareaField, controlClass, useFormCtx, type FormAction } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { ButtonLink } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { DEPARTMENTS, FINAL_BY_DEFAULT, PRIORITIES, PRIORITY_META, SAMPLE_TYPES, type DepartmentKey, type SampleTypeKey } from "@/lib/domain";
import { cn, dateToISO, diffDays, formatDateShort, formatRate, formatWeekday } from "@/lib/format";
import { planStages } from "@/lib/planning";
import { standardRate } from "@/lib/production";
import type { SampleView } from "@/lib/types";

export type OrderOption = {
  id: string;
  label: string;
  buyerName: string;
  garmentLabel: string;
  sam: number;
  /** Samples already made per type, to suggest the round. */
  rounds: Partial<Record<SampleTypeKey, number>>;
  merchandiserId: string | null;
};

export type TemplateOption = { key: string; name: string; department: DepartmentKey; days: number; optional: boolean; defaultOn: boolean; system: boolean; description: string };

function StagePlanner({ templates, weeklyOff, feedbackDays, start, requiredBy }: { templates: TemplateOption[]; weeklyOff: number; feedbackDays: number; start: string; requiredBy: string }) {
  const [chosen, setChosen] = useState(() => new Set(templates.filter((t) => !t.optional || t.defaultOn).map((t) => t.key)));
  const [days, setDays] = useState<Record<string, number>>(() => Object.fromEntries(templates.map((t) => [t.key, t.key === "feedback" ? feedbackDays : t.days])));

  const plan = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return [];
    return planStages(
      templates.filter((t) => chosen.has(t.key)).map((t) => ({ key: t.key, name: t.name, department: t.department, days: days[t.key] ?? t.days })),
      start,
      weeklyOff,
    );
  }, [templates, chosen, days, start, weeklyOff]);
  const byKey = new Map(plan.map((p) => [p.key, p]));
  const dispatch = byKey.get("dispatch");
  const dispatchISO = dispatch ? dateToISO(dispatch.plannedEnd) : null;
  const slip = dispatchISO && requiredBy ? diffDays(requiredBy, dispatchISO) : 0;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold tracking-[0.14em] text-brand uppercase">Stage route (TNA)</p>
          <p className="text-xs text-ink-500">Tick the processes this sample needs and adjust the days. Dates skip the weekly off day.</p>
        </div>
        {dispatchISO && (
          <div className={cn("flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ring-1", slip > 0 ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200")}>
            {slip > 0 ? <TriangleAlert className="size-4" /> : <CalendarCheck2 className="size-4" />}
            Courier dispatch {formatWeekday(dispatchISO)}
            {requiredBy && (slip > 0 ? ` · ${slip}d after required date` : " · meets required date")}
          </div>
        )}
      </div>
      <ol className="divide-y divide-ink-100 overflow-hidden rounded-2xl border border-ink-200/70 bg-white/70">
        {templates.map((t) => {
          const on = chosen.has(t.key);
          const dep = DEPARTMENTS[t.department];
          const p = byKey.get(t.key);
          return (
            <li key={t.key} className={cn("flex flex-wrap items-center gap-3 px-3 py-2.5 transition-colors sm:flex-nowrap", on ? "bg-white" : "bg-ink-50/60")}>
              <input
                type="checkbox"
                name="stages"
                value={t.key}
                checked={on}
                disabled={!t.optional}
                onChange={(e) =>
                  setChosen((prev) => {
                    const next = new Set(prev);
                    if (e.target.checked) next.add(t.key);
                    else next.delete(t.key);
                    return next;
                  })
                }
                className="size-4 shrink-0 cursor-pointer rounded accent-[#155eef] disabled:cursor-not-allowed disabled:opacity-60"
                aria-label={`Include ${t.name}`}
              />
              {!t.optional && <input type="hidden" name="stages" value={t.key} />}
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg ring-1 [&_svg]:size-4", on ? TONE[dep.tone].soft : "bg-ink-100 text-ink-400 ring-ink-200")}>
                <Icon name={dep.icon} />
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("truncate text-[13px] font-semibold", on ? "text-ink-800" : "text-ink-400")}>
                  {t.name}
                  {t.optional && <span className="ml-2 rounded bg-ink-100 px-1.5 py-px text-[10px] font-bold text-ink-500 uppercase">optional</span>}
                </p>
                <p className="truncate text-[11px] text-ink-500" title={t.description}>
                  {dep.label}
                </p>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-500">
                <input
                  type="number"
                  name={`days_${t.key}`}
                  min={0}
                  max={60}
                  value={days[t.key] ?? t.days}
                  disabled={!on}
                  onChange={(e) => setDays((d) => ({ ...d, [t.key]: Math.max(0, Math.min(60, Number(e.target.value) || 0)) }))}
                  className={controlClass(false, "h-8 w-16 px-2 text-center font-mono")}
                  aria-label={`${t.name} days`}
                />
                days
              </label>
              <span className="w-[120px] text-right font-mono text-[11px] text-ink-600 tabular-nums">
                {on && p ? (
                  <>
                    {formatDateShort(p.plannedStart)}
                    {dateToISO(p.plannedEnd) !== dateToISO(p.plannedStart) && <> → {formatDateShort(p.plannedEnd)}</>}
                  </>
                ) : (
                  <span className="text-ink-300">—</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Fields({
  mode,
  sample,
  orders,
  orderId,
  templates,
  merchandisers,
  today,
  weeklyOff,
  feedbackDays,
  costPerMinute,
}: {
  mode: "create" | "edit";
  sample?: SampleView;
  orders: OrderOption[];
  orderId?: string;
  templates: TemplateOption[];
  merchandisers: Array<{ id: string; name: string }>;
  today: string;
  weeklyOff: number;
  feedbackDays: number;
  costPerMinute: number;
}) {
  const { state } = useFormCtx();
  const v = state.values ?? {};
  const [order, setOrder] = useState(v.order ?? orderId ?? orders[0]?.id ?? "");
  const current = orders.find((o) => o.id === order);
  const [type, setType] = useState<SampleTypeKey>((v.type as SampleTypeKey) ?? sample?.type ?? (current && Object.keys(current.rounds).length ? "fit" : "proto"));
  const [start, setStart] = useState(v.plannedStart ?? today);
  const [requiredBy, setRequiredBy] = useState(v.requiredBy ?? sample?.requiredBy ?? "");
  const [sam, setSam] = useState<string>(v.sam ?? String(sample?.sam ?? current?.sam ?? ""));
  const suggestedRound = (current?.rounds[type] ?? 0) + 1;
  const rate = standardRate(Number(sam) || 0, costPerMinute);

  return (
    <div className="space-y-8">
      {mode === "create" && (
        <fieldset className="space-y-4">
          <legend className="mb-3 text-[11px] font-bold tracking-[0.14em] text-brand uppercase">Style</legend>
          <div>
            <label htmlFor="order" className="mb-1.5 block text-[13px] font-semibold text-ink-700">
              Order / style <span className="text-rose-500">*</span>
            </label>
            <select
              id="order"
              name="order"
              value={order}
              onChange={(e) => {
                setOrder(e.target.value);
                const o = orders.find((x) => x.id === e.target.value);
                if (o) setSam(String(o.sam));
              }}
              className={controlClass(!!state.errors?.order, "h-10 cursor-pointer")}
            >
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
            {state.errors?.order && <p className="mt-1.5 text-xs font-medium text-rose-600">{state.errors.order[0]}</p>}
            {current && (
              <p className="mt-1.5 text-xs text-ink-500">
                {current.buyerName} · {current.garmentLabel} · {Object.entries(current.rounds).length ? `${Object.values(current.rounds).reduce((a, b) => a + (b ?? 0), 0)} samples so far` : "first sample of this style"}
              </p>
            )}
          </div>
        </fieldset>
      )}

      <fieldset className="space-y-4">
        <legend className="mb-3 text-[11px] font-bold tracking-[0.14em] text-brand uppercase">Sample</legend>
        <div className="grid gap-4 sm:grid-cols-[1fr_110px]">
          <div>
            <label htmlFor="type" className="mb-1.5 block text-[13px] font-semibold text-ink-700">
              Sample type <span className="text-rose-500">*</span>
            </label>
            <select id="type" name="type" value={type} onChange={(e) => setType(e.target.value as SampleTypeKey)} className={controlClass(false, "h-10 cursor-pointer")}>
              {SAMPLE_TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-ink-400">{SAMPLE_TYPES.find((t) => t.key === type)?.hint}</p>
          </div>
          <TextField key={`round-${order}-${type}`} name="round" label="Round" type="number" min={1} max={20} required defaultValue={sample?.round ?? suggestedRound} />
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <TextField name="quantity" label="Pieces" type="number" min={1} required defaultValue={sample?.quantity ?? 2} />
          <TextField name="sizes" label="Sizes" defaultValue={sample?.sizes} placeholder="M, L" />
          <TextField name="color" label="Colour" defaultValue={sample?.color} placeholder="Navy" />
          <SelectField name="priority" label="Priority" defaultValue={sample?.priority ?? "normal"} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} />
        </div>
        <CheckboxField
          key={`final-${type}`}
          name="isFinal"
          defaultChecked={sample?.isFinal ?? FINAL_BY_DEFAULT.includes(type)}
          label="Final submission sample"
          hint="When this sample is dispatched, the bulk-conversion clock starts for the style."
        />
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 text-[11px] font-bold tracking-[0.14em] text-brand uppercase">Dates & owner</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          {mode === "create" && (
            <div>
              <label htmlFor="plannedStart" className="mb-1.5 block text-[13px] font-semibold text-ink-700">
                Start on <span className="text-rose-500">*</span>
              </label>
              <input id="plannedStart" name="plannedStart" type="date" value={start} onChange={(e) => setStart(e.target.value)} className={controlClass(!!state.errors?.plannedStart, "h-10")} />
            </div>
          )}
          <div>
            <label htmlFor="requiredBy" className="mb-1.5 block text-[13px] font-semibold text-ink-700">
              Buyer needs it by
            </label>
            <input id="requiredBy" name="requiredBy" type="date" value={requiredBy} onChange={(e) => setRequiredBy(e.target.value)} className={controlClass(false, "h-10")} />
          </div>
          <SelectField
            name="merchandiser"
            label="Merchandiser"
            defaultValue={sample?.merchandiserId ?? current?.merchandiserId ?? undefined}
            placeholder="Same as style"
            options={merchandisers.map((m) => ({ value: m.id, label: m.name }))}
          />
        </div>
      </fieldset>

      {mode === "create" && <StagePlanner templates={templates} weeklyOff={weeklyOff} feedbackDays={feedbackDays} start={start} requiredBy={requiredBy} />}

      <fieldset className="space-y-4">
        <legend className="mb-3 text-[11px] font-bold tracking-[0.14em] text-brand uppercase">Sample-room costing</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="sam" className="mb-1.5 block text-[13px] font-semibold text-ink-700">
              SAM (standard minutes / pc)
            </label>
            <input id="sam" name="sam" type="number" step="0.1" min={0} value={sam} onChange={(e) => setSam(e.target.value)} className={controlClass(!!state.errors?.sam, "h-10 font-mono")} />
            <p className="mt-1.5 text-xs text-ink-400">Prefilled from the garment type</p>
          </div>
          <TextField
            name="stitchRate"
            label="Stitching rate ₹ / pc"
            type="number"
            step="0.01"
            min={0}
            defaultValue={sample?.stitchRate}
            placeholder={rate.toFixed(2)}
            hint={
              <span className="inline-flex items-center gap-1">
                <Sparkles className="size-3" /> Standard: {formatRate(rate)} (SAM × {formatRate(costPerMinute)}/min)
              </span>
            }
          />
          <TextField name="chargesRecovered" label="Sample charges billed ₹" type="number" step="1" min={0} defaultValue={sample?.chargesRecovered || undefined} placeholder="0" />
        </div>
        <TextareaField name="notes" label="Notes" defaultValue={sample?.notes} rows={3} placeholder="Buyer comments to fix, trims, print artwork version, measurement corrections…" />
      </fieldset>
    </div>
  );
}

export function SampleForm(props: {
  action: FormAction;
  mode: "create" | "edit";
  sample?: SampleView;
  orders: OrderOption[];
  orderId?: string;
  templates: TemplateOption[];
  merchandisers: Array<{ id: string; name: string }>;
  today: string;
  weeklyOff: number;
  feedbackDays: number;
  costPerMinute: number;
  cancelHref: string;
}) {
  return (
    <ActionForm action={props.action} className="space-y-8">
      <Fields {...props} />
      <div className="flex flex-wrap justify-end gap-2 border-t border-ink-100 pt-5">
        <ButtonLink href={props.cancelHref} variant="ghost">
          Cancel
        </ButtonLink>
        <SubmitButton pendingLabel="Saving…">
          <Save /> {props.mode === "create" ? "Plan sample" : "Save sample"}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
