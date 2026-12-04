import "server-only";
// Demo dataset for UK Textiles' Sample Tracker.
//
// loadDemoData() builds a realistic, internally consistent picture of a
// Tiruppur sample room: fictional buyers, orders/styles, samples moving
// through the live stage route (planned with planStages() and the current
// settings), dispatches, buyer feedback, bulk-conversion outcomes, costs,
// tailors and daily production. Every document carries `isDemo: true` and
// removeDemoData() deletes exactly those documents and nothing else.
//
// A seeded pseudo-random generator keeps the story stable: the same shape is
// produced on every load, positioned relative to the factory's "today".
import { Types } from "mongoose";
import type { CurrentUser } from "@/lib/dal";
import { connectDB } from "@/lib/db";
import {
  ATTENDANCE_META,
  FINAL_BY_DEFAULT,
  GARMENT_SAM,
  SAMPLE_TYPE_LABEL,
  type AppSettings,
  type Attendance,
  type CostCategory,
  type Currency,
  type DepartmentKey,
  type FeedbackOutcome,
  type GarmentTypeKey,
  type Priority,
  type SampleTypeKey,
  type SkillGrade,
} from "@/lib/domain";
import { addDays, addWorkingDays, dateToISO, diffDays, formatDate, formatMoney, formatMoneyCompact, formatNumber, isoToDate, nextWorkingDay, todayISO } from "@/lib/format";
import { Activity, type ActivityKind } from "@/lib/models/activity";
import { Buyer } from "@/lib/models/buyer";
import { Counter } from "@/lib/models/counter";
import { Order, type IOrderConversion } from "@/lib/models/order";
import { ProductionLog } from "@/lib/models/production-log";
import { Sample, type ISampleCost, type ISampleStage } from "@/lib/models/sample";
import { Tailor } from "@/lib/models/tailor";
import { User } from "@/lib/models/user";
import { planStages } from "@/lib/planning";
import { dayWage, standardRate } from "@/lib/production";
import { ROLE_INFO, type Role } from "@/lib/roles";
import { factoryInstant } from "@/lib/server/admin";
import { hashPassword } from "@/lib/server/auth";
import { getSettings, getStageTemplates, type StageTemplateDTO } from "@/lib/server/core";
import { nextOrderCode, nextSampleCode, nextTailorCode, refreshSampleState } from "@/lib/server/sample-ops";

/** One shared password for every demo account (shown on the Control Center while demo data exists). */
export const DEMO_PASSWORD = "Demo@1234";

const SEED = 0x5a3e2026;
const ORDER_COUNT = 140;
const HISTORY_DAYS = 150;
const PRODUCTION_DAYS = 45;
const LOCK_ID = "demo-data-lock";
const LOCK_TTL_MS = 5 * 60_000;

/* ================================================================ counts */

export type DemoCounts = {
  users: number;
  buyers: number;
  orders: number;
  samples: number;
  tailors: number;
  productionLogs: number;
  activity: number;
};

export const DEMO_COLLECTIONS: Array<{ key: keyof DemoCounts; label: string }> = [
  { key: "users", label: "Users" },
  { key: "buyers", label: "Buyers" },
  { key: "orders", label: "Orders" },
  { key: "samples", label: "Samples" },
  { key: "tailors", label: "Tailors" },
  { key: "productionLogs", label: "Production logs" },
  { key: "activity", label: "Activity entries" },
];

export async function demoCounts(): Promise<DemoCounts> {
  await connectDB();
  const q = { isDemo: true };
  const [users, buyers, orders, samples, tailors, productionLogs, activity] = await Promise.all([
    User.countDocuments(q),
    Buyer.countDocuments(q),
    Order.countDocuments(q),
    Sample.countDocuments(q),
    Tailor.countDocuments(q),
    ProductionLog.countDocuments(q),
    Activity.countDocuments(q),
  ]);
  return { users, buyers, orders, samples, tailors, productionLogs, activity };
}

export const totalDemo = (c: DemoCounts) => Object.values(c).reduce((s, n) => s + n, 0);

/** Demo accounts (usernames, never hashes) for the credentials panel. */
export async function listDemoAccounts(): Promise<Array<{ username: string; name: string; role: Role; active: boolean }>> {
  await connectDB();
  const docs = await User.find({ isDemo: true }).select("username name role active").sort({ username: 1 }).lean();
  return docs.map((u) => ({ username: u.username, name: u.name, role: u.role, active: u.active }));
}

/* ================================================================ removal */

/** Deletes every isDemo document in every collection, and nothing else. */
export async function removeDemoData(): Promise<DemoCounts> {
  await connectDB();
  const q = { isDemo: true };
  const [users, buyers, orders, samples, tailors, productionLogs, activity] = await Promise.all([
    User.deleteMany({ ...q, isSystemAdmin: { $ne: true } }),
    Buyer.deleteMany(q),
    Order.deleteMany(q),
    Sample.deleteMany(q),
    Tailor.deleteMany(q),
    ProductionLog.deleteMany(q),
    Activity.deleteMany(q),
  ]);
  return {
    users: users.deletedCount,
    buyers: buyers.deletedCount,
    orders: orders.deletedCount,
    samples: samples.deletedCount,
    tailors: tailors.deletedCount,
    productionLogs: productionLogs.deletedCount,
    activity: activity.deletedCount,
  };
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
  pickSome<T>(items: readonly T[], n: number): T[] {
    return this.shuffle([...items]).slice(0, Math.min(n, items.length));
  }
}

/* ================================================================ fixtures */

type DemoUserKey = "md" | "merch1" | "merch2" | "merch3" | "sampleroom" | "pattern" | "fabric" | "cutting" | "embellishment" | "qc" | "finishing" | "dispatch";

const DEMO_USERS: Array<{ key: DemoUserKey; username: string; name: string; role: Role; phone: string }> = [
  { key: "md", username: "demo.md", name: "Meera Raghavan", role: "md", phone: "+91 98430 11201" },
  { key: "merch1", username: "demo.merch1", name: "Arun Prakash", role: "merchandiser", phone: "+91 98430 11202" },
  { key: "merch2", username: "demo.merch2", name: "Divya Shankar", role: "merchandiser", phone: "+91 98430 11203" },
  { key: "merch3", username: "demo.merch3", name: "Gowtham Rajan", role: "merchandiser", phone: "+91 98430 11211" },
  { key: "sampleroom", username: "demo.sampleroom", name: "Selvam Murugan", role: "sample_manager", phone: "+91 98430 11204" },
  { key: "pattern", username: "demo.pattern", name: "Karthik Subramani", role: "pattern_master", phone: "+91 98430 11205" },
  { key: "fabric", username: "demo.fabric", name: "Lakshmi Narayanan", role: "fabric_coordinator", phone: "+91 98430 11206" },
  { key: "cutting", username: "demo.cutting", name: "Ravi Chandran", role: "cutting_master", phone: "+91 98430 11207" },
  { key: "embellishment", username: "demo.embellish", name: "Nandhini Kannan", role: "embellishment_coordinator", phone: "+91 98430 11212" },
  { key: "qc", username: "demo.qc", name: "Priya Venkatesh", role: "qc_inspector", phone: "+91 98430 11208" },
  { key: "finishing", username: "demo.finishing", name: "Senthil Kumar", role: "finishing_supervisor", phone: "+91 98430 11209" },
  { key: "dispatch", username: "demo.dispatch", name: "Anitha Balaji", role: "dispatch_coordinator", phone: "+91 98430 11210" },
];

