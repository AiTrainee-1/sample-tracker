import "server-only";
// Demo dataset for UK Textiles' Sample Tracker.
//
// loadDemoData() builds a realistic, internally consistent picture of a
// Tiruppur sampling team: an MD and three merchandisers, six fictional buyers
// and about thirty sample orders from the last few months, each moved through
// its own stage list with the real stage engine (dependency-based plans,
// recorded delays that push later stages, remarks), bulk-conversion outcomes,
// team chat, notifications and two questions the MD emailed. Every document
// carries `isDemo: true`; removeDemoData() deletes exactly those documents
// (plus anything hanging off them) and nothing else.
//
// A seeded pseudo-random generator keeps the story stable: the same shape is
// produced on every load, positioned relative to the factory's "today".
import mongoose, { Types } from "mongoose";
import { messagePreview } from "@/lib/chat-types";
import type { CurrentUser } from "@/lib/dal";
import { connectDB } from "@/lib/db";
import { CONFIRMATION_STAGE, TEAM_CHAT_KEY, type Currency, type FabricType, type SampleCategory } from "@/lib/domain";
import { addDays, dateToISO, diffDays, formatDate, isoToDate, todayISO } from "@/lib/format";
import { Activity, type IActivity } from "@/lib/models/activity";
import { Buyer } from "@/lib/models/buyer";
import { ChatRead, Conversation, Message, type IMessage } from "@/lib/models/chat";
import { Counter } from "@/lib/models/counter";
import { EmailLog } from "@/lib/models/email-log";
import { Notification, type INotification } from "@/lib/models/notification";
import { SampleOrder, type IOrderStage, type ISampleOrder } from "@/lib/models/sample-order";
import { User } from "@/lib/models/user";
import type { Role } from "@/lib/roles";
import { hashPassword } from "@/lib/server/auth";
import { factoryInstant } from "@/lib/server/factory-time";
import { deleteFiles } from "@/lib/server/files";
import { nextOrderCode, refreshOrder } from "@/lib/server/orders";
import { repairUserIndexes } from "@/lib/server/user-indexes";
import { defaultStageConfig, isLeaf, normalizeStages, removeStage, type StageConfig } from "@/lib/stages";

/** One shared password for every demo account (shown on the admin page while demo data exists). */
export const DEMO_PASSWORD = "Demo@1234";

const SEED = 0x5a3e2026;
const LOCK_ID = "demo-data-lock";
const LOCK_TTL_MS = 5 * 60_000;
/** Collections of the earlier app version that may still hold flagged demo rows. */
const LEGACY_COLLECTIONS = ["samples", "orders", "productionlogs", "tailors", "stagetemplates"];

/* ================================================================ counts */

export type DemoCounts = {
  users: number;
  buyers: number;
  orders: number;
  messages: number;
  notifications: number;
  emails: number;
  activity: number;
  /** Flagged rows left over from the earlier version of the app. */
  legacy: number;
};

export const DEMO_COLLECTIONS: Array<{ key: keyof DemoCounts; label: string }> = [
  { key: "users", label: "Users" },
  { key: "buyers", label: "Buyers" },
  { key: "orders", label: "Sample orders" },
  { key: "messages", label: "Chat messages" },
  { key: "notifications", label: "Notifications" },
  { key: "emails", label: "Email log" },
  { key: "activity", label: "Activity entries" },
  { key: "legacy", label: "Older demo records" },
];

async function legacyCount(): Promise<number> {
  const db = mongoose.connection.db;
  if (!db) return 0;
  const counts = await Promise.all(LEGACY_COLLECTIONS.map((name) => db.collection(name).countDocuments({ isDemo: true })));
  return counts.reduce((s, n) => s + n, 0);
}

export async function demoCounts(): Promise<DemoCounts> {
  await connectDB();
  const q = { isDemo: true };
  const [users, buyers, orders, messages, notifications, emails, activity, legacy] = await Promise.all([
    User.countDocuments(q),
    Buyer.countDocuments(q),
    SampleOrder.countDocuments(q),
    Message.countDocuments(q),
    Notification.countDocuments(q),
    EmailLog.countDocuments(q),
    Activity.countDocuments(q),
    legacyCount(),
  ]);
  return { users, buyers, orders, messages, notifications, emails, activity, legacy };
}

export const totalDemo = (c: DemoCounts) => Object.values(c).reduce((s, n) => s + n, 0);

/** Demo accounts (usernames, never hashes) for the credentials panel. */
export async function listDemoAccounts(): Promise<Array<{ username: string; name: string; role: Role; active: boolean }>> {
  await connectDB();
  const docs = await User.find({ isDemo: true }).select("username name role active").sort({ username: 1 }).lean();
  return docs.map((u) => ({ username: u.username, name: u.name, role: u.role, active: u.active }));
}

/* ================================================================ removal */

/**
 * Deletes every isDemo document, plus what hangs off demo users and demo
 * orders (their chat messages, read markers, notifications, emails, activity
 * and uploaded files). Real data is not touched.
 */
export async function removeDemoData(): Promise<DemoCounts> {
  await connectDB();
  const q = { isDemo: true };
  const [demoUsers, demoOrders] = await Promise.all([
    User.find({ ...q, isSystemAdmin: { $ne: true } })
      .select("_id")
      .lean(),
    SampleOrder.find(q).select("_id techPack stages.files").lean(),
  ]);
  const userIds = demoUsers.map((u) => u._id);
  const orderIds = demoOrders.map((o) => o._id);

  const rooms = await Conversation.find({ $or: [q, { kind: "direct", members: { $in: userIds } }] })
    .select("_id")
    .lean();
  const roomIds = rooms.map((r) => r._id);
  const messageFilter = { $or: [q, { sender: { $in: userIds } }, { conversation: { $in: roomIds } }] };
  const doomedMessages = await Message.find(messageFilter).select("attachments").lean();

  // Uploads made on demo orders or in demo chat go with them.
  const fileIds = [
    ...demoOrders.flatMap((o) => [...(o.techPack ?? []).map((f) => f.fileId), ...(o.stages ?? []).flatMap((s) => (s.files ?? []).map((f) => f.fileId))]),
    ...doomedMessages.flatMap((m) => (m.attachments ?? []).map((a) => a.fileId)),
  ];

  const [messages, notifications, emails, activity] = await Promise.all([
    Message.deleteMany(messageFilter),
    Notification.deleteMany({ $or: [q, { user: { $in: userIds } }, { order: { $in: orderIds } }] }),
    EmailLog.deleteMany({ $or: [q, { order: { $in: orderIds } }, { toUser: { $in: userIds } }] }),
    Activity.deleteMany({ $or: [q, { order: { $in: orderIds } }, { actor: { $in: userIds } }] }),
  ]);
  await Promise.all([Conversation.deleteMany({ _id: { $in: roomIds } }), ChatRead.deleteMany({ $or: [{ user: { $in: userIds } }, { conversation: { $in: roomIds } }] })]);
  const [orders, buyers, users] = await Promise.all([SampleOrder.deleteMany(q), Buyer.deleteMany(q), User.deleteMany({ ...q, isSystemAdmin: { $ne: true } })]);

  let legacy = 0;
  const db = mongoose.connection.db;
  if (db) for (const name of LEGACY_COLLECTIONS) legacy += (await db.collection(name).deleteMany(q)).deletedCount;

  if (fileIds.length) await deleteFiles(fileIds);
  await refreshTeamRoom();

  return {
    users: users.deletedCount,
    buyers: buyers.deletedCount,
    orders: orders.deletedCount,
    messages: messages.deletedCount,
    notifications: notifications.deletedCount,
    emails: emails.deletedCount,
    activity: activity.deletedCount,
    legacy,
  };
}

