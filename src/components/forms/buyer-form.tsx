"use client";

import { Save } from "lucide-react";
import { ActionForm, SelectField, SubmitButton, TextField, TextareaField, type FormAction } from "@/components/ui/form";
import { ButtonLink } from "@/components/ui/primitives";
import { CURRENCIES } from "@/lib/domain";
import type { BuyerView } from "@/lib/types";

export function BuyerForm({ action, buyer, cancelHref }: { action: FormAction; buyer?: BuyerView; cancelHref: string }) {
  return (
    <ActionForm action={action} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
        <TextField name="name" label="Buyer name" required defaultValue={buyer?.name} placeholder="e.g. Northwind Apparel Ltd" autoFocus />
        <TextField name="code" label="Short code" required defaultValue={buyer?.code} placeholder="NWA" maxLength={8} className="uppercase" hint="2–8 letters, shown on cards" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField name="country" label="Country" defaultValue={buyer?.country} placeholder="United Kingdom" />
        <SelectField name="currency" label="Currency" defaultValue={buyer?.currency ?? "USD"} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        <TextField name="contactPerson" label="Contact person" defaultValue={buyer?.contactPerson} placeholder="Buyer / designer name" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="email" type="email" label="Email" defaultValue={buyer?.email} placeholder="sourcing@buyer.com" />
        <TextField name="phone" label="Phone" defaultValue={buyer?.phone} placeholder="+44 …" />
      </div>
      <TextareaField name="notes" label="Notes" defaultValue={buyer?.notes} placeholder="Testing requirements, label rules, courier account, approval contacts…" rows={4} />
      <div className="flex flex-wrap justify-end gap-2 border-t border-ink-100 pt-5">
        <ButtonLink href={cancelHref} variant="ghost">
          Cancel
        </ButtonLink>
        <SubmitButton pendingLabel="Saving…">
          <Save /> {buyer ? "Save buyer" : "Add buyer"}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