type BuyerFixture = {
  name: string;
  code: string;
  prefix: string;
  country: string;
  currency: Currency;
  contact: string;
  email: string;
  phone: string;
  garments: GarmentTypeKey[];
  couriers: string[];
  notes: string;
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
    garments: ["tshirt", "polo", "sweatshirt", "hoodie", "joggers"],
    couriers: ["DHL Express", "DHL Express", "UPS"],
    notes: "High-street menswear and basics. Fit sessions on Tuesdays (UK time).",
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
    garments: ["kids_set", "tshirt", "nightwear", "dress", "leggings"],
    couriers: ["DHL Express", "FedEx"],
    notes: "Organic (GOTS) children's wear. Strict nickel-free trims and EN 14682 cord safety.",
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
    garments: ["hoodie", "sweatshirt", "joggers", "tshirt", "jacket"],
    couriers: ["FedEx", "UPS", "DHL Express"],
    notes: "Outdoor lifestyle fleece programme. Prefers brushed-back fleece above 300 GSM.",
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
    garments: ["dress", "tshirt", "tank", "nightwear", "polo"],
    couriers: ["DHL Express", "Aramex"],
    notes: "Womenswear jersey. Shade approvals under D65 only.",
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
    garments: ["tshirt", "shorts", "jacket", "leggings", "tank"],
    couriers: ["DHL Express", "Aramex"],
    notes: "Active outdoor range. Moisture-management finishes on performance styles.",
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
    garments: ["tshirt", "tank", "shorts", "polo", "sweatshirt"],
    couriers: ["FedEx", "UPS"],
    notes: "Value basics programme, multi-pack tees. Very price driven.",
  },
  {
    name: "Rhein Sportswear",
    code: "RHS",
    prefix: "RS",
    country: "Germany",
    currency: "EUR",
    contact: "Jonas Becker",
    email: "einkauf@rhein-sportswear.example",
    phone: "+49 221 555 0190",
    garments: ["leggings", "joggers", "tshirt", "hoodie", "shorts", "tank"],
    couriers: ["DHL Express", "UPS"],
    notes: "Athleisure. Requires Oeko-Tex certificates with every PP sample.",
  },
];

/** Approximate ₹ per unit of buyer currency for PO values. */
const FX: Record<Currency, number> = { USD: 84, EUR: 91, GBP: 106, INR: 1 };

const GARMENT_DETAIL: Record<GarmentTypeKey, { names: string[]; fabrics: Array<[string, number]>; sizes: string; price: [number, number] }> = {
  tshirt: { names: ["Crew Neck Tee", "Relaxed Fit Tee", "Organic Pocket Tee", "Boxy Graphic Tee"], fabrics: [["100% cotton single jersey", 180], ["Organic cotton single jersey", 160], ["Cotton/elastane jersey 95/5", 200]], sizes: "S-XXL", price: [3.2, 5.6] },
  polo: { names: ["Piqué Polo Shirt", "Tipped Collar Polo"], fabrics: [["100% cotton piqué", 220], ["Cotton/poly honeycomb piqué", 210]], sizes: "S-XXL", price: [6, 9] },
  tank: { names: ["Racerback Tank", "Ribbed Vest"], fabrics: [["Cotton 1x1 rib", 200], ["Modal jersey", 160]], sizes: "XS-XL", price: [2.4, 4] },
  sweatshirt: { names: ["Crew Neck Sweatshirt", "Raglan Sweatshirt"], fabrics: [["Cotton/poly brushed fleece 80/20", 300], ["Organic French terry", 280]], sizes: "S-XXL", price: [8, 12] },
  hoodie: { names: ["Pullover Hoodie", "Zip-Through Hoodie"], fabrics: [["Cotton/poly brushed fleece 80/20", 320], ["Organic loopback terry", 340]], sizes: "S-XXL", price: [10, 15] },
  joggers: { names: ["Cuffed Joggers", "Tapered Track Pants"], fabrics: [["100% cotton French terry", 280], ["Cotton/poly fleece", 300]], sizes: "S-XXL", price: [7, 11] },
  shorts: { names: ["Lounge Shorts", "Running Shorts"], fabrics: [["Cotton French terry", 260], ["Poly/elastane interlock", 180]], sizes: "S-XL", price: [4, 7] },
  leggings: { names: ["High-Rise Leggings", "Ankle Leggings"], fabrics: [["Cotton/elastane jersey 92/8", 220], ["Poly/elastane interlock 85/15", 240]], sizes: "XS-XL", price: [4.5, 8] },
  dress: { names: ["Jersey Midi Dress", "Tiered Sundress"], fabrics: [["Viscose/elastane jersey", 180], ["Cotton slub jersey", 160]], sizes: "XS-XL", price: [7, 12] },
  nightwear: { names: ["Pyjama Set", "Lounge Nightwear Set"], fabrics: [["Cotton interlock", 180], ["Modal jersey", 170]], sizes: "S-XL", price: [8, 13] },
  kids_set: { names: ["Kids Tee & Shorts Set", "Baby Romper Set", "Kids Pyjama Set"], fabrics: [["Organic cotton interlock", 180], ["Cotton single jersey", 160]], sizes: "2Y-10Y", price: [5, 8] },
  jacket: { names: ["Fleece Track Jacket", "Quilted Knit Jacket"], fabrics: [["Poly/cotton fleece", 320], ["Double knit interlock", 300]], sizes: "S-XXL", price: [14, 22] },
  other: { names: ["Knit Accessory Set"], fabrics: [["Cotton jersey", 180]], sizes: "One size", price: [3, 6] },
};

const COLOURS = ["Navy", "Heather Grey", "Optic White", "Black", "Sage Green", "Dusty Rose", "Ecru", "Cobalt Blue", "Burgundy", "Mustard", "Charcoal", "Sky Blue", "Coral", "Olive"];

const FLOWS: SampleTypeKey[][] = [
  ["proto", "fit", "pp"],
  ["proto", "size_set", "pp"],
  ["fit", "salesman"],
  ["proto", "fit", "salesman", "pp"],
  ["counter", "pp"],
  ["proto", "photo"],
  ["fit", "size_set", "pp"],
];

/**
 * Ordered so that any leading slice is a realistic grade mix: the team size is
 * derived from the sample workload (see build()). `efficiency` is the tailor's
 * natural pace on a fully loaded day.
 */
const TAILORS: Array<{ name: string; grade: SkillGrade; skill: string; wage: number; efficiency: number }> = [
  { name: "Muthulakshmi R", grade: "A", skill: "All-rounder", wage: 720, efficiency: 1.1 },
  { name: "Palanisamy V", grade: "B", skill: "Flatlock", wage: 650, efficiency: 0.92 },
  { name: "Gopal N", grade: "C", skill: "Singer / Lockstitch", wage: 580, efficiency: 0.74 },
  { name: "Saravanan K", grade: "A", skill: "Singer / Lockstitch", wage: 700, efficiency: 1.05 },
  { name: "Kavitha S", grade: "B", skill: "Singer / Lockstitch", wage: 640, efficiency: 0.88 },
  { name: "Manikandan P", grade: "B", skill: "Overlock", wage: 630, efficiency: 0.85 },
  { name: "Sumathi A", grade: "C", skill: "Flatlock", wage: 560, efficiency: 0.7 },
  { name: "Jeyanthi M", grade: "A", skill: "Overlock", wage: 690, efficiency: 1.0 },
  { name: "Revathi T", grade: "B", skill: "All-rounder", wage: 620, efficiency: 0.86 },
  { name: "Velmurugan D", grade: "C", skill: "Overlock", wage: 550, efficiency: 0.66 },
];