/** Points the team room's preview at its latest remaining message. */
async function refreshTeamRoom() {
  const room = await Conversation.findOne({ key: TEAM_CHAT_KEY }).select("_id").lean();
  if (!room) return;
  const last = await Message.findOne({ conversation: room._id }).sort({ createdAt: -1 }).lean();
  if (last)
    await Conversation.updateOne(
      { _id: room._id },
      {
        $set: {
          lastMessageAt: last.createdAt,
          lastMessagePreview: messagePreview({ text: last.text, attachments: last.attachments ?? [], deleted: !!last.deletedAt }).slice(0, 140),
        },
      },
    );
  else await Conversation.updateOne({ _id: room._id }, { $unset: { lastMessageAt: 1, lastMessagePreview: 1 } });
}

/* ================================================================ random */

class Rand {
  private a: number;
  constructor(seed: number) {
    this.a = seed >>> 0;
  }
  /** mulberry32 */
  float(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.float() * (max - min + 1));
  }
  chance(p: number): boolean {
    return this.float() < p;
  }
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.float() * items.length)]!;
  }
  weighted<T>(items: ReadonlyArray<readonly [T, number]>): T {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let r = this.float() * total;
    for (const [v, w] of items) {
      r -= w;
      if (r <= 0) return v;
    }
    return items[items.length - 1]![0];
  }
  shuffle<T>(items: T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.float() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }
  digits(n: number): string {
    let s = String(this.int(1, 9));
    while (s.length < n) s += String(this.int(0, 9));
    return s;
  }
}

/* ================================================================ fixtures */

type DemoUserKey = "md" | "merch1" | "merch2" | "merch3";

const DEMO_USERS: Array<{ key: DemoUserKey; username: string; name: string; role: Role; phone: string }> = [
  { key: "md", username: "demo.md", name: "Meera Raghavan", role: "md", phone: "+91 98430 11201" },
  { key: "merch1", username: "demo.merch1", name: "Arun Prakash", role: "merchandiser", phone: "+91 98430 11202" },
  { key: "merch2", username: "demo.merch2", name: "Divya Shankar", role: "merchandiser", phone: "+91 98430 11203" },
  { key: "merch3", username: "demo.merch3", name: "Gowtham Rajan", role: "merchandiser", phone: "+91 98430 11211" },
];

/** What a style needs: optional processes and how likely each is. */
type Concept = {
  name: string;
  fabric: string;
  print: number;
  emb: number;
  washes: Array<"acid_wash" | "larva_dye" | "cpd">;
  wash: number;
  special: number;
  season: string;
};

type BuyerFixture = {
  name: string;
  code: string;
  prefix: string;
  country: string;
  currency: Currency;
  contact: string;
  email: string;
  phone: string;
  notes: string;
  merch: Exclude<DemoUserKey, "md">;
  concepts: Concept[];
};

const DEMO_BUYERS: BuyerFixture[] = [
  {
    name: "Northwind Apparel",
    code: "NWA",
    prefix: "NW",
    country: "United Kingdom",
    currency: "GBP",
    contact: "Hannah Fletcher",
    email: "sourcing@northwind-apparel.example",
    phone: "+44 20 7946 0321",
    notes: "High-street menswear and basics. Fit sessions on Tuesdays (UK time).",
    merch: "merch1",
    concepts: [
      { name: "Men's Crew Neck Tee", fabric: "180 GSM combed cotton single jersey", print: 0.6, emb: 0.1, washes: ["cpd"], wash: 0.3, special: 0.1, season: "SS27" },
      { name: "Men's Pique Polo", fabric: "220 GSM cotton pique, flat-knit collar", print: 0, emb: 0.8, washes: [], wash: 0, special: 0.3, season: "SS27" },
      { name: "Brushed Fleece Hoodie", fabric: "320 GSM brushed-back fleece", print: 0.5, emb: 0.4, washes: ["acid_wash", "cpd"], wash: 0.5, special: 0.3, season: "AW27" },
      { name: "Loopback Joggers", fabric: "300 GSM loopback terry", print: 0.2, emb: 0.3, washes: ["cpd"], wash: 0.3, special: 0.2, season: "AW27" },
    ],
  },
  {
    name: "Bluefjord Kids",
    code: "BFK",
    prefix: "BF",
    country: "Sweden",
    currency: "EUR",
    contact: "Elin Lindqvist",
    email: "product@bluefjord-kids.example",
    phone: "+46 8 555 019 40",
    notes: "Organic (GOTS) children's wear. Strict nickel-free trims and EN 14682 cord safety.",
    merch: "merch2",
    concepts: [
      { name: "Kids Printed Pyjama Set", fabric: "160 GSM organic cotton interlock", print: 0.9, emb: 0, washes: [], wash: 0, special: 0.5, season: "SS27" },
      { name: "Baby Romper", fabric: "150 GSM organic rib", print: 0.4, emb: 0.3, washes: [], wash: 0, special: 0.5, season: "SS27" },
      { name: "Kids Rib Leggings", fabric: "200 GSM 2x2 rib with elastane", print: 0, emb: 0, washes: [], wash: 0, special: 0.2, season: "SS27" },
      { name: "Toddler Sweat Set", fabric: "260 GSM organic French terry", print: 0.5, emb: 0.4, washes: ["larva_dye"], wash: 0.3, special: 0.4, season: "AW27" },
    ],
  },
  {
    name: "Maple & Pine Co.",
    code: "MPC",
    prefix: "MP",
    country: "Canada",
    currency: "USD",
    contact: "Owen MacLeod",
    email: "development@mapleandpine.example",
    phone: "+1 604 555 0182",
    notes: "Outdoor lifestyle fleece programme. Prefers brushed-back fleece above 300 GSM.",
    merch: "merch3",
    concepts: [
      { name: "Heavy Fleece Hoodie", fabric: "360 GSM brushed fleece, melange", print: 0.3, emb: 0.7, washes: ["acid_wash", "cpd"], wash: 0.6, special: 0.6, season: "AW27" },
      { name: "Quarter-Zip Sweatshirt", fabric: "300 GSM loopback, yarn-dyed stripe", print: 0, emb: 0.5, washes: ["cpd"], wash: 0.4, special: 0.6, season: "AW27" },
      { name: "Waffle Knit Henley", fabric: "220 GSM waffle knit", print: 0, emb: 0.3, washes: ["larva_dye"], wash: 0.5, special: 0.4, season: "AW27" },
    ],
  },
  {
    name: "Soleil Mode",
    code: "SLM",
    prefix: "SM",
    country: "France",
    currency: "EUR",
    contact: "Camille Laurent",
    email: "achats@soleil-mode.example",
    phone: "+33 1 70 55 01 23",
    notes: "Womenswear jersey. Shade approvals under D65 only.",
    merch: "merch1",
    concepts: [
      { name: "Jersey Wrap Dress", fabric: "170 GSM viscose-elastane jersey", print: 0.7, emb: 0, washes: [], wash: 0, special: 0.4, season: "SS27" },
      { name: "Ribbed Tank Top", fabric: "190 GSM modal rib", print: 0, emb: 0.2, washes: ["acid_wash"], wash: 0.3, special: 0.2, season: "SS27" },
      { name: "Slub Jersey Tee", fabric: "150 GSM slub single jersey", print: 0.5, emb: 0.2, washes: ["larva_dye"], wash: 0.5, special: 0.3, season: "SS27" },
    ],
  },
  {
    name: "Kiwi Trail Outfitters",
    code: "KTO",
    prefix: "KT",
    country: "New Zealand",
    currency: "USD",
    contact: "Jess Whitcombe",
    email: "range@kiwitrail.example",
    phone: "+64 9 555 0147",
    notes: "Active outdoor range. Moisture-management finishes on performance styles.",
    merch: "merch2",
    concepts: [
      { name: "Base Layer Tee", fabric: "160 GSM poly-merino blend", print: 0.3, emb: 0, washes: [], wash: 0, special: 0.7, season: "AW27" },
      { name: "Running Shorts", fabric: "140 GSM recycled poly mesh", print: 0.4, emb: 0, washes: [], wash: 0, special: 0.3, season: "SS27" },
      { name: "Active Leggings", fabric: "240 GSM nylon-elastane interlock", print: 0.2, emb: 0, washes: [], wash: 0, special: 0.5, season: "SS27" },
    ],
  },
  {
    name: "Harbor Basics",
    code: "HBB",
    prefix: "HB",
    country: "United States",
    currency: "USD",
    contact: "Marcus Bell",
    email: "sourcing@harborbasics.example",
    phone: "+1 212 555 0136",
    notes: "Value basics programme, multi-pack tees. Very price driven.",
    merch: "merch3",
    concepts: [
      { name: "3-Pack Crew Tee", fabric: "160 GSM carded cotton jersey", print: 0.1, emb: 0, washes: [], wash: 0, special: 0, season: "SS27" },
      { name: "Pocket Tee", fabric: "180 GSM combed jersey", print: 0.2, emb: 0, washes: ["cpd"], wash: 0.2, special: 0.1, season: "SS27" },
      { name: "Jersey Shorts", fabric: "220 GSM jersey", print: 0.3, emb: 0.2, washes: [], wash: 0, special: 0, season: "SS27" },
    ],
  },
];

