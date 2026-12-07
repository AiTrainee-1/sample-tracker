// Shared domain vocabulary for the UK Textiles sample tracker.
// Pure data, safe to import from server, client and proxy code.

export const APP_NAME = "Sample Tracker";
export const COMPANY_NAME = "UK Textiles";
export const SESSION_COOKIE = "ukt_sample_session";
export const PAGE_SIZE = 25;

/** Tone names map to Tailwind colour families in components/ui/tone.ts. */
export type Tone = "blue" | "sky" | "indigo" | "violet" | "pink" | "rose" | "orange" | "amber" | "emerald" | "teal" | "slate";

export const CURRENCIES = ["USD", "EUR", "GBP", "INR"] as const;
export type Currency = (typeof CURRENCIES)[number];

/* -------------------------------------------------------------------------- */
/* Sample categories                                                           */
/* -------------------------------------------------------------------------- */

export const SAMPLE_CATEGORIES = {
  proto: { label: "Proto", hint: "First development sample", min: 3, max: 7 },
  sms: { label: "SMS", hint: "Salesman samples for the buyer's sales team", min: 15, max: 20 },
} as const;
export type SampleCategory = keyof typeof SAMPLE_CATEGORIES;
export const SAMPLE_CATEGORY_KEYS = Object.keys(SAMPLE_CATEGORIES) as [SampleCategory, ...SampleCategory[]];

export const FABRIC_TYPES = {
  regular: { label: "Regular fabric", min: 8, max: 10 },
  special: { label: "Special fabric", min: 15, max: 18 },
} as const;
export type FabricType = keyof typeof FABRIC_TYPES;
export const FABRIC_TYPE_KEYS = Object.keys(FABRIC_TYPES) as [FabricType, ...FabricType[]];

/* -------------------------------------------------------------------------- */
/* Stage library: the 19 default stages offered on every new sample order.    */
/*                                                                            */
/*  after   = the stages whose completion this stage is timed from ("latest   */
/*            of"); [] = the sample order date.                                */
/*  min/max = the timeline range in days; the deadline uses `max`.             */
/*  fabric  = timeline comes from the fabric type (regular 8-10, special       */
/*            15-18 days).                                                      */
/* -------------------------------------------------------------------------- */

export type StageRole = "group" | "costing" | "confirmation";

export type StageDef = {
  key: string;
  name: string;
  min: number;
  max: number;
  after: string[];
  parent?: string;
  fabric?: boolean;
  role?: StageRole;
  /** What the timeline is counted from, in the merchandiser's words. */
  reference: string;
};

const WASHES = ["acid_wash", "larva_dye", "cpd"];

