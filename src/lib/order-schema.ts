// Sample order form parsing (pure: Server Actions import the parser, forms
// import the limits). Stage lists arrive as JSON from the stage editor; only
// key / name / parent / after / days are taken from the browser, everything
// else comes from the stage library.
import { z } from "zod";
import { FABRIC_TYPES, FABRIC_TYPE_KEYS, SAMPLE_CATEGORIES, SAMPLE_CATEGORY_KEYS, STAGE_DEF, type FabricType } from "@/lib/domain";
import { normalizeStages, type StageConfig } from "@/lib/stages";
import { blankToUndefined, fieldErrors, isObjectId, isoDate, objectId, optionalIsoDate, optionalText, requiredNumber, requiredText } from "@/lib/validations";

export const MAX_STAGES = 60;
export const CUSTOM_KEY_RE = /^custom_[a-z0-9]+$/;

export const orderFieldsSchema = z
  .object({
    name: requiredText("Order name", 160, 2),
    buyer: objectId("Buyer"),
    ioNumber: optionalText(60),
    color: optionalText(80),
    style: optionalText(120),
    description: optionalText(4000),
    season: optionalText(40),
    category: z.enum(SAMPLE_CATEGORY_KEYS, { error: "Choose Proto or SMS" }),
    quantity: requiredNumber("Quantity", { min: 1, max: 1000, int: true }),
    fabricType: z.enum(FABRIC_TYPE_KEYS, { error: "Choose the fabric category" }),
    orderDate: isoDate("Order date"),
    deliveryDate: optionalIsoDate("Delivery date"),
    merchandiser: z.preprocess(blankToUndefined, z.string().refine(isObjectId, "Choose a merchandiser").optional()),
  })
  .superRefine((d, ctx) => {
    const range = SAMPLE_CATEGORIES[d.category];
    if (d.quantity < range.min || d.quantity > range.max)
      ctx.addIssue({ code: "custom", path: ["quantity"], message: `${range.label} samples are ${range.min}–${range.max} pieces` });
    if (d.deliveryDate && d.deliveryDate < d.orderDate)
      ctx.addIssue({ code: "custom", path: ["deliveryDate"], message: "Delivery date cannot be before the order date" });
  });

export type OrderFields = z.infer<typeof orderFieldsSchema>;

const clientStageSchema = z.object({
  key: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1, "Every stage needs a name").max(80, "Stage names must be 80 characters or fewer"),
  parent: z.string().max(60).nullable().optional(),
  after: z.array(z.string().max(60)).max(MAX_STAGES).default([]),
  days: z.coerce.number({ error: "Days must be a number" }).int("Days must be whole days").min(0, "Days cannot be negative").max(365, "Days must be 365 or fewer"),
});

/** Turns the editor's JSON into a clean, connected stage list (or a message for the form). */
export function parseStages(json: unknown, fabricType: FabricType): { stages: StageConfig[] } | { error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(typeof json === "string" ? json : "[]");
  } catch {
    return { error: "The stage list could not be read. Reload the page and try again." };
  }
  const parsed = z.array(clientStageSchema).safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the stage list" };
  const list = parsed.data;
  if (list.length === 0) return { error: "Keep at least one stage" };
  if (list.length > MAX_STAGES) return { error: `A sample order can have at most ${MAX_STAGES} stages` };

  const fabric = FABRIC_TYPES[fabricType];
  const stages: StageConfig[] = [];
  for (const s of list) {
    const def = STAGE_DEF[s.key];
    if (!def && !CUSTOM_KEY_RE.test(s.key)) return { error: `Unknown stage "${s.name}"` };
    stages.push({
      key: s.key,
      name: s.name,
      // Library sub-stages keep their library group; custom stages are top-level.
      parent: def?.parent && s.parent === def.parent ? def.parent : null,
      role: def?.role ?? null,
      after: s.after,
      days: s.days,
      minDays: def ? (def.fabric ? fabric.min : def.min) : s.days,
    });
  }
  return { stages: normalizeStages(stages) };
}

/** JSON array of stored file ids from a FilePicker. */
export function parseFileIds(json: unknown): string[] {
  try {
    const v = JSON.parse(typeof json === "string" ? json : "[]");
    return Array.isArray(v) ? [...new Set(v.filter(isObjectId))].slice(0, 30) : [];
  } catch {
    return [];
  }
}

export type ParsedOrder =
  | { ok: true; fields: OrderFields; stages: StageConfig[]; techPack: string[] }
  | { ok: false; errors: Record<string, string[] | undefined>; message?: string };

export function parseOrderForm(formData: FormData): ParsedOrder {
  const parsed = orderFieldsSchema.safeParse({
    name: formData.get("name"),
    buyer: formData.get("buyer"),
    ioNumber: formData.get("ioNumber"),
    color: formData.get("color"),
    style: formData.get("style"),
    description: formData.get("description"),
    season: formData.get("season"),
    category: formData.get("category"),
    quantity: formData.get("quantity"),
    fabricType: formData.get("fabricType"),
    orderDate: formData.get("orderDate"),
    deliveryDate: formData.get("deliveryDate"),
    merchandiser: formData.get("merchandiser") ?? undefined,
  });
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error), message: "Check the highlighted fields" };
  const stages = parseStages(formData.get("stages"), parsed.data.fabricType);
  if ("error" in stages) return { ok: false, errors: { stages: [stages.error] }, message: stages.error };
  return { ok: true, fields: parsed.data, stages: stages.stages, techPack: parseFileIds(formData.get("techPack")) };
}
