// Shared domain vocabulary for the UK Textiles sample room.
// Pure data, safe to import from server, client and proxy code.

export const APP_NAME = "Sample Tracker";
export const COMPANY_NAME = "UK Textiles";
export const SESSION_COOKIE = "ukt_sample_session";
export const PAGE_SIZE = 25;

/* -------------------------------------------------------------------------- */
/* Departments: where a sample physically is while a stage is open.            */
/* -------------------------------------------------------------------------- */

export const DEPARTMENT_KEYS = [
  "merchandising",
  "pattern",
  "fabric",
  "cutting",
  "embellishment",
  "stitching",
  "quality",
  "finishing",
  "dispatch",
] as const;
export type DepartmentKey = (typeof DEPARTMENT_KEYS)[number];

/** Tone names map to Tailwind colour families in components/ui/tone.ts. */
export type Tone =
  | "blue"
  | "sky"
  | "indigo"
  | "violet"
  | "pink"
  | "rose"
  | "orange"
  | "amber"
  | "emerald"
  | "teal"
  | "slate";

export const DEPARTMENTS: Record<DepartmentKey, { label: string; location: string; icon: string; tone: Tone }> = {
  merchandising: { label: "Merchandising", location: "Merchandising desk", icon: "ClipboardList", tone: "violet" },
  pattern: { label: "Pattern Room", location: "Pattern room", icon: "Ruler", tone: "indigo" },
  fabric: { label: "Fabric & Yarn", location: "Knitting / dyeing / compacting", icon: "Layers", tone: "sky" },
  cutting: { label: "Cutting", location: "Cutting table", icon: "Scissors", tone: "amber" },
  embellishment: { label: "Print & Embroidery", location: "Printing / embroidery unit", icon: "Palette", tone: "pink" },
  stitching: { label: "Sample Room", location: "Sample room (stitching)", icon: "Shirt", tone: "blue" },
  quality: { label: "Quality Check", location: "QC table", icon: "BadgeCheck", tone: "emerald" },
  finishing: { label: "Ironing & Packing", location: "Finishing section", icon: "Package", tone: "teal" },
  dispatch: { label: "Dispatch", location: "Dispatch / courier", icon: "Truck", tone: "orange" },
};

/* -------------------------------------------------------------------------- */
/* Stage route (TNA) for a knit sample in Tiruppur.                            */
/* The live list is the StageTemplate collection (admin editable); these are   */
/* the defaults it is seeded from.                                             */
/* -------------------------------------------------------------------------- */

export type StageDefault = {
  key: string;
  name: string;
  department: DepartmentKey;
  days: number;
  /** Optional stages can be switched off per sample (e.g. no print on a plain tee). */
  optional: boolean;
  /** Whether an optional stage is ticked by default when a sample is planned. */
  defaultOn: boolean;
  /** System stages have special forms (stitching, dispatch, feedback) and cannot be removed. */
  system?: boolean;
  description: string;
};

export const DEFAULT_STAGES: StageDefault[] = [
  { key: "techpack", name: "Tech Pack & Spec Review", department: "merchandising", days: 1, optional: false, defaultOn: true, description: "Tech pack, measurement chart and trims list checked; sample card raised." },
  { key: "pattern", name: "Pattern Making", department: "pattern", days: 2, optional: false, defaultOn: true, description: "Base pattern drafted and graded for the requested sizes." },
  { key: "yarn", name: "Yarn Sourcing", department: "fabric", days: 2, optional: true, defaultOn: false, description: "Yarn count / blend procured when fabric is not in stock." },
  { key: "knitting", name: "Knitting", department: "fabric", days: 2, optional: true, defaultOn: true, description: "Grey fabric knitted on circular machines to the required GSM." },
  { key: "dyeing", name: "Dyeing & Lab Dip", department: "fabric", days: 4, optional: true, defaultOn: true, description: "Lab dip approved and fabric dyed to the buyer shade." },
  { key: "compacting", name: "Compacting & Fabric QC", department: "fabric", days: 1, optional: true, defaultOn: true, description: "Compacted for shrinkage / GSM control and inspected." },
  { key: "cutting", name: "Cutting", department: "cutting", days: 1, optional: false, defaultOn: true, description: "Panels cut as per pattern and bundled for the sample room." },
  { key: "printing", name: "Printing", department: "embellishment", days: 2, optional: true, defaultOn: false, description: "Screen / digital print strike-off and panel printing." },
  { key: "embroidery", name: "Embroidery", department: "embellishment", days: 2, optional: true, defaultOn: false, description: "Embroidery artwork punched and panels embroidered." },
  { key: "stitching", name: "Stitching", department: "stitching", days: 2, optional: false, defaultOn: true, system: true, description: "Garment stitched by sample-room tailors; output logged per tailor." },
  { key: "checking", name: "Checking & Measurement", department: "quality", days: 1, optional: false, defaultOn: true, description: "Measurements, workmanship and spec compliance verified." },
  { key: "finishing", name: "Ironing & Packing", department: "finishing", days: 1, optional: false, defaultOn: true, description: "Pressed, tagged, folded and packed for courier." },
  { key: "dispatch", name: "Courier Dispatch", department: "dispatch", days: 1, optional: false, defaultOn: true, system: true, description: "Sent to the buyer by courier with AWB number." },
  { key: "feedback", name: "Buyer Feedback", department: "merchandising", days: 7, optional: false, defaultOn: true, system: true, description: "Buyer comments received: approved, revision or rejected." },
];