export const STAGE_LIBRARY: StageDef[] = [
  { key: "pattern", name: "Pattern Confirmation", min: 3, max: 3, after: [], reference: "Sample order date" },
  { key: "fit_sample", name: "Fit Sample Submission", min: 4, max: 4, after: [], reference: "Sample order date" },
  { key: "print_strike_off", name: "Print Strike-Off", min: 6, max: 8, after: [], reference: "Sample order date" },
  { key: "emb_strike_off", name: "Embroidery Strike-Off", min: 6, max: 8, after: [], reference: "Sample order date" },
  { key: "fabric", name: "Fabric Side", min: 8, max: 10, after: [], fabric: true, role: "group", reference: "Sample order date" },
  { key: "yarn_po", name: "Yarn PO", min: 8, max: 10, after: [], parent: "fabric", fabric: true, reference: "Sample order date" },
  { key: "knitting", name: "Knitting", min: 8, max: 10, after: [], parent: "fabric", fabric: true, reference: "Sample order date" },
  { key: "dyeing", name: "Dyeing", min: 8, max: 10, after: [], parent: "fabric", fabric: true, reference: "Sample order date" },
  { key: "panel_wash", name: "Cutting Panel Wash", min: 3, max: 3, after: ["fabric"], reference: "Fabric received date" },
  { key: "printing", name: "Printing", min: 3, max: 3, after: ["fabric"], reference: "Fabric received date" },
  { key: "embroidery", name: "Embroidery", min: 3, max: 3, after: ["fabric"], reference: "Fabric received date" },
  { key: "shaping", name: "Shaping", min: 2, max: 2, after: ["printing", "embroidery"], reference: "Printing / embroidery received date" },
  { key: "sewing", name: "Sewing", min: 3, max: 4, after: ["shaping"], reference: "Shaping completion date" },
  { key: "acid_wash", name: "Acid Wash", min: 3, max: 4, after: ["sewing"], reference: "Sewing completion date" },
  { key: "larva_dye", name: "Larva Dye", min: 3, max: 4, after: ["sewing"], reference: "Sewing completion date" },
  { key: "cpd", name: "CPD", min: 3, max: 4, after: ["sewing"], reference: "Sewing completion date" },
  { key: "checking", name: "Checking", min: 1, max: 2, after: WASHES, reference: "Acid wash / larva dye / CPD completion" },
  { key: "ironing", name: "Ironing", min: 1, max: 2, after: WASHES, reference: "Acid wash / larva dye / CPD completion" },
  { key: "evaluation", name: "Evaluation", min: 1, max: 2, after: WASHES, reference: "Acid wash / larva dye / CPD completion" },
  { key: "submission", name: "Submission", min: 1, max: 1, after: ["evaluation"], reference: "Evaluation completion date" },
  { key: "costing", name: "Costing Sheet", min: 7, max: 7, after: ["submission"], role: "costing", reference: "Submission date" },
  {
    key: "order_confirmation",
    name: "Order Confirmation (Bulk Conversion)",
    min: 45,
    max: 45,
    after: ["costing"],
    role: "confirmation",
    reference: "Costing sheet updated date",
  },
];

export const STAGE_DEF: Record<string, StageDef> = Object.fromEntries(STAGE_LIBRARY.map((s) => [s.key, s]));
export const CONFIRMATION_STAGE = "order_confirmation";
export const COSTING_STAGE = "costing";
export const FABRIC_GROUP = "fabric";

/* -------------------------------------------------------------------------- */
/* Stage status & health                                                        */
/* -------------------------------------------------------------------------- */

export const STAGE_STATUSES = ["pending", "in_progress", "done"] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

/** Derived state of one stage on a given day (see lib/stages.ts). */
export type StageHealth =
  | "upcoming" // not started, starts later
  | "not_started" // should have started, deadline more than 2 days away
  | "in_progress" // started, deadline more than 2 days away
  | "due_soon" // not done, deadline in 1-2 days
  | "due_today"
  | "overdue" // deadline passed, not done: a Delay must be recorded before Done
  | "done_on_time"
  | "done_delayed"; // finished after its deadline was extended by a recorded delay

export const STAGE_HEALTH_META: Record<StageHealth, { label: string; tone: Tone; done: boolean; open: boolean }> = {
  upcoming: { label: "Upcoming", tone: "slate", done: false, open: false },
  not_started: { label: "Not started", tone: "slate", done: false, open: true },
  in_progress: { label: "In progress", tone: "blue", done: false, open: true },
  due_soon: { label: "Due soon", tone: "amber", done: false, open: true },
  due_today: { label: "Due today", tone: "amber", done: false, open: true },
  overdue: { label: "Overdue", tone: "rose", done: false, open: true },
  done_on_time: { label: "Done on time", tone: "emerald", done: true, open: false },
  done_delayed: { label: "Done after delay", tone: "orange", done: true, open: false },
};

/* -------------------------------------------------------------------------- */
/* Sample order lifecycle & bulk conversion                                     */
/* -------------------------------------------------------------------------- */

export const CONVERSION_STATUSES = ["not_reached", "awaiting", "responded", "converted", "rejected"] as const;
export type ConversionStatus = (typeof CONVERSION_STATUSES)[number];

/**
 * Order Confirmation (bulk conversion) as the merchandiser marks it: Pending, Done or Cancelled.
 * "awaiting" (nothing recorded yet) and "responded" (an update is on file) both read as Pending.
 */