const COLOURS = [
  "Navy",
  "Heather Grey",
  "Optic White",
  "Black",
  "Sage Green",
  "Dusty Rose",
  "Ecru",
  "Cobalt Blue",
  "Burgundy",
  "Mustard",
  "Charcoal",
  "Sky Blue",
  "Coral",
  "Olive",
];

/** Factory-floor reasons, by stage. */
const DELAY_REASONS: Record<string, string[]> = {
  pattern: ["Buyer comments on fit: pattern corrected and re-graded", "Pattern master on leave, block re-worked"],
  fit_sample: ["Buyer comments on fit: body length and sleeve revised, re-cut", "Buyer comments on fit: neck width too wide, second fit sample"],
  print_strike_off: ["Printing machine breakdown at the job worker", "Buyer revised the artwork, new screens needed"],
  emb_strike_off: ["Embroidery thread delay: approved shade not in stock", "Buyer changed the logo size, punching redone"],
  yarn_po: ["Yarn shortage at the spinning mill: 30s combed not available this week", "Yarn supplier delayed dispatch (lorry strike)"],
  knitting: ["Knitting machine breakdown at the job worker", "Power cut in Tiruppur: knitting unit idle for a day", "Yarn shortage: knitting waited for the balance yarn"],
  dyeing: ["Dyeing shade rejected by buyer: lot re-dyed", "Shade not matching the approved lab dip, re-processed", "Dyeing unit backlog with bulk lots"],
  panel_wash: ["Power cut at the washing unit"],
  printing: ["Printing machine breakdown", "Print cracking in rub test, re-printed"],
  embroidery: ["Embroidery thread delay", "Embroidery unit overloaded with bulk orders"],
  shaping: ["Power cut: shaping moved to the next day"],
  sewing: ["Power cut: sewing line stopped for half a day", "Tailors moved to an urgent bulk order"],
  acid_wash: ["Acid wash effect rejected by QA, re-washed", "Power cut at the washing unit"],
  larva_dye: ["Larva dye effect uneven, re-processed"],
  cpd: ["CPD unit backlog"],
  checking: ["Measurement deviation found, pieces corrected"],
  ironing: ["Power cut"],
  evaluation: ["MD evaluation moved, buyer call clashed"],
  submission: ["Courier pickup missed, re-booked with DHL"],
  costing: ["Waiting for the trims quotation from the supplier", "Buyer revised the target price, costing redone"],
};
const GENERIC_DELAY = ["Power cut in Tiruppur", "Supplier delivery late"];
const DIWALI_DAYS = ["2025-10-20", "2026-11-08", "2027-10-29", "2028-10-17"];

const REMARKS: Record<string, string[]> = {
  pattern: ["Pattern sent to buyer for approval", "Graded for S-XL from the M block", "Buyer approved pattern with a small neck change"],
  fit_sample: ["Fit sample couriered via DHL", "Buyer asked for 1 cm longer body length", "Fit comments received, pattern corrected"],
  print_strike_off: ["Strike-off on 2 base colours sent", "Buyer approved option B", "Discharge print, waiting for buyer approval"],
  emb_strike_off: ["Logo embroidery strike-off sent", "Thread colour changed as per buyer"],
  yarn_po: ["PO placed with the spinning mill", "Yarn in-house"],
  knitting: ["Knitted at the Avinashi job worker", "GSM checked: within tolerance"],
  dyeing: ["Lab dip approved under D65", "Shade A approved, dyed lot ready"],
  panel_wash: ["Panels washed, shrinkage within 3%"],
  printing: ["Printing done on the in-house table", "Rub test passed"],
  embroidery: ["Embroidery done, backing removed"],
  shaping: ["Shaping done"],
  sewing: ["Sewing started on line 4", "Sample pieces stitched, moving to checking"],
  acid_wash: ["Wash effect approved by QA"],
  larva_dye: ["Effect approved by QA"],
  cpd: ["CPD done"],
  checking: ["Measurement check OK"],
  ironing: ["Pressed and folded"],
  evaluation: ["Internal evaluation done with the MD"],
  submission: ["Couriered to the buyer via DHL, AWB shared"],
  costing: ["Costing sheet updated with the latest yarn rate", "Costing sent to the buyer"],
};
const GENERIC_REMARKS = ["Approved", "On track", "Followed up with the supplier"];
const FOLLOW_UP_STAGE = ["Followed up with the unit, on track", "Checked with the job worker, work in progress", "Spoke to the supplier, will finish on time"];
const FOLLOW_UP_BUYER = ["Followed up with the buyer on email", "Reminded the buyer about the bulk decision", "Buyer said they will confirm next week"];