const HOLD_REASONS: Record<DepartmentKey, string[]> = {
  merchandising: ["Waiting for the buyer's updated tech pack", "Trims card not yet approved by the buyer"],
  pattern: ["Buyer's revised measurement chart awaited"],
  fabric: ["Lab dip re-submitted, awaiting buyer shade approval", "Yarn lot delayed at the spinning mill", "Dyeing house backlog, slot confirmed for next week"],
  cutting: ["Shrinkage out of tolerance, fabric sent for re-compacting"],
  embellishment: ["Print strike-off awaiting buyer approval", "Embroidery artwork being re-punched"],
  stitching: ["Main labels and care labels not received", "Zip trims not received from supplier"],
  quality: ["Measurement deviation, garment sent back for correction"],
  finishing: ["Hangtags awaited from the buyer's nominated supplier"],
  dispatch: ["Awaiting the buyer's courier account number", "Courier pickup rescheduled"],
};

const LATE_REMARKS: Record<DepartmentKey, string[]> = {
  merchandising: ["Tech pack queries took two rounds with the buyer"],
  pattern: ["Pattern corrected after spec review", "Grading re-done for the size set"],
  fabric: ["Dyeing house backlog", "Lab dip re-done for shade match", "Knitting machine changeover delayed the lot"],
  cutting: ["Fabric reached late from compacting"],
  embellishment: ["Screen re-made after colour separation issue"],
  stitching: ["Tailor on leave, work reassigned", "Rework on neck rib attachment"],
  quality: ["Re-check after measurement deviation"],
  finishing: ["Waited for polybags"],
  dispatch: ["Courier cut-off missed"],
};

const FEEDBACK_COMMENTS: Record<FeedbackOutcome, string[]> = {
  approved: [
    "Fit and measurements approved. Proceed to the next sample.",
    "Colour and hand-feel approved. Maintain the same GSM in bulk.",
    "Approved with a minor comment: tighten the neck rib by 0.5 cm in bulk.",
    "Approved. Print placement and colours are spot on.",
    "Approved. Please send Oeko-Tex test report with bulk.",
  ],
  revision: [
    "Body length +2 cm and sleeve opening −1 cm, please resubmit.",
    "Shade is slightly yellow against the standard. Re-dye and resubmit.",
    "Neck rib too loose. Correct and send the next round.",
    "Print colours look dull. Revise the strike-off.",
    "Side seam twisting after wash. Check compacting and resubmit.",
  ],
  rejected: ["Hand-feel not acceptable for the price point, style dropped.", "Buyer has dropped this style from the range."],
};

const LOST_REASONS = [
  "Buyer placed the style with a Bangladesh vendor on price",
  "Style dropped in the buyer's range review",
  "Target FOB not achievable after final costing",
  "Buyer moved the programme to a cheaper fabric quality",
];

/* ================================================================ helpers */

const isOff = (d: Date, off: number) => off >= 0 && off <= 6 && d.getUTCDay() === off;

function shiftWorking(d: Date, n: number, off: number): Date {
  if (n > 0) return addWorkingDays(d, n, off);
  let cur = d;
  let left = -n;
  while (left > 0) {
    cur = addDays(cur, -1);
    if (!isOff(cur, off)) left--;
  }
  return cur;
}

const before = (a: Date, b: Date) => a.getTime() < b.getTime();
const roundTo = (v: number, step: number) => Math.round(v / step) * step;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function sampleLabel(code: string, type: SampleTypeKey, round: number) {
  return `${code} (${SAMPLE_TYPE_LABEL[type]}${round > 1 ? ` R${round}` : ""})`;
}

function seasonFor(d: Date): string {
  const m = d.getUTCMonth() + 1;
  const y = d.getUTCFullYear();
  if (m >= 4 && m <= 9) return `SS${String((y + 1) % 100).padStart(2, "0")}`;
  return `AW${String((m >= 10 ? y + 1 : y) % 100).padStart(2, "0")}`;
}

function awbFor(rng: Rand, courier: string): string {
  switch (courier) {
    case "DHL Express":
      return rng.digits(10);
    case "FedEx":
      return rng.digits(12);
    case "UPS": {
      const chars = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789";
      let s = "1Z";
      for (let i = 0; i < 16; i++) s += chars[rng.int(0, chars.length - 1)];
      return s;
    }
    default:
      return rng.digits(11);
  }
}

function quantityFor(rng: Rand, type: SampleTypeKey): number {
  switch (type) {
    case "proto":
    case "counter":
      return rng.int(1, 2);
    case "fit":
      return rng.int(2, 4);
    case "size_set":
      return rng.pick([4, 5, 8, 10]); // every size, sometimes in two colours
    case "salesman":
      return rng.pick([24, 36, 48, 60]); // per colourway for the buyer's sales team
    case "photo":
      return rng.int(4, 8);
    case "pp":
      return rng.int(3, 6);
    default:
      return 2;
  }
}

function sizesFor(type: SampleTypeKey, garment: GarmentTypeKey): string {
  const kids = garment === "kids_set";
  if (type === "size_set") return kids ? "2Y, 4Y, 6Y, 8Y, 10Y" : "S, M, L, XL";
  if (type === "salesman") return kids ? "4Y, 6Y" : "S, M, L";
  if (type === "pp") return kids ? "4Y, 8Y" : "M, L";
  return kids ? "6Y" : "M";
}

/* ================================================================ simulation types */

type Person = { id: Types.ObjectId; name: string; role: Role };

type SimStage = Omit<ISampleStage, "_id">;

type SimSample = {
  _id: Types.ObjectId;
  code: string;
  type: SampleTypeKey;
  round: number;
  isFinal: boolean;
  quantity: number;
  sizes: string;
  color: string;
  priority: Priority;
  plannedStart: Date;
  requiredBy: Date;
  stages: SimStage[];
  costs: ISampleCost[];
  chargesRecovered: number;
  dispatch: { date: Date; courier: string; awb: string; pieces: number } | null;
  feedback: { outcome: FeedbackOutcome; date: Date; comments: string; byName: string } | null;
  notes?: string;
  createdAt: Date;
  /** Days the stitching stage was worked on (production lines may reference it). */
  stitchFrom: Date | null;
  stitchTo: Date | null;
};

type SimOrder = {
  _id: Types.ObjectId;
  code: string;
  buyerIdx: number;
  enquiry: Date;
  garment: GarmentTypeKey;
  styleNo: string;
  styleName: string;
  fabricName: string;
  gsm: number;
  colors: string[];
  season: string;
  expectedQty: number;
  targetPrice: number;
  priority: Priority;
  merch: Person;
  flow: SampleTypeKey[];
  print: boolean;
  embroidery: boolean;
  yarn: boolean;
  notes?: string;
  samples: SimSample[];
  conversion: IOrderConversion;
};

type Ctx = {
  rng: Rand;
  today: Date;
  now: Date;
  off: number;
  settings: AppSettings;
  templates: StageTemplateDTO[];
  people: Record<DemoUserKey, Person>;
};

/** Timestamp on a factory day at a local hour, never later than now. */
function at(ctx: Ctx, day: Date, hours: number): Date {
  const t = factoryInstant(day, hours);
  return t.getTime() > ctx.now.getTime() ? new Date(ctx.now.getTime() - 60_000 * (5 + Math.floor(ctx.rng.float() * 50))) : t;
}

