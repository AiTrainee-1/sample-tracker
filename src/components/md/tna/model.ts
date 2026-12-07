// TNA (Time & Action): the data the TNA board renders and the
// scopes it can be filtered by. Pure: shared by the server loader and the board.
import type { ConversionStatus, OrderState, StageHealth, StageStatus, Tone } from "@/lib/domain";

/** Which sample orders a TNA view lists. */
export const TNA_SCOPES = [
  { value: "development", label: "In development" },
  { value: "late", label: "Delayed / overdue" },
  { value: "conversion", label: "Awaiting conversion" },
  { value: "decided", label: "Completed / decided" },
  { value: "all", label: "All orders" },
] as const;
export type TnaScope = (typeof TNA_SCOPES)[number]["value"];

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
  /** Keys of the stages this one is timed from, and their names. */
  after: string[];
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
  conversion: {
    status: ConversionStatus;
    label: string;
    tone: Tone;
    dueAt: string | null;
    daysLeft: number | null;
    reachedAt: string | null;
    decidedAt: string | null;
    poNumber: string;
    reason: string;
  };
  stages: TnaStage[];
  /** The TNA_SCOPES this order belongs to. */
  scopes: TnaScope[];
};

export type TnaColumn = { key: string; name: string; number: string; parent: string | null; isGroup: boolean };

export type TnaData = { today: string; orders: TnaOrder[]; columns: TnaColumn[] };

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
