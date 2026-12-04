"use client";

import { Save } from "lucide-react";
import { ActionForm, SelectField, SubmitButton, TextField, TextareaField, type FormAction } from "@/components/ui/form";
import { ButtonLink } from "@/components/ui/primitives";
import { CURRENCIES, GARMENT_TYPES, PRIORITIES, PRIORITY_META } from "@/lib/domain";
import type { OrderView } from "@/lib/types";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-3 text-[11px] font-bold tracking-[0.14em] text-brand uppercase">{title}</legend>
      {children}
    </fieldset>
  );
}

export function OrderForm({
  action,
  order,
  buyers,
  merchandisers,
  defaultBuyer,
  today,
  cancelHref,
}: {
  action: FormAction;
  order?: OrderView;
  buyers: Array<{ id: string; name: string; code: string }>;
  merchandisers: Array<{ id: string; name: string }>;
  defaultBuyer?: string;
  today: string;
  cancelHref: string;
}) {
  return (
    <ActionForm action={action} className="space-y-8">
      <Section title="Buyer & style">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            name="buyer"
            label="Buyer"
            required
            defaultValue={order?.buyer.id ?? defaultBuyer}
            placeholder="Choose buyer…"
            options={buyers.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))}
          />
          <SelectField name="garmentType" label="Garment" required defaultValue={order?.garmentType ?? "tshirt"} options={GARMENT_TYPES.map((g) => ({ value: g.key, label: g.label }))} />
        </div>
        <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
          <TextField name="styleNo" label="Style no." required defaultValue={order?.styleNo} placeholder="NW-SS27-014" />
          <TextField name="styleName" label="Style name" required defaultValue={order?.styleName} placeholder="Men's crew-neck tee with chest print" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField name="season" label="Season" defaultValue={order?.season} placeholder="SS27" />
          <TextField name="sizeRange" label="Size range" defaultValue={order?.sizeRange} placeholder="S–XXL" />
          <TextField name="enquiryDate" label="Enquiry date" type="date" required defaultValue={order?.enquiryDate ?? today} max={today} />
        </div>
      </Section>

      <Section title="Fabric & colours">
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <TextField name="fabric" label="Fabric" defaultValue={order?.fabric} placeholder="100% combed cotton single jersey" />
          <TextField name="gsm" label="GSM" type="number" inputMode="numeric" defaultValue={order?.gsm} placeholder="180" />
        </div>
        <TextField name="colors" label="Colours" defaultValue={order?.colors.join(", ")} placeholder="Navy, Heather Grey, Off White" hint="Separate with commas" />
      </Section>

      <Section title="Commercials">
        <div className="grid gap-4 sm:grid-cols-4">
          <TextField name="expectedQty" label="Expected bulk qty" type="number" inputMode="numeric" defaultValue={order?.expectedQty} placeholder="6000" fieldClassName="sm:col-span-1" />
          <TextField name="targetPrice" label="Target FOB / pc" type="number" step="0.01" inputMode="decimal" defaultValue={order?.targetPrice} placeholder="3.85" />
          <SelectField name="currency" label="Currency" defaultValue={order?.currency ?? "USD"} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
          <SelectField name="priority" label="Priority" defaultValue={order?.priority ?? "normal"} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} />
        </div>
        <SelectField
          name="merchandiser"
          label="Merchandiser"
          defaultValue={order?.merchandiserId}
          placeholder="Not assigned"
          options={merchandisers.map((m) => ({ value: m.id, label: m.name }))}
        />
        <TextareaField name="notes" label="Notes" defaultValue={order?.notes} rows={3} placeholder="Tech pack reference, wash care, print / embroidery details, buyer comments…" />
      </Section>

      <div className="flex flex-wrap justify-end gap-2 border-t border-ink-100 pt-5">
        <ButtonLink href={cancelHref} variant="ghost">
          Cancel
        </ButtonLink>
        <SubmitButton pendingLabel="Saving…">
          <Save /> {order ? "Save style" : "Create style"}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