function ownerFor(ctx: Ctx, dept: DepartmentKey, merch: Person): Person {
  switch (dept) {
    case "pattern":
      return ctx.people.pattern;
    case "fabric":
      return ctx.people.fabric;
    case "cutting":
      return ctx.people.cutting;
    case "embellishment":
      return ctx.people.embellishment;
    case "stitching":
      return ctx.people.sampleroom;
    case "quality":
      return ctx.people.qc;
    case "finishing":
      return ctx.people.finishing;
    case "dispatch":
      return ctx.people.dispatch;
    default:
      return merch;
  }
}

function stampStage(ctx: Ctx, st: SimStage, who: Person, day: Date) {
  st.updatedBy = who.id;
  st.updatedByName = who.name;
  st.updatedAt = at(ctx, day, 10 + ctx.rng.float() * 8);
}

function drawOutcome(rng: Rand, round: number, isFinal: boolean): FeedbackOutcome {
  const r = rng.float();
  if (round >= 3) return r < 0.96 ? "approved" : "rejected";
  const reject = 0.04;
  const revision = round >= 2 ? 0.12 : isFinal ? 0.15 : 0.33;
  if (r < reject) return "rejected";
  if (r < reject + revision) return "revision";
  return "approved";
}

/* ================================================================ sample simulation */

function simulateSample(ctx: Ctx, order: SimOrder, type: SampleTypeKey, round: number, start: Date, first: boolean, buyer: BuyerFixture): SimSample {
  const { rng, today, off, settings } = ctx;
  const isFinal = FINAL_BY_DEFAULT.includes(type);
  const fabricFromStock = !first && rng.chance(0.45);

  // Stage route exactly as the planner builds it: required stages + chosen optional ones.
  const route = ctx.templates
    .filter((t) => {
      if (!t.optional) return true;
      switch (t.key) {
        case "yarn":
          return first && order.yarn;
        case "printing":
          return order.print;
        case "embroidery":
          return order.embroidery;
        case "knitting":
        case "dyeing":
        case "compacting":
          return t.defaultOn && !fabricFromStock;
        default:
          return t.defaultOn;
      }
    })
    .map((t) => ({ key: t.key, name: t.name, department: t.department, days: t.key === "feedback" ? settings.feedbackDays : t.days }));

  const planned = planStages(route, start, off);
  const stages: SimStage[] = planned.map((p) => ({ ...p, actualStart: null, actualEnd: null, status: "pending" }));

  // Walk the route: each stage finishes around its plan (mostly on time, some late, a few early).
  let lag = 0;
  let prevEnd: Date | null = null;
  let dispatchDate: Date | null = null;
  for (const st of stages) {
    if (st.key === "feedback") break;
    const spanDays = diffDays(st.plannedStart, st.plannedEnd) + 1;
    const r = rng.float();
    let own = r < 0.72 ? 0 : r < 0.82 ? -1 : r < 0.92 ? 1 : r < 0.97 ? 2 : r < 0.99 ? 3 : 4;
    if (own < 0 && spanDays < 2) own = 0;
    if (lag > 0 && rng.chance(0.65)) lag = Math.max(0, lag - rng.int(1, lag));
    if (lag < 0 && rng.chance(0.6)) lag = 0;

    let aStart = shiftWorking(st.plannedStart, lag, off);
    if (prevEnd && before(aStart, prevEnd)) aStart = prevEnd;
    let aEnd = shiftWorking(st.plannedEnd, lag + own, off);
    if (before(aEnd, aStart)) aEnd = aStart;
    lag += own;

    if (before(today, aStart)) break; // not started yet: this and later stages stay pending

    const owner = ownerFor(ctx, st.department, order.merch);
    const stuck = before(aEnd, today) && diffDays(aEnd, today) <= 4 && diffDays(st.plannedEnd, today) >= 1 && rng.chance(0.22);
    if (before(aEnd, today) && !stuck) {
      st.status = "completed";
      st.actualStart = aStart;
      st.actualEnd = aEnd;
      if (diffDays(st.plannedEnd, aEnd) >= 2) st.remarks = rng.pick(LATE_REMARKS[st.department]);
      stampStage(ctx, st, owner, aEnd);
      prevEnd = aEnd;
      if (st.key === "dispatch") dispatchDate = aEnd;
      continue;
    }

    // The open stage the sample is sitting at today.
    st.actualStart = aStart;
    st.status = "in_progress";
    if (rng.chance(0.16)) {
      st.status = "on_hold";
      st.holdReason = rng.pick(HOLD_REASONS[st.department]);
    }
    stampStage(ctx, st, owner, aStart);
    break;
  }

  // Dispatch → buyer feedback (feedback wait re-baselined from the real dispatch date).
  let dispatch: SimSample["dispatch"] = null;
  let feedback: SimSample["feedback"] = null;
  if (dispatchDate) {
    const courier = rng.chance(0.06) ? "Blue Dart" : rng.pick(buyer.couriers);
    dispatch = { date: dispatchDate, courier, awb: awbFor(rng, courier), pieces: 0 }; // pieces set once quantity is drawn
    const fb = stages.find((s) => s.key === "feedback");
    if (fb) {
      fb.plannedStart = dispatchDate;
      fb.plannedEnd = addDays(dispatchDate, settings.feedbackDays);
      fb.actualStart = dispatchDate;
      fb.status = "in_progress";
      const fbDate = nextWorkingDay(addDays(dispatchDate, rng.int(5, 13)), off);
      if (before(fbDate, today)) {
        const outcome = drawOutcome(rng, round, isFinal);
        const comments = rng.pick(FEEDBACK_COMMENTS[outcome]);
        fb.status = "completed";
        fb.actualEnd = fbDate;
        fb.remarks = comments;
        stampStage(ctx, fb, order.merch, fbDate);
        feedback = { outcome, date: fbDate, comments, byName: order.merch.name };
      }
    }
  }

  const quantity = quantityFor(rng, type);
  if (dispatch) dispatch.pieces = quantity;
  const dispatchPlan = stages.find((s) => s.key === "dispatch")?.plannedEnd ?? stages[stages.length - 1]!.plannedEnd;

  // Material costs follow the stages that actually happened.
  const costs: ISampleCost[] = [];
  const done = (key: string) => stages.find((s) => s.key === key && s.status === "completed");
  const heavy = clamp(GARMENT_SAM[order.garment] / 14, 0.8, 2.5);
  const cost = (category: CostCategory, amount: number, note: string, date: Date) =>
    costs.push({ category, amount: roundTo(amount, 10), note, date, by: order.merch.id, byName: order.merch.name });
  const fabricDone = done("compacting") ?? done("dyeing") ?? done("knitting");
  if (fabricDone?.actualEnd) cost("fabric", rng.int(600, 1400) + quantity * rng.int(60, 140) * heavy, `${order.fabricName} · sample lot`, fabricDone.actualEnd);
  else if (done("cutting")?.actualEnd) cost("fabric", rng.int(150, 400) + quantity * rng.int(40, 90) * heavy, "Fabric issued from stock", done("cutting")!.actualEnd!);
  if (done("dyeing")?.actualEnd) cost("dyeing", rng.int(450, 1200), "Lab dip + sample lot dyeing", done("dyeing")!.actualEnd!);
  const stitch = stages.find((s) => s.key === "stitching" && s.actualStart);
  if (stitch?.actualStart) {
    const zip = order.garment === "jacket" || order.garment === "hoodie";
    cost("trims", rng.int(80, 250) + quantity * rng.int(15, 45) + (zip ? 120 : 0), zip ? "Labels, zips, drawcords, threads" : "Labels, tapes, threads", stitch.actualStart);
  }
  if (done("printing")?.actualEnd) cost("printing", rng.int(600, 1600), "Screens + strike-off", done("printing")!.actualEnd!);
  if (done("embroidery")?.actualEnd) cost("embroidery", rng.int(700, 1800), "Punching + sample embroidery", done("embroidery")!.actualEnd!);
  if (dispatch) {
    const domestic = dispatch.courier === "Blue Dart";
    cost("courier", domestic ? rng.int(250, 450) : Math.min(9000, rng.int(2200, 3600) + quantity * 60), domestic ? "To buyer's liaison office, Bengaluru" : `${dispatch.courier} to ${buyer.country}`, dispatch.date);
  }

  const chargesRecovered = !dispatch ? 0 : type === "salesman" ? quantity * rng.int(200, 350) : type === "photo" && rng.chance(0.5) ? quantity * 150 : 0;

  const stitchStage = stages.find((s) => s.key === "stitching");
  const stitchFrom = stitchStage?.actualStart ?? null;
  const stitchTo = stitchStage?.status === "completed" ? (stitchStage.actualEnd ?? null) : stitchFrom ? today : null;

  const created = shiftWorking(start, -1, off);
  return {
    _id: new Types.ObjectId(),
    code: "",
    type,
    round,
    isFinal,
    quantity,
    sizes: sizesFor(type, order.garment),
    color: order.colors[(round - 1) % order.colors.length] ?? order.colors[0]!,
    priority: type === "salesman" && rng.chance(0.5) ? "urgent" : order.priority,
    plannedStart: planned[0]!.plannedStart,
    requiredBy: addDays(dispatchPlan, rng.int(0, 3)),
    stages,
    costs,
    chargesRecovered,
    dispatch,
    feedback,
    notes: round > 1 ? "Revision round: buyer comments from the previous round applied." : undefined,
    createdAt: at(ctx, before(created, order.enquiry) ? order.enquiry : created, 15 + rng.float() * 3),
    stitchFrom,
    stitchTo,
  };
}