export const CONVERSION_META: Record<ConversionStatus, { label: string; short: string; tone: Tone; hint: string }> = {
  not_reached: { label: "In development", short: "Development", tone: "slate", hint: "Opens when the Costing Sheet is done" },
  awaiting: { label: "Pending", short: "Pending", tone: "amber", hint: "Bulk decision not confirmed yet" },
  responded: { label: "Pending", short: "Pending", tone: "amber", hint: "Bulk decision not confirmed yet" },
  converted: { label: "Done", short: "Done", tone: "emerald", hint: "Converted into a bulk order" },
  rejected: { label: "Cancelled", short: "Cancelled", tone: "rose", hint: "Not converted into a bulk order" },
};

/** Pending = reached Order Confirmation, no Done / Cancel yet. */
export const isConversionPending = (s: ConversionStatus) => s === "awaiting" || s === "responded";

/** Overall state of a sample order, for lists and filters. */
export const ORDER_STATES = ["development", "pending", "converted", "rejected", "cancelled"] as const;
export type OrderState = (typeof ORDER_STATES)[number];
export const ORDER_STATE_META: Record<OrderState, { label: string; tone: Tone }> = {
  development: { label: "In development", tone: "blue" },
  pending: { label: "Bulk pending", tone: "amber" },
  converted: { label: "Bulk done", tone: "emerald" },
  rejected: { label: "Bulk cancelled", tone: "rose" },
  cancelled: { label: "Cancelled", tone: "slate" },
};

/* -------------------------------------------------------------------------- */
/* Files                                                                        */
/* -------------------------------------------------------------------------- */

export const FILE_KINDS = ["techpack", "costing", "chat-image", "chat-voice"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/** Upload ceilings (bytes). Uploads are sent in chunks, so they work on Vercel's 4.5 MB request limit. */
export const FILE_LIMITS: Record<FileKind, number> = {
  techpack: 25 * 1024 * 1024,
  costing: 25 * 1024 * 1024,
  "chat-image": 10 * 1024 * 1024,
  "chat-voice": 10 * 1024 * 1024,
};
export const UPLOAD_CHUNK_BYTES = 3 * 1024 * 1024;

/* -------------------------------------------------------------------------- */
/* Chat & notifications                                                         */
/* -------------------------------------------------------------------------- */

export const TEAM_CHAT_KEY = "team";
export const REACTIONS = ["👍", "❤️", "😂", "😮", "🙏", "✅"] as const;

export const NOTIFICATION_KINDS = ["mention", "md_query", "stage_overdue", "stage_due", "conversion_due", "follow_up", "assigned"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export const NOTIFICATION_META: Record<NotificationKind, { label: string; icon: string; tone: Tone }> = {
  mention: { label: "Mention", icon: "AtSign", tone: "violet" },
  md_query: { label: "Question from MD", icon: "MailQuestion", tone: "rose" },
  stage_overdue: { label: "Overdue stage", icon: "AlarmClock", tone: "rose" },
  stage_due: { label: "Stage due", icon: "CalendarClock", tone: "amber" },
  conversion_due: { label: "Buyer response due", icon: "Repeat2", tone: "sky" },
  follow_up: { label: "Daily follow-up", icon: "ListChecks", tone: "indigo" },
  assigned: { label: "Assigned to you", icon: "UserPlus", tone: "emerald" },
};

/* -------------------------------------------------------------------------- */
/* Follow-up / monitor defaults                                                 */
/* -------------------------------------------------------------------------- */

export const DEFAULT_MAIL_SETTINGS = {
  enabled: false,
  fromName: "UK Textiles Sample Tracker",
  /** Hour of the factory day (0-23) after which the daily follow-up may go out. */
  sendHour: 9,
  /** Stages due within this many days are listed as "coming up". */
  dueSoonDays: 2,
  /** Copy MD users on each merchandiser's follow-up email. */
  ccMd: false,
};

/** Monitor: an open order with no update for this many days is "not followed up". */
export const STALE_ORDER_DAYS = 3;
/** Monitor: an open stage with no update for this many days is "not updated". */
export const STALE_STAGE_DAYS = 3;