const BUYER_REPLIES = [
  "Buyer likes the sample, waiting for the retail buy numbers",
  "Buyer asked for a revised costing with two colourways",
  "Buyer is presenting the sample to their range review next week",
];
const CONVERTED_REPLIES = ["Sample approved, bulk PO issued", "Approved with minor comments, PO released"];
const REJECT_REASONS = [
  "Buyer moved the programme to another country on price",
  "Style dropped from the range after the range review",
  "Target FOB not met",
  "Fabric hand-feel not approved by the buyer",
];

/* ================================================================ helpers */

const ms = (d: Date) => d.getTime();
const isAfter = (a: Date, b: Date) => ms(a) > ms(b);
const maxDate = (list: Date[]) => new Date(Math.max(...list.map(ms)));

type Person = { id: Types.ObjectId; name: string; role: Role };

type Ctx = { rng: Rand; today: Date; now: Date; activity: Array<Omit<IActivity, "_id">> };

/** A real timestamp on a factory day, never in the future. */
function stamp(ctx: Ctx, day: Date, lo = 9.5, hi = 18.5): Date {
  const t = factoryInstant(day, lo + ctx.rng.float() * (hi - lo));
  return isAfter(t, ctx.now) ? new Date(ms(ctx.now) - ctx.rng.int(5, 90) * 60_000) : t;
}

function delayReason(rng: Rand, key: string, day: Date): string {
  const iso = dateToISO(day);
  if (DIWALI_DAYS.some((d) => Math.abs(diffDays(d, iso)) <= 4) && rng.chance(0.7)) return "Diwali holiday: unit closed, workers on leave";
  return rng.pick(DELAY_REASONS[key] ?? GENERIC_DELAY);
}

type Plan = {
  buyerIdx: number;
  concept: Concept;
  orderDate: Date;
  category: SampleCategory;
  fabricType: FabricType;
  /** Share of stages that run late. */
  pLate: number;
  /** Last day the merchandiser recorded anything (stale and cancelled orders stop early). */
  limit: Date;
  stale: boolean;
  cancelled: boolean;
  custom: Array<"trims" | "lab">;
  forceOutcome?: Outcome;
  ocDelay?: boolean;
};

type Outcome = "awaiting" | "responded" | "converted" | "rejected";
const OUTCOMES: Outcome[] = ["converted", "awaiting", "responded", "converted", "rejected", "awaiting", "converted", "responded", "rejected", "converted"];

/** The stage list this style needs: drop what it does not use, add custom steps. */
function buildStages(rng: Rand, p: Plan, idx: number): StageConfig[] {
  let list = defaultStageConfig(p.fabricType);
  const drop = (key: string) => {
    list = removeStage(list, key);
  };
  if (!rng.chance(p.concept.print)) {
    drop("print_strike_off");
    drop("printing");
  }
  if (!rng.chance(p.concept.emb)) {
    drop("emb_strike_off");
    drop("embroidery");
  }
  if (!rng.chance(0.35)) drop("panel_wash");
  const keepWash = p.concept.washes.length && rng.chance(p.concept.wash) ? rng.pick(p.concept.washes) : null;
  for (const w of ["acid_wash", "larva_dye", "cpd"]) if (w !== keepWash) drop(w);
  if (p.fabricType === "regular" && rng.chance(0.3)) drop("yarn_po"); // yarn in stock

  const addCustom = (key: string, name: string, days: number, anchor: string, gate: string) => {
    const i = list.findIndex((s) => s.key === anchor);
    if (i < 0) return;
    let at = i + 1;
    while (at < list.length && list[at]!.parent === anchor) at++;
    const stage: StageConfig = { key, name, parent: null, role: null, after: [anchor], days, minDays: days };
    const next = [...list.slice(0, at), stage, ...list.slice(at)].map((s) => (s.key === gate ? { ...s, after: [...s.after, key] } : s));
    list = normalizeStages(next);
  };
  if (p.custom.includes("trims")) addCustom(`custom_trims_${idx}`, "Trims & Labels Approval", 5, "fit_sample", "sewing");
  if (p.custom.includes("lab")) addCustom(`custom_labtest_${idx}`, "Lab Test (Oeko-Tex)", 4, "evaluation", "submission");
  return list;
}

/* ================================================================ simulation */

function touch(st: IOrderStage, who: Person, at: Date) {
  if (!st.updatedAt || isAfter(at, st.updatedAt)) {
    st.updatedAt = at;
    st.updatedByName = who.name;
  }
}

/**
 * Moves an order's stages forward the way a merchandiser would have recorded
 * them: each stage starts when the stages it follows are done, finishes within
 * its plan, or runs late (a delay with the reason is recorded once it is
 * overdue, which pushes every later stage). Stale orders stop at `limit`.
 */
function simulate(ctx: Ctx, o: ISampleOrder, p: Plan, merch: Person, buyerId: Types.ObjectId): Date[] {
  const { rng, today } = ctx;
  const events: Date[] = [];
  const byKey = new Map(o.stages.map((s) => [s.key, s]));
  const log = (at: Date, action: string, message: string, stageKey?: string, kind: IActivity["kind"] = "stage") =>
    ctx.activity.push({
      kind,
      action,
      message,
      actor: merch.id,
      actorName: merch.name,
      actorRole: merch.role,
      order: o._id,
      stageKey,
      buyer: buyerId,
      isDemo: true,
      createdAt: at,
    });
  const remark = (st: IOrderStage, day: Date, text: string) => {
    const at = stamp(ctx, day);
    st.remarks.push({ _id: new Types.ObjectId(), text, at, by: merch.id, byName: merch.name });
    touch(st, merch, at);
    events.push(at);
    log(at, "remark", `${o.code} · ${st.name}: ${text}`, st.key);
  };
  const delay = (st: IOrderStage, days: number, day: Date) => {
    const at = stamp(ctx, day, 9.5, 12.5);
    const reason = delayReason(rng, st.key, day);
    st.delays.push({ _id: new Types.ObjectId(), days, reason, at, by: merch.id, byName: merch.name });
    touch(st, merch, at);
    events.push(at);
    refreshOrder(o);
    log(at, "delay", `${o.code}: ${st.name} delayed +${days}d (new deadline ${formatDate(st.plannedEnd)}): ${reason}`, st.key);
  };
  const finish = (st: IOrderStage, day: Date) => {
    st.status = "done";
    st.actualEnd = day;
    const at = stamp(ctx, day, 11, 19);
    touch(st, merch, at);
    events.push(at);
    log(at, "complete", `${o.code}: ${st.name} done`, st.key);
  };

  refreshOrder(o);
  const leaves = o.stages.filter((s) => isLeaf(o.stages, s) && s.key !== CONFIRMATION_STAGE);
  for (const st of leaves) {
    refreshOrder(o);
    const deps = st.after.map((k) => byKey.get(k)).filter((d): d is IOrderStage => !!d);
    if (deps.some((d) => d.status !== "done" || !d.actualEnd)) continue;
    const start = addDays(deps.length ? maxDate(deps.map((d) => d.actualEnd!)) : o.orderDate, rng.int(0, 1));
    if (isAfter(start, p.limit)) continue;

    st.status = "in_progress";
    st.actualStart = start;
    const startedAt = stamp(ctx, start, 9.5, 13);
    touch(st, merch, startedAt);
    events.push(startedAt);

    const due = st.plannedEnd;
    const weight = st.parent ? 1.4 : st.key === "fit_sample" || st.key === "printing" ? 1.3 : ["checking", "ironing", "submission", "pattern"].includes(st.key) ? 0.4 : 1;
    let end: Date | null = null;
    if (rng.chance(p.pLate * weight)) {
      const extra = rng.int(1, st.parent || st.key === "fit_sample" ? 5 : 3);
      const flagged = addDays(due, 1);
      const late = addDays(due, extra);
      if (isAfter(flagged, p.limit)) {
        // Not overdue yet (or nobody looked): simply still running.
      } else if (!isAfter(late, p.limit)) {
        delay(st, extra, flagged);
        end = late;
      } else if (!p.stale && rng.chance(0.5)) {
        delay(st, Math.max(extra, diffDays(due, today) + rng.int(1, 3)), flagged);
      }
      // else: overdue with no delay recorded yet.
    } else {
      const span = Math.max(0, Math.round(st.days * (0.55 + rng.float() * 0.45)));
      const planned = addDays(start, span);
      const capped = isAfter(planned, due) ? due : planned;
      const onTime = isAfter(start, capped) ? start : capped;
      if (!isAfter(onTime, p.limit)) end = onTime;
    }

    if (rng.chance(0.3)) {
      const upto = end ?? p.limit;
      const span = Math.max(0, diffDays(start, upto));
      remark(st, addDays(start, rng.int(0, span)), rng.pick(REMARKS[st.key] ?? GENERIC_REMARKS));
    }
    if (end) finish(st, end);
  }
  refreshOrder(o);
  for (const st of o.stages) st.remarks.sort((a, b) => ms(a.at) - ms(b.at));
  return events;
}