function simulateOrder(ctx: Ctx, order: SimOrder, buyer: BuyerFixture) {
  const { rng, today, off } = ctx;
  let cursor = addDays(order.enquiry, rng.int(1, 3));
  let step = 0;
  let round = 1;
  let first = true;
  while (step < order.flow.length) {
    const start = nextWorkingDay(cursor, off);
    if (diffDays(today, start) > 4) break; // not planned yet
    const sample = simulateSample(ctx, order, order.flow[step]!, round, start, first, buyer);
    order.samples.push(sample);
    first = false;
    if (!sample.feedback || sample.feedback.outcome === "rejected") break;
    if (sample.feedback.outcome === "revision") round += 1;
    else {
      step += 1;
      round = 1;
    }
    cursor = addDays(sample.feedback.date, rng.int(1, 3));
  }
}

/* ================================================================ conversion */

type Bucket = "converted_on_time" | "converted_late" | "overdue" | "lost" | "in_window";
const AFTER_WINDOW: Bucket[] = ["converted_on_time", "overdue", "converted_late", "converted_on_time", "lost", "overdue", "converted_late"];
const IN_WINDOW: Bucket[] = ["in_window", "converted_on_time", "in_window", "lost", "in_window", "converted_on_time"];

function decideConversion(ctx: Ctx, order: SimOrder, buyer: BuyerFixture, counters: { after: number; inWindow: number }) {
  const { rng, today, settings } = ctx;
  const window = settings.conversionWindowDays;
  const conv: IOrderConversion = { status: "open" };
  const finals = order.samples.filter((s) => s.isFinal && s.dispatch);
  const final = finals[finals.length - 1];
  if (final?.dispatch) {
    conv.finalSubmittedAt = final.dispatch.date;
    conv.finalSample = final._id;
    conv.dueAt = addDays(final.dispatch.date, window);
  }

  const rejected = order.samples.find((s) => s.feedback?.outcome === "rejected");
  if (rejected?.feedback) {
    conv.status = "lost";
    conv.lostReason = rejected.isFinal ? "Buyer rejected the final sample" : `Buyer dropped the style after the ${SAMPLE_TYPE_LABEL[rejected.type].toLowerCase()} sample`;
    conv.decidedAt = rejected.feedback.date;
    order.conversion = conv;
    return;
  }
  if (!final?.dispatch) {
    order.conversion = conv;
    return;
  }

  const sent = final.dispatch.date;
  const elapsed = diffDays(sent, today);
  const approvedAt = final.feedback?.outcome === "approved" ? final.feedback.date : null;
  const approvedOffset = approvedAt ? diffDays(sent, approvedAt) : null;
  let bucket: Bucket = elapsed > window ? AFTER_WINDOW[counters.after++ % AFTER_WINDOW.length]! : IN_WINDOW[counters.inWindow++ % IN_WINDOW.length]!;

  if ((bucket === "converted_on_time" || bucket === "converted_late") && approvedOffset === null) bucket = elapsed > window ? "overdue" : "in_window";

  let poDays: number | null = null;
  if (bucket === "converted_on_time") {
    const lo = Math.max(10, approvedOffset! + 2);
    const hi = Math.min(window, elapsed);
    if (lo <= hi) poDays = rng.int(lo, hi);
    else bucket = elapsed > window ? "converted_late" : "in_window";
  }
  if (bucket === "converted_late") {
    const lo = Math.max(window + 2, (approvedOffset ?? 0) + 2);
    const hi = Math.min(elapsed, window + 30);
    if (lo <= hi) poDays = rng.int(lo, hi);
    else bucket = "overdue";
  }
  if (bucket === "lost" && elapsed < 14) bucket = "in_window";

  if (poDays !== null) {
    const poDate = addDays(sent, poDays);
    const poQty = clamp(roundTo(order.expectedQty * (0.6 + rng.float() * 0.7), 50), 1500, 12000);
    const price = order.targetPrice * (0.95 + rng.float() * 0.1);
    conv.status = "converted";
    conv.poNumber = `PO-${buyer.code}-${rng.int(24000, 98999)}`;
    conv.poDate = poDate;
    conv.poQty = poQty;
    conv.poValueInr = roundTo(poQty * price * FX[buyer.currency], 100);
    conv.decidedAt = poDate;
    conv.remarks = rng.pick(["Bulk ex-factory in 75 days", "Split shipment: 60% by sea, 40% by air", "Fabric booking released on PO receipt", "Repeat expected for the next drop"]);
  } else if (bucket === "lost") {
    conv.status = "lost";
    conv.lostReason = rng.pick(LOST_REASONS);
    const hi = Math.min(elapsed, 70);
    conv.decidedAt = addDays(sent, rng.int(Math.min(hi, Math.max(10, (approvedOffset ?? 0) + 3)), hi));
  } else if (bucket === "overdue") {
    conv.remarks = rng.pick(["Buyer says the range review is still pending", "Chasing the buyer for the PO every week", "Buyer awaiting their retail customer's confirmation"]);
  }
  order.conversion = conv;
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
  if (totalDemo(await demoCounts()) > 0) return { ok: false, message: "Demo data is already loaded. Remove it first to load a fresh copy." };
  if (!(await acquireLock())) return { ok: false, message: "Demo data is already being loaded. Please wait a moment." };

  try {
    const [settings, templates] = await Promise.all([getSettings(), getStageTemplates()]);
    if (!templates.some((t) => t.key === "dispatch") || !templates.some((t) => t.key === "feedback")) {
      return { ok: false, message: "The workflow needs its Courier Dispatch and Buyer Feedback stages. Check Workflow Stages." };
    }
    const counts = await build(actor, settings, templates);
    return { ok: true, counts };
  } catch (error) {
    console.error("[demo] load failed, rolling back", error);
    await removeDemoData().catch((e) => console.error("[demo] rollback failed", e));
    return { ok: false, message: "Loading demo data failed and was rolled back. Check the server log and try again." };
  } finally {
    await releaseLock();
  }
}

