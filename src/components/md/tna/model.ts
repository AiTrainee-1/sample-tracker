// TNA (Time & Action) sheet: the data the TNA views render, and the colour
// rules for a stage's state. Pure: shared by the server loader and the client
// views. Status colours always travel with a text label.
import { STATUS } from "@/components/charts/palette";
import type { ConversionStatus, OrderState, StageHealth, StageStatus, Tone } from "@/lib/domain";

export type TnaDelay = { days: number; reason: string; byName: string; at: string };
export type TnaRemark = { text: string; byName: string; at: string };
export type TnaQuery = { subject: string; body: string; byName: string; toName: string; at: string; status: "sent" | "failed" | "skipped"; error: string };

export type TnaStage = {
  key: string;
  name: string;
  /** "5", "5.1" ... */
  number: string;
  parent: string | null;
  /** False for a group header (Fabric Side) rolled up from its sub-stages. */
  isLeaf: boolean;
  /** What this stage is timed from. */
  afterNames: string[];
  days: number;
  minDays: number;
  status: StageStatus;
  /** Current plan (with recorded delays). */
  ps: string;
  pe: string;
  /** Original plan (before any delay). */
  bs: string;
  be: string;
  /** Actual start / end. */
  as: string | null;
  ae: string | null;
  health: StageHealth;
  /** Extra days recorded on this stage / days pushed by earlier stages. */
  delayDays: number;
  shiftDays: number;
  dueIn: number;
  delays: TnaDelay[];
  remarks: TnaRemark[];
  queries: TnaQuery[];
  by: string;
  at: string | null;
};

export type TnaOrder = {
  id: string;
  code: string;
  name: string;
  style: string;
  ioNumber: string;
  color: string;
  season: string;
  categoryLabel: string;
  quantity: number;
  fabricLabel: string;
  buyer: { id: string; name: string; code: string; color: string };
  merchandiser: string;
  merchandiserId: string | null;
  state: OrderState;
  stateLabel: string;
  stateTone: Tone;
  progress: number;
  done: number;
  total: number;
  location: string;
  /** Worst open stage health (null when nothing is open). */
  health: StageHealth | null;
  overdue: number;
  delayDays: number;
  /** Planned sampling finish now vs originally, and the slip between them. */
  plannedFinish: string | null;
  baselineFinish: string | null;
  slip: number;
  orderDate: string;
  deliveryDate: string | null;
  conversion: { status: ConversionStatus; label: string; tone: Tone; dueAt: string | null; daysLeft: number | null; reachedAt: string | null; decidedAt: string | null; poNumber: string; reason: string };
  stages: TnaStage[];
};

export type TnaColumn = { key: string; name: string; number: string; parent: string | null; isGroup: boolean };

export type TnaData = { today: string; orders: TnaOrder[]; columns: TnaColumn[] };

/** Bar / cell colours for a stage state. */
export const HEALTH_STYLE: Record<StageHealth, { bar: string; cell: string; text: string; label: string }> = {
  done_on_time: { bar: STATUS.good, cell: "bg-emerald-50", text: "text-emerald-700", label: "Done on time" },
  done_delayed: { bar: STATUS.serious, cell: "bg-orange-50", text: "text-orange-700", label: "Done after delay" },
  in_progress: { bar: "#257de0", cell: "bg-sky-50", text: "text-sky-700", label: "In progress" },
  due_soon: { bar: STATUS.warning, cell: "bg-amber-50", text: "text-amber-700", label: "Due soon" },
  due_today: { bar: STATUS.warning, cell: "bg-amber-50", text: "text-amber-800", label: "Due today" },
  overdue: { bar: STATUS.critical, cell: "bg-rose-50", text: "text-rose-700", label: "Overdue" },
  not_started: { bar: "#667085", cell: "bg-white", text: "text-ink-600", label: "Not started" },
  upcoming: { bar: STATUS.neutral, cell: "bg-white", text: "text-ink-500", label: "Upcoming" },
};

export const LEGEND: Array<{ label: string; color: string; outline?: boolean }> = [
  { label: "Done on time", color: STATUS.good },
  { label: "Done after delay", color: STATUS.serious },
  { label: "In progress", color: "#257de0" },
  { label: "Due soon / today", color: STATUS.warning },
  { label: "Overdue", color: STATUS.critical },
  { label: "Not started / upcoming (plan)", color: STATUS.neutral, outline: true },
];

export const isDoneHealth = (h: StageHealth) => h === "done_on_time" || h === "done_delayed";
export const isOpenHealth = (h: StageHealth) => h === "in_progress" || h === "due_soon" || h === "due_today" || h === "overdue" || h === "not_started";
/** True when the stage has not started and nothing is late: draw it as an outlined plan. */
export const isPlanOnly = (st: Pick<TnaStage, "as" | "ae" | "health">) => !st.as && !st.ae && (st.health === "upcoming" || st.health === "not_started");

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