/** Buyer response on orders that reached Order Confirmation. */
function decide(ctx: Ctx, o: ISampleOrder, p: Plan, merch: Person, buyer: { id: Types.ObjectId; code: string }, slot: { n: number }): Date[] {
  const { rng, today } = ctx;
  const c = o.conversion;
  const oc = o.stages.find((s) => s.key === CONFIRMATION_STAGE);
  if (o.cancelled || c.status !== "awaiting" || !c.reachedAt) return [];
  const events: Date[] = [];
  const reached = c.reachedAt;
  const span = diffDays(reached, p.limit);
  let outcome: Outcome = p.forceOutcome ?? OUTCOMES[slot.n++ % OUTCOMES.length]!;
  if (span < 4 && !p.forceOutcome) outcome = "awaiting";
  const log = (at: Date, action: string, message: string) =>
    ctx.activity.push({
      kind: "conversion",
      action,
      message,
      actor: merch.id,
      actorName: merch.name,
      actorRole: merch.role,
      order: o._id,
      buyer: buyer.id,
      isDemo: true,
      createdAt: at,
    });

  if (outcome === "converted" || outcome === "rejected") {
    const decided = addDays(reached, rng.int(Math.min(4, span), Math.max(4, Math.min(span, 30))));
    const responded = addDays(reached, rng.int(Math.min(2, diffDays(reached, decided)), diffDays(reached, decided)));
    c.status = outcome;
    c.respondedAt = responded;
    c.decidedAt = decided;
    c.byName = merch.name;
    const at = stamp(ctx, decided, 15, 19);
    events.push(at);
    if (outcome === "converted") {
      c.response = rng.pick(CONVERTED_REPLIES);
      c.poNumber = `${buyer.code}-PO-${rng.digits(5)}`;
      c.poQty = Math.round(rng.int(1200, 9000) / 100) * 100;
      log(at, "converted", `${o.code}: converted to bulk, PO ${c.poNumber} (${c.poQty} pcs)`);
    } else {
      c.reason = rng.pick(REJECT_REASONS);
      c.response = c.reason;
      log(at, "rejected", `${o.code}: rejected by the buyer: ${c.reason}`);
    }
    if (oc) {
      oc.status = "done";
      oc.actualStart = oc.actualStart ?? reached;
      oc.actualEnd = decided;
      touch(oc, merch, at);
      if (outcome === "converted") oc.remarks.push({ _id: new Types.ObjectId(), text: `Bulk PO ${c.poNumber} received`, at, by: merch.id, byName: merch.name });
    }
  } else if (outcome === "responded") {
    const responded = addDays(reached, rng.int(Math.min(2, Math.max(0, span)), Math.max(0, span)));
    c.status = "responded";
    c.respondedAt = responded;
    c.response = rng.pick(BUYER_REPLIES);
    c.byName = merch.name;
    const at = stamp(ctx, responded, 14, 19);
    events.push(at);
    log(at, "response", `${o.code}: buyer response recorded: ${c.response}`);
    if (oc) touch(oc, merch, at);
  }

  // Waiting past the 45-day window: one order has the extra time recorded.
  if (oc && p.ocDelay && oc.status !== "done" && oc.plannedEnd < today) {
    const flagged = addDays(oc.plannedEnd, 1);
    const at = stamp(ctx, flagged, 10, 12);
    const days = diffDays(oc.plannedEnd, today) + rng.int(6, 10);
    oc.delays.push({ _id: new Types.ObjectId(), days, reason: "Buyer reviewing the costing with their retail team, asked for more time", at, by: merch.id, byName: merch.name });
    touch(oc, merch, at);
    events.push(at);
  }
  refreshOrder(o);
  return events;
}

/* ================================================================ loader */

export type DemoLoadResult = { ok: true; counts: DemoCounts } | { ok: false; message: string };

async function acquireLock(): Promise<boolean> {
  const now = Date.now();
  try {
    await Counter.findOneAndUpdate({ _id: LOCK_ID, seq: { $lt: now - LOCK_TTL_MS } }, { $set: { seq: now } }, { upsert: true });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return false;
    throw error;
  }
}

async function releaseLock() {
  await Counter.updateOne({ _id: LOCK_ID }, { $set: { seq: 0 } }).catch(() => undefined);
}

/**
 * Builds and inserts the demo dataset. Refuses when any demo data already
 * exists (idempotent). On failure, everything inserted so far is removed.
 */
export async function loadDemoData(actor: Pick<CurrentUser, "id" | "name" | "role">): Promise<DemoLoadResult> {
  await connectDB();
  await repairUserIndexes(); // demo accounts have no email
  if (totalDemo(await demoCounts()) > 0) return { ok: false, message: "Demo data is already loaded. Remove it first to load a fresh copy." };
  if (!(await acquireLock())) return { ok: false, message: "Demo data is already being loaded. Please wait a moment." };

  try {
    const counts = await build(actor);
    return { ok: true, counts };
  } catch (error) {
    console.error("[demo] load failed, rolling back", error);
    await removeDemoData().catch((e) => console.error("[demo] rollback failed", e));
    return { ok: false, message: "Loading demo data failed and was rolled back. Check the server log and try again." };
  } finally {
    await releaseLock();
  }
}

