// Serializable view models passed from Server Components to Client Components.
// Dates are "YYYY-MM-DD" (date-only) or ISO timestamps (instants).
import type {
  ConversionStatus,
  Currency,
  FabricType,
  NotificationKind,
  OrderState,
  SampleCategory,
  StageHealth,
  StageRole,
  StageStatus,
} from "@/lib/domain";
import type { Role } from "@/lib/roles";

export type BuyerRef = { id: string; name: string; code: string; colorIndex: number; country: string };

export type BuyerView = BuyerRef & {
  contactPerson: string;
  email: string;
  phone: string;
  currency: Currency;
  notes: string;
  active: boolean;
  createdAt: string;
};

/** A stored upload; `url` streams it (add ?download=1 to force a download). */
export type FileView = { id: string; name: string; size: number; type: string; uploadedAt: string; byName: string; url: string };

export type DelayView = { id: string; days: number; reason: string; at: string; byName: string };
export type RemarkView = { id: string; text: string; at: string; byName: string };
/** A question the MD (or admin) emailed to the merchandiser about this stage. */
export type QueryView = {
  id: string;
  subject: string;
  body: string;
  byName: string;
  toName: string;
  at: string;
  status: "sent" | "failed" | "skipped";
  /** Why the email did not go out (e.g. "Gmail is not set up"). */
  error: string;
};

export type StageView = {
  key: string;
  name: string;
  /** "5", "5.1" ... from the position in the list. */
  number: string;
  parent: string | null;
  role: StageRole | null;
  after: string[];
  /** Names of the stages this one is timed from ("Sample order date" when none). */
  afterNames: string[];
  days: number;
  minDays: number;
  status: StageStatus;
  actualStart: string | null;
  actualEnd: string | null;
  plannedStart: string;
  plannedEnd: string;
  baselineStart: string;
  baselineEnd: string;
  delays: DelayView[];
  /** Extra days recorded on this stage. */
  delayDays: number;
  /** Days this stage moved because stages before it were delayed. */
  shiftDays: number;
  remarks: RemarkView[];
  lastRemark: RemarkView | null;
  files: FileView[];
  queries: QueryView[];
  health: StageHealth;
  /** plannedEnd − today (negative when overdue). */
  dueInDays: number;
  /** False for a group header whose sub-stages carry the work. */
  isLeaf: boolean;
  canDone: boolean;
  canDelay: boolean;
  updatedAt: string | null;
  updatedByName: string;
};

export type ConversionView = {
  status: ConversionStatus;
  reachedAt: string | null;
  /** End of the buyer-response window (Order Confirmation deadline). */
  dueAt: string | null;
  /** dueAt − today while waiting (negative when overdue). */
  daysLeft: number | null;
  respondedAt: string | null;
  response: string;
  decidedAt: string | null;
  poNumber: string;
  poQty: number | null;
  reason: string;
  byName: string;
};

export type PersonRef = { id: string; name: string };

export type OrderView = {
  id: string;
  code: string;
  name: string;
  buyer: BuyerRef;
  ioNumber: string;
  color: string;
  style: string;
  description: string;
  season: string;
  category: SampleCategory;
  quantity: number;
  fabricType: FabricType;
  orderDate: string;
  deliveryDate: string | null;
  techPack: FileView[];
  stages: StageView[];
  merchandiser: PersonRef | null;
  conversion: ConversionView;
  state: OrderState;
  cancelled: boolean;
  cancelReason: string;
  /** 0..1 share of (leaf) stages done. */
  progress: number;
  doneCount: number;
  totalCount: number;
  /** Stages in progress, or the next open stage. Empty when everything is done. */
  current: Array<{ key: string; name: string }>;
  /** "Sewing", "Sewing + Acid Wash", "Completed" ... */
  location: string;
  /** Worst open stage health (null when nothing is open). */
  health: StageHealth | null;
  overdueCount: number;
  delayCount: number;
  delayDays: number;
  /** Planned finish of sampling (last stage before Order Confirmation): current and original plan. */
  plannedFinish: string | null;
  baselineFinish: string | null;
  slipDays: number;
  nextDue: { key: string; name: string; date: string } | null;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
};

export type UserView = {
  id: string;
  name: string;
  username: string;
  role: Role;
  phone: string;
  email: string;
  active: boolean;
  isSystemAdmin: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  isDemo: boolean;
};

export type ActivityView = {
  id: string;
  kind: string;
  action: string;
  message: string;
  actorName: string;
  actorRole: string;
  orderId: string | null;
  buyerId: string | null;
  stageKey: string | null;
  createdAt: string;
};

export type NotificationView = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  href: string | null;
  read: boolean;
  fromName: string;
  createdAt: string;
};
