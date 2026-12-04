// Zod helpers and shared schemas. Pure (no server-only): forms import the
// FormState type, Server Actions import the schemas.
import { z } from "zod";
import {
  CURRENCIES,
  GARMENT_TYPE_KEYS,
  PRIORITIES,
  SAMPLE_TYPE_KEYS,
} from "@/lib/domain";
import { ROLES } from "@/lib/roles";

export const isObjectId = (value: unknown): value is string => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

/** Empty strings from HTML forms become `undefined`. */
export const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max, `Must be ${max} characters or fewer`).optional());

export const requiredText = (label: string, max: number, min = 1) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(min, min > 1 ? `${label} must be at least ${min} characters` : `${label} is required`)
    .max(max, `${label} must be ${max} characters or fewer`);

/** "YYYY-MM-DD" from <input type="date">. */
export const isoDate = (label = "Date") => z.string({ error: `${label} is required` }).regex(/^\d{4}-\d{2}-\d{2}$/, `Enter a valid ${label.toLowerCase()}`);
export const optionalIsoDate = (label = "Date") => z.preprocess(blankToUndefined, isoDate(label).optional());

export const optionalNumber = (label: string, opts: { min?: number; max?: number; int?: boolean } = {}) =>
  z.preprocess(
    blankToUndefined,
    (() => {
      let n = z.coerce.number({ error: `${label} must be a number` });
      if (opts.int) n = n.int(`${label} must be a whole number`);
      if (opts.min !== undefined) n = n.min(opts.min, `${label} must be at least ${opts.min}`);
      if (opts.max !== undefined) n = n.max(opts.max, `${label} must be at most ${opts.max}`);
      return n.optional();
    })(),
  );

export const requiredNumber = (label: string, opts: { min?: number; max?: number; int?: boolean } = {}) => {
  let n = z.coerce.number({ error: `${label} must be a number` });
  if (opts.int) n = n.int(`${label} must be a whole number`);
  if (opts.min !== undefined) n = n.min(opts.min, `${label} must be at least ${opts.min}`);
  if (opts.max !== undefined) n = n.max(opts.max, `${label} must be at most ${opts.max}`);
  return z.preprocess((v) => (v === "" ? undefined : v), n);
};

export const objectId = (label: string) => z.string({ error: `${label} is required` }).refine(isObjectId, `Choose a ${label.toLowerCase()}`);
export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

/* ---------------------------------------------------------------- auth & users */

export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

export const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

export const userCreateSchema = z.object({
  name: requiredText("Name", 80, 2),
  username: z.string().trim().toLowerCase().regex(USERNAME_RE, "3-32 characters: a-z, 0-9, dot, dash or underscore"),
  role: z.enum(ROLES, { error: "Choose a role" }),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  phone: optionalText(20),
  email: z.preprocess(blankToUndefined, z.email({ error: "Enter a valid email" }).optional()),
});

export const userUpdateSchema = userCreateSchema.omit({ password: true, username: true }).extend({
  password: z.preprocess(blankToUndefined, z.string().min(8, "Password must be at least 8 characters").max(128).optional()),
});

export const passwordChangeSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], error: "Passwords do not match" });

/* ---------------------------------------------------------------- buyers & orders */

export const buyerSchema = z.object({
  name: requiredText("Buyer name", 120, 2),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/, "2-8 letters or digits"),
  country: optionalText(60),
  contactPerson: optionalText(80),
  email: z.preprocess(blankToUndefined, z.email({ error: "Enter a valid email" }).optional()),
  phone: optionalText(30),
  currency: z.enum(CURRENCIES),
  notes: optionalText(2000),
});

export const orderSchema = z.object({
  buyer: objectId("Buyer"),
  styleNo: requiredText("Style number", 60),
  styleName: requiredText("Style name", 160, 2),
  garmentType: z.enum(GARMENT_TYPE_KEYS, { error: "Choose a garment type" }),
  fabric: optionalText(200),
  gsm: optionalNumber("GSM", { min: 60, max: 600, int: true }),
  colors: optionalText(300),
  sizeRange: optionalText(60),
  season: optionalText(20),
  expectedQty: optionalNumber("Expected quantity", { min: 0, int: true }),
  targetPrice: optionalNumber("Target price", { min: 0 }),
  currency: z.enum(CURRENCIES),
  priority: z.enum(PRIORITIES),
  enquiryDate: isoDate("Enquiry date"),
  merchandiser: z.preprocess(blankToUndefined, z.string().refine(isObjectId, "Choose a merchandiser").optional()),
  notes: optionalText(4000),
});

/* ---------------------------------------------------------------- samples */

export const sampleSchema = z.object({
  order: objectId("Order"),
  type: z.enum(SAMPLE_TYPE_KEYS, { error: "Choose a sample type" }),
  round: requiredNumber("Round", { min: 1, max: 20, int: true }),
  isFinal: checkbox,
  quantity: requiredNumber("Quantity", { min: 1, max: 5000, int: true }),
  sizes: optionalText(80),
  color: optionalText(80),
  priority: z.enum(PRIORITIES),
  requiredBy: optionalIsoDate("Required-by date"),
  plannedStart: isoDate("Start date"),
  sam: optionalNumber("SAM", { min: 0, max: 600 }),
  stitchRate: optionalNumber("Stitch rate", { min: 0, max: 100000 }),
  chargesRecovered: optionalNumber("Charges recovered", { min: 0 }),
  merchandiser: z.preprocess(blankToUndefined, z.string().refine(isObjectId, "Choose a merchandiser").optional()),
  notes: optionalText(4000),
});

/* ---------------------------------------------------------------- shared form state */

export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
  /** Set when an action created something the client may navigate to. */
  redirectTo?: string;
};

export function fieldErrors(error: z.ZodError): Record<string, string[] | undefined> {
  return z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
}

/** Text values of a FormData (files skipped) so forms can be refilled after an error. */
export function formValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v !== "string" || k.startsWith("$ACTION")) continue;
    out[k] = k in out ? `${out[k]},${v}` : v;
  }
  return out;
}

/** Next.js searchParams values can be string | string[]; take the first. */
export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