async function build(actor: Pick<CurrentUser, "id" | "name" | "role">): Promise<DemoCounts> {
  const rng = new Rand(SEED);
  const today = isoToDate(todayISO())!;
  const now = new Date();
  const ctx: Ctx = { rng, today, now, activity: [] };

  /* ------------------------------------------------------------ users */
  const taken = new Set(
    (
      await User.find({ username: { $in: DEMO_USERS.map((u) => u.username) } })
        .select("username")
        .lean()
    ).map((u) => u.username),
  );
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const people = {} as Record<DemoUserKey, Person>;
  const userDocs = DEMO_USERS.map((u, i) => {
    let username = u.username;
    for (let n = 2; taken.has(username); n++) username = `${u.username}${n}`;
    const _id = new Types.ObjectId();
    people[u.key] = { id: _id, name: u.name, role: u.role };
    return {
      _id,
      name: u.name,
      username,
      passwordHash,
      role: u.role,
      phone: u.phone,
      // No email on purpose: follow-ups and MD questions are logged as "not emailed".
      active: true,
      isSystemAdmin: false,
      lastLoginAt: stamp(ctx, addDays(today, -(i % 3)), 9, 10.5),
      isDemo: true,
      createdAt: factoryInstant(addDays(today, -120), 11 + i * 0.1),
    };
  });

  /* ------------------------------------------------------------ buyers */
  const existing = await Buyer.find().select("code colorIndex").lean();
  const codes = new Set(existing.map((b) => b.code));
  const usedColours = new Set(existing.map((b) => b.colorIndex));
  const freeColours = [0, 1, 2, 3, 4, 5, 6, 7].filter((c) => !usedColours.has(c));
  const createdBy = Types.ObjectId.isValid(actor.id) ? new Types.ObjectId(actor.id) : undefined;
  const buyers = DEMO_BUYERS.map((b, i) => {
    let code = b.code;
    for (let n = 1; codes.has(code) && n < 100; n++) code = `${b.code.slice(0, 8 - String(n).length)}${n}`;
    codes.add(code);
    return { fixture: b, id: new Types.ObjectId(), code, colorIndex: freeColours[i] ?? i % 8 };
  });
  const buyerDocs = buyers.map((b, i) => ({
    _id: b.id,
    name: b.fixture.name,
    code: b.code,
    country: b.fixture.country,
    contactPerson: b.fixture.contact,
    email: b.fixture.email,
    phone: b.fixture.phone,
    currency: b.fixture.currency,
    colorIndex: b.colorIndex,
    notes: b.fixture.notes,
    active: true,
    isDemo: true,
    createdBy,
    createdAt: factoryInstant(addDays(today, -118 + i), 12),
  }));

  /* ------------------------------------------------------------ plans */
  const ORDER_COUNT = 30;
  const slots = rng.shuffle(Array.from({ length: ORDER_COUNT }, (_, i) => i % DEMO_BUYERS.length));
  const STALE = new Set([5, 14, 20, 23]);
  const plans: Plan[] = [];
  for (let i = 0; i < ORDER_COUNT; i++) {
    const daysAgo = i === 0 ? 110 : i === 1 ? 100 : Math.max(1, Math.min(80, Math.round(78 - ((i - 2) * 77) / (ORDER_COUNT - 3)) + rng.int(-1, 1)));
    const orderDate = addDays(today, -daysAgo);
    const buyerIdx = slots[i]!;
    const concept = rng.pick(DEMO_BUYERS[buyerIdx]!.concepts);
    const stale = STALE.has(i);
    const cancelled = i === 8;
    plans.push({
      buyerIdx,
      concept,
      orderDate,
      category: rng.chance(0.6) ? "proto" : "sms",
      fabricType: rng.chance(concept.special) ? "special" : "regular",
      pLate: rng.weighted([
        [0.05, 3],
        [0.15, 4],
        [0.3, 3],
        [0.45, 1],
      ] as const),
      limit: cancelled ? addDays(orderDate, rng.int(10, 14)) : stale ? addDays(today, -rng.int(6, 12)) : today,
      stale,
      cancelled,
      custom: i === 17 ? ["trims", "lab"] : i === 3 ? ["trims"] : i === 11 || i === 24 ? ["lab"] : [],
      forceOutcome: i === 0 ? "awaiting" : i === 1 ? "responded" : undefined,
      ocDelay: i === 1,
    });
  }

  /* ------------------------------------------------------------ orders */
  const codesInOrder: string[] = [];
  for (let i = 0; i < ORDER_COUNT; i++) codesInOrder.push(await nextOrderCode());
  const styleNo = new Map<number, number>();
  const slot = { n: 0 };
  const orders: ISampleOrder[] = [];
  for (let i = 0; i < ORDER_COUNT; i++) {
    const p = plans[i]!;
    const b = buyers[p.buyerIdx]!;
    const merch = people[b.fixture.merch];
    const n = (styleNo.get(p.buyerIdx) ?? 0) + 1;
    styleNo.set(p.buyerIdx, n);
    const colour = rng.pick(COLOURS);
    const quantity = p.category === "proto" ? rng.int(3, 7) : rng.int(15, 20);
    const createdAt = stamp(ctx, p.orderDate, 10, 13);
    const stages: IOrderStage[] = buildStages(rng, p, i).map((c) => ({
      ...c,
      status: "pending" as const,
      actualStart: null,
      actualEnd: null,
      delays: [],
      remarks: [],
      files: [],
      plannedStart: p.orderDate,
      plannedEnd: p.orderDate,
      baselineStart: p.orderDate,
      baselineEnd: p.orderDate,
      updatedAt: null,
      updatedByName: "",
    }));
    const o: ISampleOrder = {
      _id: new Types.ObjectId(),
      code: codesInOrder[i]!,
      name: `${p.concept.name} · ${colour}`,
      buyer: b.id,
      ioNumber: `IO-${rng.digits(5)}`,
      color: colour,
      style: `${b.fixture.prefix}-${p.concept.season}-${String(100 + n * 7 + rng.int(1, 6)).padStart(3, "0")}`,
      description: `${p.concept.fabric}. ${p.category === "proto" ? "Proto sample for fit and look." : "Salesman samples for the buyer's range presentation."}`,
      season: p.concept.season,
      category: p.category,
      quantity,
      fabricType: p.fabricType,
      orderDate: p.orderDate,
      deliveryDate: null,
      techPack: [],
      stages,
      conversion: { status: "not_reached" },
      cancelled: false,
      merchandiser: merch.id,
      lastActivityAt: createdAt,
      isDemo: true,
      createdBy: merch.id,
      createdAt,
      updatedAt: createdAt,
    };
    ctx.activity.push({
      kind: "order",
      action: "create",
      message: `Created ${o.code} · ${o.name} for ${b.fixture.name}`,
      actor: merch.id,
      actorName: merch.name,
      actorRole: merch.role,
      order: o._id,
      buyer: b.id,
      isDemo: true,
      createdAt,
    });

    refreshOrder(o);
    // The buyer's sample delivery date: the original sampling finish plus some slack.
    const sampling = o.stages.filter((s) => s.key !== CONFIRMATION_STAGE && isLeaf(o.stages, s)).map((s) => s.baselineEnd);
    o.deliveryDate = addDays(maxDate(sampling), rng.int(3, 10));

    const events = [createdAt, ...simulate(ctx, o, p, merch, b.id), ...decide(ctx, o, p, merch, { id: b.id, code: b.code }, slot)];
    if (p.cancelled) {
      o.cancelled = true;
      o.cancelReason = "Buyer dropped the style from the range";
      const at = stamp(ctx, p.limit, 12, 17);
      events.push(at);
      ctx.activity.push({
        kind: "order",
        action: "cancel",
        message: `${o.code}: cancelled (${o.cancelReason})`,
        actor: merch.id,
        actorName: merch.name,
        actorRole: merch.role,
        order: o._id,
        buyer: b.id,
        isDemo: true,
        createdAt: at,
      });
    }
    // Diligent merchandisers follow up on long-running stages and on the buyer.
    if (!p.cancelled && !p.stale && i !== 0 && diffDays(maxDate(events), today) >= 2 && rng.chance(0.65)) {
      const waiting = o.conversion.status === "awaiting" || o.conversion.status === "responded";
      const target = waiting
        ? o.stages.find((s) => s.key === CONFIRMATION_STAGE)
        : o.stages.find((s) => s.status === "in_progress" && s.key !== CONFIRMATION_STAGE && isLeaf(o.stages, s));
      if (target) {
        const at = stamp(ctx, addDays(today, -rng.int(0, 1)), 10, 17);
        const text = rng.pick(waiting ? FOLLOW_UP_BUYER : FOLLOW_UP_STAGE);
        target.remarks.push({ _id: new Types.ObjectId(), text, at, by: merch.id, byName: merch.name });
        touch(target, merch, at);
        events.push(at);
        ctx.activity.push({
          kind: "stage",
          action: "remark",
          message: `${o.code} · ${target.name}: ${text}`,
          actor: merch.id,
          actorName: merch.name,
          actorRole: merch.role,
          order: o._id,
          stageKey: target.key,
          buyer: b.id,
          isDemo: true,
          createdAt: at,
        });
      }
    }
    o.lastActivityAt = maxDate(events);
    o.updatedAt = o.lastActivityAt;
    orders.push(o);
  }

  /* ------------------------------------------------------------ chat */
  const merchOrders = (key: DemoUserKey) => orders.filter((o) => !o.cancelled && String(o.merchandiser) === String(people[key].id));
  const delayedOn = (key: DemoUserKey, stage: string) => merchOrders(key).find((o) => o.stages.some((s) => s.key === stage && s.delays.length));
  const ref = (o: ISampleOrder | undefined, fallback: string) => (o ? `${o.code} (${o.name.split(" · ")[0]})` : fallback);
  const dyeingLate = delayedOn("merch1", "dyeing") ?? delayedOn("merch1", "knitting") ?? merchOrders("merch1")[0];
  const converted = orders.find((o) => o.conversion.status === "converted");
  const pendingCosting = merchOrders("merch3").find((o) => o.stages.some((s) => s.key === "costing" && s.status !== "done" && s.actualStart));

  const room = await Conversation.findOneAndUpdate(
    { key: TEAM_CHAT_KEY },
    { $setOnInsert: { key: TEAM_CHAT_KEY, kind: "team", members: [] } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  if (!room) throw new Error("team chat room missing");
  const { md, merch1, merch2, merch3 } = people;

  type Draft = { from: Person; text: string; mentions?: Person[]; replyTo?: number; reactions?: Array<[string, Person]>; gap: number };
  const drafts: Draft[] = [
    { from: md, text: "Good morning team. Please update the TNA before 11 am today, I am reviewing delays with the buyers this afternoon.", gap: 0 },
    {
      from: merch1,
      text: `Morning ma'am. ${ref(dyeingLate, "The Northwind order")} is behind at the fabric side, delay recorded with the reason. Re-processing now.`,
      gap: 25,
    },
    { from: md, text: "@Arun Prakash thanks. Please share the revised dates with the buyer once the lot is ready.", mentions: [merch1], replyTo: 1, gap: 12 },
    { from: merch2, text: "Bluefjord asked for the pyjama set fit sample by Friday. Sewing starts tomorrow.", gap: 140 },
    { from: merch3, text: "@Divya Shankar can you share the printing unit contact? Ours has a machine breakdown.", mentions: [merch2], gap: 95 },
    { from: merch2, text: "Sharing now: Sri Murugan Prints, ask for Senthil.", replyTo: 4, reactions: [["🙏", merch3]], gap: 8 },
    {
      from: md,
      text: `@Gowtham Rajan ${pendingCosting ? `the costing for ${ref(pendingCosting, "")} is still open` : "Maple & Pine costing is still open"}. Please close it today.`,
      mentions: [merch3],
      gap: 600,
    },
    { from: merch3, text: "Will send it by evening ma'am.", replyTo: 6, reactions: [["👍", md]], gap: 20 },
    { from: merch2, text: "Power cut in Tiruppur till 2 pm, sewing samples will move by half a day. @Meera Raghavan FYI.", mentions: [md], gap: 300 },
    {
      from: merch1,
      text: converted ? `Bulk PO received for ${ref(converted, "")} 🎉` : "Kiwi Trail confirmed the bulk order 🎉",
      reactions: [
        ["❤️", md],
        ["👍", merch2],
        ["👍", merch3],
      ],
      gap: 180,
    },
    { from: md, text: "Great work @Arun Prakash!", mentions: [merch1], replyTo: 9, gap: 6 },
    { from: merch3, text: "Lab test report for the Oeko-Tex style is uploaded on the order.", gap: 220 },
  ];
  // Spread backwards from now so the conversation ends a little before the load.
  const totalGap = drafts.reduce((s, d) => s + d.gap, 0) + 35;
  let cursor = ms(now) - totalGap * 60_000;
  const messageDocs: IMessage[] = [];
  for (const d of drafts) {
    cursor += d.gap * 60_000;
    const createdAt = new Date(cursor);
    const parent = d.replyTo !== undefined ? messageDocs[d.replyTo] : undefined;
    messageDocs.push({
      _id: new Types.ObjectId(),
      conversation: room._id,
      sender: d.from.id,
      senderName: d.from.name,
      senderRole: d.from.role,
      text: d.text,
      mentions: (d.mentions ?? []).map((m) => m.id),
      attachments: [],
      replyTo: parent ? { id: parent._id, senderName: parent.senderName, preview: messagePreview({ text: parent.text, attachments: [] }).slice(0, 140) } : null,
      forwardedFrom: null,
      reactions: (d.reactions ?? []).map(([emoji, p]) => ({ emoji, user: p.id, userName: p.name })),
      isDemo: true,
      createdAt,
      updatedAt: createdAt,
    });
  }
  const lastTeam = messageDocs.at(-1)!;

  // A private thread between the MD and one merchandiser.
  const dmKey = `dm:${[String(md.id), String(merch1.id)].sort().join(":")}`;
  const dmId = new Types.ObjectId();
  const dmTimes = [180, 170, 30].map((m) => new Date(ms(now) - m * 60_000));
  const dmTexts: Array<[Person, string]> = [
    [md, "Arun, can you call me after the Northwind fit call?"],
    [merch1, "Sure ma'am, around 4 pm."],
    [md, "Also please keep the Soleil dress sample ready for the buyer visit on Thursday."],
  ];
  const dmDocs = dmTexts.map(([from, text], i) => ({
    _id: new Types.ObjectId(),
    conversation: dmId,
    sender: from.id,
    senderName: from.name,
    senderRole: from.role,
    text,
    mentions: [],
    attachments: [],
    replyTo: null,
    forwardedFrom: null,
    reactions: [],
    isDemo: true,
    createdAt: dmTimes[i]!,
    updatedAt: dmTimes[i]!,
  }));

  /* ------------------------------------------------------------ notifications + MD questions */
  const todayIso = dateToISO(today);
  const notifications: Array<Omit<INotification, "_id">> = [];
  for (const [i, m] of messageDocs.entries())
    for (const who of m.mentions)
      notifications.push({
        user: who,
        kind: "mention",
        title: `${m.senderName} mentioned you in Team chat`,
        body: messagePreview({ text: m.text, attachments: [] }),
        href: `/chat?c=${room._id}&m=${m._id}`,
        read: i < messageDocs.length - 4,
        fromName: m.senderName,
        isDemo: true,
        createdAt: m.createdAt,
      });

  const overdue: Array<{ o: ISampleOrder; s: IOrderStage }> = [];
  for (const o of orders) {
    if (o.cancelled || o.conversion.status === "converted" || o.conversion.status === "rejected") continue;
    for (const s of o.stages)
      if (isLeaf(o.stages, s) && s.key !== CONFIRMATION_STAGE && s.status !== "done" && dateToISO(s.plannedEnd) < todayIso) {
        overdue.push({ o, s });
        const plannedEnd = dateToISO(s.plannedEnd);
        notifications.push({
          user: o.merchandiser,
          kind: "stage_overdue",
          title: `${o.code} · ${s.name} is overdue`,
          body: `Deadline was ${formatDate(plannedEnd)} (${diffDays(plannedEnd, todayIso)} days ago). Record a delay with the reason and extra days, or mark it done.`,
          href: `/status?o=${o._id}`,
          read: false,
          dedupeKey: `overdue:${o._id}:${s.key}:${plannedEnd}`,
          order: o._id,
          stageKey: s.key,
          isDemo: true,
          createdAt: stamp(ctx, today, 7.5, 8),
        });
      }
  }

  // Two questions the MD sent (no email address on demo accounts, so "not emailed").
  const silent = overdue.find((x) => !x.s.delays.length);
  const delayedOpen = orders
    .flatMap((o) => o.stages.filter((s) => s.status !== "done" && s.delays.length && isLeaf(o.stages, s) && s.key !== CONFIRMATION_STAGE).map((s) => ({ o, s })))
    .find((x) => !x.o.cancelled && x.o.conversion.status === "not_reached");
  const questions: Array<{ o: ISampleOrder; s: IOrderStage; body: string; day: number }> = [];
  if (silent) questions.push({ ...silent, body: "Why is this stage delayed? There has been no update for a few days. Please record the delay with the reason.", day: -1 });
  if (delayedOpen) questions.push({ ...delayedOpen, body: "When will this be completed? The buyer is asking for the revised date.", day: -2 });
  else {
    // Otherwise ask about the biggest slip on an order still in development.
    const slipped = orders
      .filter((o) => !o.cancelled && o.conversion.status === "not_reached")
      .flatMap((o) => o.stages.filter((s) => s.delays.length && s !== silent?.s).map((s) => ({ o, s, days: s.delays.reduce((n, d) => n + d.days, 0) })))
      .sort((a, b) => b.days - a.days)[0];
    if (slipped)
      questions.push({ o: slipped.o, s: slipped.s, body: "Why did this stage take longer than planned? Please share what we can do differently on the next order.", day: -2 });
  }
  const emailDocs = questions.map((q) => {
    const merch = Object.values(people).find((p) => String(p.id) === String(q.o.merchandiser))!;
    const createdAt = stamp(ctx, addDays(today, q.day), 11, 16);
    const subject = `[${q.o.code}] ${q.o.name} · ${q.s.name}: question`;
    notifications.push({
      user: merch.id,
      kind: "md_query",
      title: `${md.name} asked about ${q.o.code} · ${q.s.name}`,
      body: q.body,
      href: `/status?o=${q.o._id}`,
      read: q.day < -1,
      order: q.o._id,
      stageKey: q.s.key,
      fromName: md.name,
      isDemo: true,
      createdAt,
    });
    ctx.activity.push({
      kind: "email",
      action: "md_query",
      message: `${md.name} asked ${merch.name} about ${q.o.code} · ${q.s.name}`,
      actor: md.id,
      actorName: md.name,
      actorRole: md.role,
      order: q.o._id,
      stageKey: q.s.key,
      buyer: q.o.buyer,
      isDemo: true,
      createdAt,
    });
    return {
      kind: "md_query" as const,
      to: "",
      toName: merch.name,
      toUser: merch.id,
      cc: [],
      subject,
      body: q.body,
      status: "skipped" as const,
      error: "No email address (demo account)",
      order: q.o._id,
      stageKey: q.s.key,
      by: md.id,
      byName: md.name,
      isDemo: true,
      createdAt,
    };
  });

  /* ------------------------------------------------------------ insert */
  await User.insertMany(userDocs);
  await Buyer.insertMany(buyerDocs);
  await SampleOrder.insertMany(orders);
  await Conversation.create({
    _id: dmId,
    key: dmKey,
    kind: "direct",
    members: [md.id, merch1.id],
    lastMessageAt: dmDocs.at(-1)!.createdAt,
    lastMessagePreview: dmDocs.at(-1)!.text.slice(0, 140),
    isDemo: true,
  });
  await Message.insertMany([...messageDocs, ...dmDocs]);
  await Conversation.updateOne(
    { _id: room._id, $or: [{ lastMessageAt: null }, { lastMessageAt: { $lt: lastTeam.createdAt } }] },
    { $set: { lastMessageAt: lastTeam.createdAt, lastMessagePreview: messagePreview({ text: lastTeam.text, attachments: [] }).slice(0, 140) } },
  );
  // Read markers: the MD is up to date, the merchandisers have a few unread.
  const readUpTo: Array<{ who: Person; at: Date }> = [
    { who: md, at: lastTeam.createdAt },
    { who: merch1, at: messageDocs[7]!.createdAt },
    { who: merch2, at: messageDocs[9]!.createdAt },
    { who: merch3, at: messageDocs[5]!.createdAt },
  ];
  await ChatRead.insertMany(readUpTo.map((r) => ({ user: r.who.id, conversation: room._id, lastReadAt: r.at })));
  await Notification.insertMany(notifications);
  await EmailLog.insertMany(emailDocs);
  await Activity.insertMany(ctx.activity);

  return {
    users: userDocs.length,
    buyers: buyerDocs.length,
    orders: orders.length,
    messages: messageDocs.length + dmDocs.length,
    notifications: notifications.length,
    emails: emailDocs.length,
    activity: ctx.activity.length,
    legacy: 0,
  };
}