export const SYSTEM_STAGE = { stitching: "stitching", dispatch: "dispatch", feedback: "feedback" } as const;

/* -------------------------------------------------------------------------- */
/* Samples                                                                      */
/* -------------------------------------------------------------------------- */

export const SAMPLE_TYPES = [
  { key: "proto", label: "Proto", hint: "First development sample from the sketch / tech pack" },
  { key: "fit", label: "Fit", hint: "Fit on model or form, measurement corrections" },
  { key: "size_set", label: "Size Set", hint: "Jump sizes to check grading" },
  { key: "salesman", label: "Salesman (SMS)", hint: "Selling samples for buyer's sales team" },
  { key: "photo", label: "Photo Shoot", hint: "Catalogue / e-commerce shoot samples" },
  { key: "pp", label: "Pre-Production (PP)", hint: "Actual fabric & trims, sealed as bulk reference" },
  { key: "top", label: "Top of Production (TOP)", hint: "Pulled from the first bulk output" },
  { key: "counter", label: "Counter Sample", hint: "Copy of buyer's reference garment" },
] as const;
export type SampleTypeKey = (typeof SAMPLE_TYPES)[number]["key"];
export const SAMPLE_TYPE_KEYS = SAMPLE_TYPES.map((t) => t.key) as [SampleTypeKey, ...SampleTypeKey[]];
export const SAMPLE_TYPE_LABEL = Object.fromEntries(SAMPLE_TYPES.map((t) => [t.key, t.label])) as Record<SampleTypeKey, string>;
/** Sample types that normally count as the "final" submission that starts the bulk-conversion clock. */
export const FINAL_BY_DEFAULT: SampleTypeKey[] = ["pp", "salesman", "photo"];

export const SAMPLE_STATUSES = [
  "planned",
  "in_progress",
  "on_hold",
  "submitted",
  "approved",
  "revision",
  "rejected",
  "cancelled",
] as const;
export type SampleStatus = (typeof SAMPLE_STATUSES)[number];
export const OPEN_SAMPLE_STATUSES: SampleStatus[] = ["planned", "in_progress", "on_hold"];

export const SAMPLE_STATUS_META: Record<SampleStatus, { label: string; tone: Tone }> = {
  planned: { label: "Planned", tone: "slate" },
  in_progress: { label: "In Progress", tone: "blue" },
  on_hold: { label: "On Hold", tone: "amber" },
  submitted: { label: "Awaiting Feedback", tone: "violet" },
  approved: { label: "Approved", tone: "emerald" },
  revision: { label: "Revision Asked", tone: "orange" },
  rejected: { label: "Rejected", tone: "rose" },
  cancelled: { label: "Cancelled", tone: "slate" },
};

export const STAGE_STATUSES = ["pending", "in_progress", "completed", "skipped", "on_hold"] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_META: Record<Priority, { label: string; tone: Tone }> = {
  low: { label: "Low", tone: "slate" },
  normal: { label: "Normal", tone: "sky" },
  high: { label: "High", tone: "orange" },
  urgent: { label: "Urgent", tone: "rose" },
};

export const FEEDBACK_OUTCOMES = ["approved", "revision", "rejected"] as const;
export type FeedbackOutcome = (typeof FEEDBACK_OUTCOMES)[number];

export const COURIERS = ["DHL Express", "FedEx", "UPS", "Aramex", "Blue Dart", "DTDC", "India Post (EMS)", "Hand carried", "Other"];

/* -------------------------------------------------------------------------- */
/* Orders / styles                                                             */
/* -------------------------------------------------------------------------- */

