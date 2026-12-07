"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Layers, Paperclip, Route, Save, Shirt, UserCog } from "lucide-react";
import { FilePicker } from "@/components/files/file-picker";
import { ActionForm, Field, FormMessage, SelectField, SubmitButton, TextField, TextareaField, controlClass, useFormCtx, type FormAction } from "@/components/ui/form";
import { ButtonLink } from "@/components/ui/primitives";
import { CONFIRMATION_STAGE, FABRIC_TYPES, SAMPLE_CATEGORIES, type FabricType, type SampleCategory } from "@/lib/domain";
import { cn, diffDays, formatDate } from "@/lib/format";
import { applyFabricType, isGroup, planDates } from "@/lib/stages";
import type { FileView, PersonRef } from "@/lib/types";
import { StageEditor, type EditorStage } from "./stage-editor";

export type OrderFormDefaults = {
  name: string;
  buyer: string;
  ioNumber: string;
  color: string;
  style: string;
  description: string;
  season: string;
  category: SampleCategory;
  quantity: number;
  fabricType: FabricType;
  orderDate: string;
  deliveryDate: string;
  techPack: FileView[];
  stages: EditorStage[];
  merchandiserId: string | null;
};

function Section({ icon, title, subtitle, children, aside }: { icon: ReactNode; title: string; subtitle?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="glass-card p-5 md:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/8 text-brand [&_svg]:size-4.5">{icon}</span>
          <div>
            <h2 className="text-[15px] font-bold tracking-tight text-ink-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-ink-500">{subtitle}</p>}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Choice<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: string; hint: string }>; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2 sm:grid-cols-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex items-start gap-3 rounded-xl border p-3 text-left transition-all",
              on ? "border-brand/60 bg-brand/[0.05] shadow-[0_0_0_3px_rgb(21_94_239/0.10)]" : "border-ink-200 bg-white/80 hover:border-ink-300",
            )}
          >
            <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-2", on ? "border-brand" : "border-ink-300")}>
              {on && <span className="size-2 rounded-full bg-brand" />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-ink-900">{o.label}</span>
              <span className="block text-xs text-ink-500">{o.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function DateInput({ name, label, value, onChange, required, min, hint }: { name: string; label: string; value: string; onChange: (v: string) => void; required?: boolean; min?: string; hint?: ReactNode }) {
  const { state } = useFormCtx();
  const error = state.errors?.[name]?.[0];
  return (
    <Field label={label} name={name} required={required} error={error} hint={hint}>
      <input id={name} name={name} type="date" value={value} min={min} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} className={controlClass(!!error, "h-10")} />
    </Field>
  );
}

function StagesSection(props: { stages: EditorStage[]; onChange: (s: EditorStage[]) => void; orderDate: string; fabricType: FabricType }) {
  const { state } = useFormCtx();
  return <StageEditor {...props} error={state.errors?.stages?.[0]} />;
}

export function OrderForm({
  action,
  defaults,
  buyers,
  merchandisers,
  mode,
  cancelHref,
}: {
  action: FormAction;
  defaults: OrderFormDefaults;
  buyers: Array<{ id: string; name: string; code: string }>;
  /** Admin only: lets the order be handed to another merchandiser. */
  merchandisers?: PersonRef[];
  mode: "create" | "edit";
  cancelHref: string;
}) {
  const [category, setCategory] = useState<SampleCategory>(defaults.category);
  const [quantity, setQuantity] = useState<string>(String(defaults.quantity));
  const [fabricType, setFabricType] = useState<FabricType>(defaults.fabricType);
  const [orderDate, setOrderDate] = useState(defaults.orderDate);
  const [deliveryDate, setDeliveryDate] = useState(defaults.deliveryDate);
  const [stages, setStages] = useState<EditorStage[]>(defaults.stages);
  const [uploading, setUploading] = useState(false);
  const onBusy = useCallback((b: boolean) => setUploading(b), []);

  const range = SAMPLE_CATEGORIES[category];

  const finish = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(orderDate)) return null;
    const plan = planDates(stages.map((s) => ({ ...s, delayDays: s.delayDays ?? 0 })), orderDate);
    const ends = stages
      .filter((s) => s.key !== CONFIRMATION_STAGE && !(isGroup(s) && stages.some((c) => c.parent === s.key)))
      .map((s) => plan.get(s.key)?.plannedEnd ?? "")
      .filter(Boolean);
    return ends.length ? ends.reduce((a, b) => (b > a ? b : a)) : null;
  }, [stages, orderDate]);
  const lateBy = finish && deliveryDate ? diffDays(deliveryDate, finish) : 0;

  return (
    <ActionForm action={action} className="space-y-5">
      <input type="hidden" name="category" value={category} />
      <input type="hidden" name="fabricType" value={fabricType} />
      <input type="hidden" name="stages" value={JSON.stringify(stages.map(({ key, name, parent, after, days }) => ({ key, name, parent, after, days })))} />

      <Section icon={<Shirt />} title="Sample order details" subtitle="What the buyer asked for.">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <TextField name="name" label="Order name" required defaultValue={defaults.name} placeholder="e.g. Men's crew neck tee - SS27 drop 1" autoFocus={mode === "create"} />
          <SelectField
            name="buyer"
            label="Buyer"
            required
            defaultValue={defaults.buyer}
            placeholder="Choose buyer…"
            options={buyers.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))}
          />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <TextField name="ioNumber" label="IO number" defaultValue={defaults.ioNumber} placeholder="IO-2451" />
          <TextField name="style" label="Style" defaultValue={defaults.style} placeholder="Style no. / name" />
          <TextField name="color" label="Color" defaultValue={defaults.color} placeholder="Navy melange" />
          <TextField name="season" label="Season" defaultValue={defaults.season} placeholder="SS27" />
        </div>
        <TextareaField
          name="description"
          label="Description"
          defaultValue={defaults.description}
          rows={3}
          fieldClassName="mt-4"
          placeholder="Fabric, GSM, trims, wash, print / embroidery details, buyer comments…"
        />
      </Section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Section icon={<Layers />} title="Sample category" subtitle="Proto or SMS sets the number of pieces made in each stage.">
          <Choice
            label="Sample category"
            value={category}
            onChange={(c) => {
              setCategory(c);
              const q = Number(quantity);
              const r = SAMPLE_CATEGORIES[c];
              if (!Number.isFinite(q) || q < r.min || q > r.max) setQuantity(String(r.min));
            }}
            options={(Object.keys(SAMPLE_CATEGORIES) as SampleCategory[]).map((k) => ({
              value: k,
              label: SAMPLE_CATEGORIES[k].label,
              hint: `${SAMPLE_CATEGORIES[k].min}–${SAMPLE_CATEGORIES[k].max} pieces · ${SAMPLE_CATEGORIES[k].hint}`,
            }))}
          />
          <QuantityField value={quantity} onChange={setQuantity} min={range.min} max={range.max} label={range.label} />
        </Section>

        <Section icon={<Route />} title="Fabric category" subtitle="Sets the Fabric Side timeline (Yarn PO, Knitting, Dyeing).">
          <Choice
            label="Fabric category"
            value={fabricType}
            onChange={(f) => {
              setFabricType(f);
              setStages((list) => applyFabricType(list, f));
            }}
            options={(Object.keys(FABRIC_TYPES) as FabricType[]).map((k) => ({
              value: k,
              label: FABRIC_TYPES[k].label,
              hint: `${FABRIC_TYPES[k].min}–${FABRIC_TYPES[k].max} days from the order date`,
            }))}
          />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <DateInput name="orderDate" label="Order date" required value={orderDate} onChange={setOrderDate} hint="Stage timelines count from this day" />
            <DateInput
              name="deliveryDate"
              label="Delivery date"
              value={deliveryDate}
              onChange={setDeliveryDate}
              min={orderDate}
              hint={
                finish && deliveryDate ? (
                  lateBy > 0 ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                      <CircleAlert className="size-3.5" /> Sampling planned {formatDate(finish)}, {lateBy}d after delivery
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CircleCheck className="size-3.5" /> Sampling planned {formatDate(finish)}
                    </span>
                  )
                ) : (
                  "When the buyer needs the samples"
                )
              }
            />
          </div>
        </Section>
      </div>

      <Section icon={<Paperclip />} title="Tech pack" subtitle="PDF, Word, Excel, images or any other file from the buyer.">
        <FilePicker name="techPack" kind="techpack" defaultFiles={defaults.techPack} onBusyChange={onBusy} />
      </Section>

      <Section
        icon={<Route />}
        title="Stages"
        subtitle="All 19 stages are added by default. None are mandatory: remove, rename, reorder or add your own. Planned dates are assigned automatically when you save."
      >
        <StagesSection stages={stages} onChange={setStages} orderDate={orderDate} fabricType={fabricType} />
      </Section>

      {merchandisers && merchandisers.length > 0 && (
        <Section icon={<UserCog />} title="Merchandiser" subtitle="Follow-up emails and MD questions go to this person.">
          <SelectField
            name="merchandiser"
            label="Responsible merchandiser"
            defaultValue={defaults.merchandiserId}
            options={merchandisers.map((m) => ({ value: m.id, label: m.name }))}
            fieldClassName="max-w-sm"
          />
        </Section>
      )}

      <div className="glass-card sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-3 p-3">
        <div className="mr-auto min-w-0">
          <FormMessage />
          {uploading && <p className="text-xs font-medium text-ink-500">Waiting for the tech pack upload to finish…</p>}
        </div>
        <ButtonLink href={cancelHref} variant="ghost">
          Cancel
        </ButtonLink>
        <SubmitButton pendingLabel="Saving…" disabled={uploading}>
          <Save /> {mode === "create" ? "Create sample order" : "Save changes"}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function QuantityField({ value, onChange, min, max, label }: { value: string; onChange: (v: string) => void; min: number; max: number; label: string }) {
  const { state } = useFormCtx();
  const error = state.errors?.quantity?.[0];
  return (
    <Field label="Sample quantity (pieces)" name="quantity" required error={error} hint={`${label}: ${min}–${max} pieces`} className="mt-4 max-w-xs">
      <input
        id="quantity"
        name="quantity"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error}
        className={controlClass(!!error, "h-10 font-mono")}
      />
    </Field>
  );
}