async function build(actor: Pick<CurrentUser, "id" | "name" | "role">, settings: AppSettings, templates: StageTemplateDTO[]): Promise<DemoCounts> {
  const rng = new Rand(SEED);
  const today = isoToDate(todayISO())!;
  const now = new Date();
  const off = settings.weeklyOff;
  const historyStart = addDays(today, -(HISTORY_DAYS + 12));

  /* ------------------------------------------------------------ users */
  const taken = new Set(
    (await User.find({ username: { $in: DEMO_USERS.map((u) => u.username) } }).select("username").lean()).map((u) => u.username),
  );
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const people = {} as Record<DemoUserKey, Person>;
  const ctx: Ctx = { rng, today, now, off, settings, templates, people };
  const userDocs = DEMO_USERS.map((u, i) => {
    let username = u.username;
    for (let n = 2; taken.has(username); n++) username = `${u.username}${n}`;
    const _id = new Types.ObjectId();
    people[u.key] = { id: _id, name: u.name, role: u.role };
    const recent = addDays(today, -(i % 4));
    return {
      _id,
      name: u.name,
      username,
      passwordHash,
      role: u.role,
      phone: u.phone,
      email: `${username}@uktextiles.example`,
      active: true,
      isSystemAdmin: false,
      lastLoginAt: at(ctx, recent, 9 + (i % 5) * 0.4),
      isDemo: true,
      createdAt: factoryInstant(historyStart, 11 + i * 0.1),
    };
  });

  /* ------------------------------------------------------------ buyers */
  const existingCodes = new Set((await Buyer.find().select("code").lean()).map((b) => b.code));
  const buyerIds = DEMO_BUYERS.map(() => new Types.ObjectId());
  const buyerCodes = DEMO_BUYERS.map((b) => {
    let code = b.code;
    for (let n = 1; existingCodes.has(code) && n < 100; n++) code = `${b.code.slice(0, 8 - String(n).length)}${n}`;
    existingCodes.add(code);
    return code;
  });
  const buyerByIdx = DEMO_BUYERS.map((b, i) => ({ ...b, code: buyerCodes[i]! }));
  const merchFor = (buyerIdx: number) => [people.merch1, people.merch2, people.merch3][buyerIdx % 3]!;

  /* ------------------------------------------------------------ orders */
  const buyerSlots = rng.shuffle(Array.from({ length: ORDER_COUNT }, (_, i) => i % DEMO_BUYERS.length));
  const styleCounter = new Map<number, number>();
  const orders: SimOrder[] = [];
  for (let i = 0; i < ORDER_COUNT; i++) {
    const buyerIdx = buyerSlots[i]!;
    const buyer = buyerByIdx[buyerIdx]!;
    const daysAgo = clamp(Math.round(HISTORY_DAYS - (i * (HISTORY_DAYS - 4)) / (ORDER_COUNT - 1)) + rng.int(-2, 2), 3, HISTORY_DAYS + 2);
    const enquiry = nextWorkingDay(addDays(today, -daysAgo), off);
    const garment = rng.pick(buyer.garments);
    const detail = GARMENT_DETAIL[garment];
    const [fabricBase, gsm] = rng.pick(detail.fabrics);
    const season = seasonFor(enquiry);
    const n = (styleCounter.get(buyerIdx) ?? 0) + 1;
    styleCounter.set(buyerIdx, n);
    const gender = garment === "dress" || garment === "leggings" ? "Women's " : garment === "kids_set" ? "" : rng.pick(["Men's ", "Women's ", "Unisex "]);
    orders.push({
      _id: new Types.ObjectId(),
      code: "",
      buyerIdx,
      enquiry,
      garment,
      styleNo: `${buyer.prefix}-${season}-${String(n * 7 + rng.int(1, 6) + 100).padStart(3, "0")}`,
      styleName: `${gender}${rng.pick(detail.names)}`,
      fabricName: `${fabricBase} ${gsm} GSM`,
      gsm,
      colors: rng.pickSome(COLOURS, rng.int(2, 3)),
      season,
      expectedQty: roundTo(rng.int(1500, 12000), 500),
      targetPrice: Math.round((detail.price[0] + rng.float() * (detail.price[1] - detail.price[0])) * 100) / 100,
      priority: rng.weighted<Priority>([
        ["normal", 60],
        ["high", 25],
        ["urgent", 8],
        ["low", 7],
      ]),
      merch: merchFor(buyerIdx),
      flow: rng.pick(FLOWS),
      print: ["tshirt", "kids_set", "sweatshirt", "hoodie", "nightwear"].includes(garment) && rng.chance(0.45),
      embroidery: ["polo", "sweatshirt", "hoodie", "jacket", "kids_set"].includes(garment) && rng.chance(0.3),
      yarn: rng.chance(0.15),
      notes: rng.chance(0.4) ? rng.pick(["Buyer wants GOTS certification on bulk.", "Target price is tight; keep trims basic.", "Matching swatch card couriered by the buyer.", "Buyer visiting Tiruppur during the fit stage."]) : undefined,
      samples: [],
      conversion: { status: "open" },
    });
  }
  orders.sort((a, b) => a.enquiry.getTime() - b.enquiry.getTime());

  for (const order of orders) simulateOrder(ctx, order, buyerByIdx[order.buyerIdx]!);
  const counters = { after: 0, inWindow: 0 };
  for (const order of orders) decideConversion(ctx, order, buyerByIdx[order.buyerIdx]!, counters);

  /* ------------------------------------------------------------ codes (chronological) */
  const allSamples = orders.flatMap((o) => o.samples.map((s) => ({ s, o })));
  allSamples.sort((a, b) => a.s.createdAt.getTime() - b.s.createdAt.getTime());

  /* ------------------------------------------------------------ stitching workload */
  // Pieces are produced only for samples that were actually at stitching, spread
  // over their stitching days, so logged pieces never exceed a sample's quantity.
  type Work = { sample: Types.ObjectId; pieces: number; sam: number };
  const prodStart = addDays(today, -(PRODUCTION_DAYS - 1));
  const workDays: Date[] = [];
  for (let d = prodStart; !before(today, d); d = addDays(d, 1)) if (!isOff(d, off)) workDays.push(d);
  const demand = new Map<string, Work[]>();
  let demandMinutes = 0;
  for (const { s, o } of allSamples) {
    if (!s.stitchFrom) continue;
    const finished = s.stages.find((x) => x.key === "stitching")?.status === "completed";
    const total = finished ? s.quantity : Math.max(1, Math.floor(s.quantity * 0.6));
    const end = s.stitchTo ?? today;
    const window: Date[] = [];
    for (let d = s.stitchFrom; !before(end, d); d = addDays(d, 1)) if (!isOff(d, off)) window.push(d);
    if (!window.length) window.push(s.stitchFrom);
    const sam = GARMENT_SAM[o.garment] ?? GARMENT_SAM.other;
    window.forEach((d, i) => {
      const pieces = Math.floor(total / window.length) + (i < total % window.length ? 1 : 0);
      if (pieces <= 0 || before(d, prodStart) || before(today, d)) return;
      const k = dateToISO(d);
      demand.set(k, [...(demand.get(k) ?? []), { sample: s._id, pieces, sam }]);
      demandMinutes += pieces * sam;
    });
  }
  // Team sized so a typical day keeps tailors ~90% busy (after ~6% absence).
  const shiftMinutes = settings.workdayHours * 60;
  const team = TAILORS.slice(0, clamp(Math.round(demandMinutes / Math.max(1, workDays.length * shiftMinutes * 0.9 * 0.94)), 3, TAILORS.length));

  const [orderCodes, sampleCodes, tailorCodes] = await Promise.all([
    Promise.all(orders.map(() => nextOrderCode())),
    Promise.all(allSamples.map(() => nextSampleCode())),
    Promise.all(team.map(() => nextTailorCode())),
  ]);
  orderCodes.sort();
  sampleCodes.sort();
  tailorCodes.sort();
  orders.forEach((o, i) => {
    o.code = orderCodes[i]!;
  });
  allSamples.forEach(({ s }, i) => {
    s.code = sampleCodes[i]!;
  });

  /* ------------------------------------------------------------ documents */
  const firstEnquiry = new Map<number, Date>();
  for (const o of orders) if (!firstEnquiry.has(o.buyerIdx)) firstEnquiry.set(o.buyerIdx, o.enquiry);
  const buyerDocs = buyerByIdx.map((b, i) => ({
    _id: buyerIds[i]!,
    name: b.name,
    code: b.code,
    country: b.country,
    contactPerson: b.contact,
    email: b.email,
    phone: b.phone,
    currency: b.currency,
    colorIndex: i,
    notes: b.notes,
    active: true,
    isDemo: true,
    createdBy: merchFor(i).id,
    createdAt: at(ctx, addDays(firstEnquiry.get(i) ?? historyStart, -rng.int(2, 10)), 11 + rng.float() * 5),
  }));

  const orderDocs = orders.map((o) => {
    const buyer = buyerByIdx[o.buyerIdx]!;
    return {
      _id: o._id,
      code: o.code,
      buyer: buyerIds[o.buyerIdx]!,
      styleNo: o.styleNo,
      styleName: o.styleName,
      garmentType: o.garment,
      fabric: o.fabricName,
      gsm: o.gsm,
      colors: o.colors,
      sizeRange: GARMENT_DETAIL[o.garment].sizes,
      season: o.season,
      expectedQty: o.expectedQty,
      targetPrice: o.targetPrice,
      currency: buyer.currency,
      priority: o.priority,
      enquiryDate: o.enquiry,
      merchandiser: o.merch.id,
      notes: o.notes,
      cancelled: false,
      conversion: o.conversion,
      isDemo: true,
      createdBy: o.merch.id,
      createdAt: at(ctx, o.enquiry, 10 + rng.float() * 6),
    };
  });

  const sampleDocs = allSamples.map(({ s, o }) => {
    const sam = GARMENT_SAM[o.garment] ?? GARMENT_SAM.other;
    const doc = new Sample({
      _id: s._id,
      code: s.code,
      order: o._id,
      buyer: buyerIds[o.buyerIdx]!,
      type: s.type,
      round: s.round,
      isFinal: s.isFinal,
      quantity: s.quantity,
      sizes: s.sizes,
      color: s.color,
      priority: s.priority,
      requiredBy: s.requiredBy,
      plannedStart: s.plannedStart,
      stages: s.stages,
      status: "planned",
      sam,
      stitchRate: standardRate(sam, settings.costPerMinute),
      costs: s.costs,
      chargesRecovered: s.chargesRecovered,
      dispatch: s.dispatch ?? undefined,
      feedback: s.feedback ?? undefined,
      merchandiser: o.merch.id,
      notes: s.notes,
      isDemo: true,
      createdBy: o.merch.id,
      createdAt: s.createdAt,
    });
    refreshSampleState(doc);
    return doc;
  });

  const tailorIds = team.map(() => new Types.ObjectId());
  const tailorDocs = team.map((t, i) => ({
    _id: tailorIds[i]!,
    code: tailorCodes[i]!,
    name: t.name,
    phone: `+91 9${rng.digits(4)} ${rng.digits(5)}`,
    grade: t.grade,
    skill: t.skill,
    dailyWage: t.wage,
    joinedOn: addDays(today, -rng.int(400, 3200)),
    active: true,
    isDemo: true,
    createdAt: factoryInstant(historyStart, 12 + i * 0.1),
  }));

  /* ------------------------------------------------------------ production */
  // Each working day the in-charge hands the day's stitching work to the tailors
  // present, least-loaded first (weighted by each tailor's pace). Work that does
  // not fit carries over to the next working day; quiet days leave idle time.
  const logDocs: Array<Record<string, unknown>> = [];
  const productionDays: Array<{ day: Date; tailors: number; pieces: number }> = [];
  let backlog: Work[] = [];
  for (const day of workDays) {
    const queue = [...backlog, ...(demand.get(dateToISO(day)) ?? [])].sort((x, y) => y.pieces * y.sam - x.pieces * x.sam);
    backlog = [];
    const crew = team.map((t, ti) => {
      const attendance: Attendance = rng.weighted<Attendance>([
        ["present", 88],
        ["half_day", 6],
        ["absent", 6],
      ]);
      const factor = ATTENDANCE_META[attendance].factor;
      const absent = attendance === "absent";
      const overtimeHours = attendance === "present" && queue.length > 0 && rng.chance(0.12) ? rng.int(1, 2) : 0;
      const available = absent ? 0 : (settings.workdayHours * factor + overtimeHours) * 60;
      const pace = clamp(t.efficiency + (rng.float() - 0.5) * 0.16, 0.5, 1.2);
      return { t, ti, attendance, factor, absent, overtimeHours, capacity: available * pace, used: 0, lines: new Map<string, Work>() };
    });
    for (const job of queue) {
      let left = job.pieces;
      while (left > 0) {
        let best: (typeof crew)[number] | null = null;
        let bestLoad = Infinity;
        for (const c of crew) {
          if (c.capacity <= 0) continue;
          const load = (c.used + job.sam) / c.capacity;
          if (load < bestLoad) {
            bestLoad = load;
            best = c;
          }
        }
        if (!best || bestLoad > 1.05) break; // the room is full today
        best.used += job.sam;
        const key = String(job.sample);
        const line = best.lines.get(key) ?? { sample: job.sample, pieces: 0, sam: job.sam };
        line.pieces += 1;
        best.lines.set(key, line);
        left -= 1;
      }
      if (left > 0) backlog.push({ ...job, pieces: left });
    }

    let dayPieces = 0;
    let present = 0;
    for (const c of crew) {
      if (!c.absent) present += 1;
      const lines = [...c.lines.values()].map((l) => ({ ...l, rate: standardRate(l.sam, settings.costPerMinute) }));
      dayPieces += lines.reduce((a, l) => a + l.pieces, 0);
      const remarks = c.absent
        ? rng.pick(["Informed leave", "Sick leave", ""])
        : c.attendance === "half_day"
          ? "Left after lunch (permission)"
          : c.overtimeHours > 0
            ? "OT for urgent salesman samples"
            : lines.length === 0
              ? "No sample at stitching: helped finishing"
              : "";
      logDocs.push({
        date: day,
        tailor: tailorIds[c.ti]!,
        attendance: c.attendance,
        hours: c.absent ? 0 : settings.workdayHours,
        overtimeHours: c.overtimeHours,
        wage: c.absent ? 0 : dayWage(c.t.wage, c.factor, c.overtimeHours, settings.workdayHours),
        lines,
        remarks: remarks || undefined,
        enteredBy: people.sampleroom.id,
        enteredByName: people.sampleroom.name,
        isDemo: true,
        createdAt: at(ctx, day, 18.5 + rng.float()),
      });
    }
    productionDays.push({ day, tailors: present, pieces: dayPieces });
  }

  /* ------------------------------------------------------------ activity story */
  type Act = { kind: ActivityKind; action: string; message: string; who: Person; when: Date; sample?: Types.ObjectId; order?: Types.ObjectId; buyer?: Types.ObjectId };
  const acts: Act[] = [];
  const add = (a: Act) => acts.push(a);
  const admin: Person = { id: new Types.ObjectId(actor.id), name: actor.name, role: actor.role };

  userDocs.forEach((u) =>
    add({ kind: "user", action: "create", message: `Created user ${u.username} (${ROLE_INFO[u.role].label})`, who: admin, when: u.createdAt }),
  );
  tailorDocs.forEach((t) =>
    add({
      kind: "tailor",
      action: "create",
      message: `Added tailor ${t.name} (${t.code}) · grade ${t.grade} · ${formatMoney(t.dailyWage)}/day`,
      who: people.sampleroom,
      when: t.createdAt,
    }),
  );
  buyerDocs.forEach((b) => add({ kind: "buyer", action: "create", message: `Added buyer ${b.name} (${b.code})`, who: merchFor(b.colorIndex), when: b.createdAt, buyer: b._id }));

  for (const [oi, o] of orders.entries()) {
    const buyerId = buyerIds[o.buyerIdx]!;
    const buyer = buyerByIdx[o.buyerIdx]!;
    const refs = { order: o._id, buyer: buyerId };
    add({ kind: "order", action: "create", message: `Opened ${o.code} · ${o.styleNo} ${o.styleName} for ${buyer.name}`, who: o.merch, when: orderDocs[oi]!.createdAt, ...refs });
    for (const s of o.samples) {
      const label = sampleLabel(s.code, s.type, s.round);
      const sref = { ...refs, sample: s._id };
      const dispatchPlan = s.stages.find((x) => x.key === "dispatch")?.plannedEnd;
      add({
        kind: "sample",
        action: "create",
        message: `Planned ${label} for ${o.code} · ${o.styleNo}, dispatch due ${dispatchPlan ? dateToISO(dispatchPlan) : "—"}`,
        who: o.merch,
        when: s.createdAt,
        ...sref,
      });
      for (const st of s.stages) {
        const who = ownerFor(ctx, st.department, o.merch);
        if (st.status === "on_hold" && st.actualStart) {
          add({ kind: "stage", action: "hold", message: `${st.name} put on hold on ${label}: ${st.holdReason}`, who, when: at(ctx, today, 9.5 + rng.float() * 2), ...sref });
        } else if (st.status === "in_progress" && st.actualStart && st.key !== "feedback") {
          add({ kind: "stage", action: "start", message: `${st.name} started on ${label}`, who, when: at(ctx, st.actualStart, 9.5 + rng.float() * 3), ...sref });
        } else if (st.status === "completed" && st.actualEnd && st.key !== "dispatch" && st.key !== "feedback") {
          const late = diffDays(st.plannedEnd, st.actualEnd);
          if (late >= 2 || st.key === "stitching" || st.key === "checking")
            add({ kind: "stage", action: "complete", message: `${st.name} completed on ${label}${st.remarks ? ` · ${st.remarks}` : ""}`, who, when: at(ctx, st.actualEnd, 16 + rng.float() * 2.5), ...sref });
        }
      }
      if (s.dispatch) {
        const clock = s.isFinal && o.conversion.finalSample?.equals(s._id) ? ` · ${settings.conversionWindowDays}-day bulk conversion clock started` : "";
        add({
          kind: "dispatch",
          action: "dispatch",
          message: `Dispatched ${label} by ${s.dispatch.courier} (AWB ${s.dispatch.awb})${clock}`,
          who: people.dispatch,
          when: at(ctx, s.dispatch.date, 17 + rng.float()),
          ...sref,
        });
      }
      if (s.feedback) {
        const verdict = s.feedback.outcome === "approved" ? "approved" : s.feedback.outcome === "revision" ? "sent back for revision" : "rejected";
        add({ kind: "feedback", action: s.feedback.outcome, message: `Buyer ${verdict} ${label}: ${s.feedback.comments.slice(0, 160)}`, who: o.merch, when: at(ctx, s.feedback.date, 14 + rng.float() * 4), ...sref });
      }
    }
    const c = o.conversion;
    if (c.status === "converted" && c.poDate) {
      add({
        kind: "conversion",
        action: "converted",
        message: `${o.code} · ${o.styleNo} converted to bulk: PO ${c.poNumber} for ${formatNumber(c.poQty ?? 0)} pcs (${formatMoneyCompact(c.poValueInr ?? 0)})`,
        who: o.merch,
        when: at(ctx, c.poDate, 15 + rng.float() * 3),
        ...refs,
      });
    } else if (c.status === "lost" && c.decidedAt) {
      add({ kind: "conversion", action: "lost", message: `${o.code} · ${o.styleNo} marked lost: ${c.lostReason}`, who: o.merch, when: at(ctx, c.decidedAt, 16 + rng.float() * 2), ...refs });
    }
  }

  for (const p of productionDays) {
    add({
      kind: "production",
      action: "log",
      message: `Logged production for ${p.tailors} tailors on ${formatDate(p.day)}: ${formatNumber(p.pieces)} pcs`,
      who: people.sampleroom,
      when: at(ctx, p.day, 18.75 + rng.float() * 0.5),
    });
  }
  for (const key of ["md", "merch1", "merch2", "merch3", "sampleroom", "dispatch"] as DemoUserKey[]) {
    add({ kind: "auth", action: "login", message: `${people[key].name} signed in`, who: people[key], when: at(ctx, today, 9 + rng.float() * 1.5) });
  }

  const activityDocs = acts.map((a) => ({
    kind: a.kind,
    action: a.action,
    message: a.message.slice(0, 500),
    actor: a.who.id,
    actorName: a.who.name,
    actorRole: a.who.role,
    sample: a.sample,
    order: a.order,
    buyer: a.buyer,
    isDemo: true,
    createdAt: a.when,
  }));

  /* ------------------------------------------------------------ insert */
  await User.insertMany(userDocs);
  await Buyer.insertMany(buyerDocs);
  await Tailor.insertMany(tailorDocs);
  await Order.insertMany(orderDocs);
  await Sample.insertMany(sampleDocs);
  await ProductionLog.insertMany(logDocs);
  await Activity.insertMany(activityDocs);

  return {
    users: userDocs.length,
    buyers: buyerDocs.length,
    orders: orderDocs.length,
    samples: sampleDocs.length,
    tailors: tailorDocs.length,
    productionLogs: logDocs.length,
    activity: activityDocs.length,
  };
}