export const GARMENT_TYPES = [
  { key: "tshirt", label: "T-Shirt", sam: 45 },
  { key: "polo", label: "Polo Shirt", sam: 75 },
  { key: "tank", label: "Tank / Vest", sam: 35 },
  { key: "sweatshirt", label: "Sweatshirt", sam: 80 },
  { key: "hoodie", label: "Hoodie", sam: 100 },
  { key: "joggers", label: "Joggers", sam: 70 },
  { key: "shorts", label: "Shorts", sam: 45 },
  { key: "leggings", label: "Leggings", sam: 40 },
  { key: "dress", label: "Dress", sam: 85 },
  { key: "nightwear", label: "Nightwear Set", sam: 100 },
  { key: "kids_set", label: "Kids Set", sam: 90 },
  { key: "jacket", label: "Jacket", sam: 140 },
  { key: "other", label: "Other", sam: 60 },
] as const;
export type GarmentTypeKey = (typeof GARMENT_TYPES)[number]["key"];
export const GARMENT_TYPE_KEYS = GARMENT_TYPES.map((g) => g.key) as [GarmentTypeKey, ...GarmentTypeKey[]];
export const GARMENT_LABEL = Object.fromEntries(GARMENT_TYPES.map((g) => [g.key, g.label])) as Record<GarmentTypeKey, string>;
/**
 * Sample-room standard minutes for one tailor making one complete sample piece
 * (single-piece work with machine changes: roughly 3-4x a bulk-line SAM).
 * The default for new samples; editable on each sample.
 */
export const GARMENT_SAM = Object.fromEntries(GARMENT_TYPES.map((g) => [g.key, g.sam])) as Record<GarmentTypeKey, number>;

export const CURRENCIES = ["USD", "EUR", "GBP", "INR"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const CONVERSION_STATUSES = ["open", "converted", "lost"] as const;
export type ConversionStatus = (typeof CONVERSION_STATUSES)[number];

/** Derived bucket for the 45-day bulk-conversion tracker. */
export type ConversionBucket = "not_submitted" | "in_window" | "overdue" | "converted_on_time" | "converted_late" | "lost";
export const CONVERSION_BUCKET_META: Record<ConversionBucket, { label: string; tone: Tone }> = {
  not_submitted: { label: "In Development", tone: "slate" },
  in_window: { label: "Awaiting Bulk PO", tone: "sky" },
  overdue: { label: "Not Converted (45d+)", tone: "rose" },
  converted_on_time: { label: "Converted ≤ 45d", tone: "emerald" },
  converted_late: { label: "Converted Late", tone: "teal" },
  lost: { label: "Lost", tone: "slate" },
};

/* -------------------------------------------------------------------------- */
/* Costs & production                                                          */
/* -------------------------------------------------------------------------- */

export const COST_CATEGORIES = [
  { key: "fabric", label: "Fabric / Yarn" },
  { key: "dyeing", label: "Dyeing & Processing" },
  { key: "trims", label: "Trims & Accessories" },
  { key: "printing", label: "Printing" },
  { key: "embroidery", label: "Embroidery" },
  { key: "courier", label: "Courier" },
  { key: "other", label: "Other" },
] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number]["key"];
export const COST_CATEGORY_KEYS = COST_CATEGORIES.map((c) => c.key) as [CostCategory, ...CostCategory[]];
export const COST_LABEL: Record<CostCategory | "stitching", string> = {
  ...(Object.fromEntries(COST_CATEGORIES.map((c) => [c.key, c.label])) as Record<CostCategory, string>),
  stitching: "Stitching Labour",
};

export const SKILL_GRADES = ["A", "B", "C"] as const;
export type SkillGrade = (typeof SKILL_GRADES)[number];
export const MACHINE_SKILLS = ["Singer / Lockstitch", "Overlock", "Flatlock", "All-rounder"] as const;

export const ATTENDANCE = ["present", "half_day", "absent"] as const;
export type Attendance = (typeof ATTENDANCE)[number];
export const ATTENDANCE_META: Record<Attendance, { label: string; factor: number; tone: Tone }> = {
  present: { label: "Present", factor: 1, tone: "emerald" },
  half_day: { label: "Half Day", factor: 0.5, tone: "amber" },
  absent: { label: "Absent", factor: 0, tone: "rose" },
};

/** Defaults for the Settings document. */
export const DEFAULT_SETTINGS = {
  conversionWindowDays: 45,
  workdayHours: 8,
  /** Standard labour value of one stitching minute (₹). Values tailor output against wage. */
  costPerMinute: 1.5,
  /** 0 = Sunday. Planned dates skip this weekday. */
  weeklyOff: 0,
  /** Default feedback wait (days) after courier dispatch. */
  feedbackDays: 7,
};
export type AppSettings = typeof DEFAULT_SETTINGS;
