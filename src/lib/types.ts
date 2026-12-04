// Serializable view models passed from Server Components to Client Components.
// Dates are "YYYY-MM-DD" (date-only) or ISO timestamps (instants).
import type {
  Attendance,
  CostCategory,
  Currency,
  DepartmentKey,
  FeedbackOutcome,
  GarmentTypeKey,
  Priority,
  SampleStatus,
  SampleTypeKey,
  SkillGrade,
  StageStatus,
  Tone,
} from "@/lib/domain";
import type { ConversionInsight } from "@/lib/planning";
import type { DayMetrics } from "@/lib/production";
import type { Role } from "@/lib/roles";
import type { StageHealth } from "@/lib/tna";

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

export type StageView = {
  id: string;
  key: string;
  name: string;
  department: DepartmentKey;
  seq: number;
  plannedStart: string;
  plannedEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  status: StageStatus;
  holdReason: string;
  remarks: string;
  updatedByName: string;
  updatedAt: string | null;
  // derived (tna.ts)
  health: StageHealth;
  delayDays: number;
  dueInDays: number;
  plannedDays: number;
  actualDays: number | null;
  overrunDays: number;
  projectedStart: string;
  projectedEnd: string;
};

export type CostView = {
  id: string;
  category: CostCategory;
  amount: number;
  note: string;
  date: string;
  byName: string;
};

export type SampleLocation = { label: string; detail: string; tone: Tone; icon: string };

export type SampleView = {
  id: string;
  code: string;
  orderId: string;
  orderCode: string;
  styleNo: string;
  styleName: string;
  garmentType: GarmentTypeKey;
  buyer: BuyerRef;
  type: SampleTypeKey;
  round: number;
  isFinal: boolean;
  quantity: number;
  sizes: string;
  color: string;
  priority: Priority;
  status: SampleStatus;
  requiredBy: string | null;
  plannedStart: string;
  createdAt: string;
  updatedAt: string;
  stages: StageView[];
  current: StageView | null;
  location: SampleLocation;
  /** Overall health: the current stage's health, or "closed" when every stage is done. */
  health: StageHealth | "closed";
  progress: number;
  completedCount: number;
  totalCount: number;
  delayDays: number;
  worstSlipDays: number;
  lateCompleted: number;
  plannedDispatch: string | null;
  actualDispatch: string | null;
  projectedDispatch: string | null;
  projectedSlipDays: number;
  sam: number;
  stitchRate: number;
  chargesRecovered: number;
  costs: CostView[];
  materialCost: number;
  dispatch: { date: string | null; courier: string; awb: string; pieces: number | null } | null;
  feedback: { outcome: FeedbackOutcome; date: string | null; comments: string; byName: string } | null;
  merchandiserId: string | null;
  merchandiserName: string | null;
  notes: string;
  isDemo: boolean;
};

export type OrderConversionView = ConversionInsight & {
  status: "open" | "converted" | "lost";
  finalSubmittedAt: string | null;
  finalSampleId: string | null;
  dueAt: string | null;
  poNumber: string;
  poDate: string | null;
  poQty: number | null;
  poValueInr: number | null;
  lostReason: string;
  decidedAt: string | null;
  remarks: string;
};

export type OrderView = {
  id: string;
  code: string;
  buyer: BuyerRef;
  styleNo: string;
  styleName: string;
  garmentType: GarmentTypeKey;
  fabric: string;
  gsm: number | null;
  colors: string[];
  sizeRange: string;
  season: string;
  expectedQty: number | null;
  targetPrice: number | null;
  currency: Currency;
  priority: Priority;
  enquiryDate: string;
  merchandiserId: string | null;
  merchandiserName: string | null;
  notes: string;
  cancelled: boolean;
  createdAt: string;
  conversion: OrderConversionView;
  // sample roll-up
  sampleCount: number;
  openSamples: number;
  submittedSamples: number;
  approvedSamples: number;
  delayedSamples: number;
  latestSample: { id: string; code: string; type: SampleTypeKey; round: number; status: SampleStatus; location: SampleLocation } | null;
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

export type TailorView = {
  id: string;
  code: string;
  name: string;
  phone: string;
  grade: SkillGrade;
  skill: string;
  dailyWage: number;
  joinedOn: string | null;
  active: boolean;
  isDemo: boolean;
};

export type ProductionLineView = {
  id: string;
  sampleId: string;
  sampleCode: string;
  styleNo: string;
  buyerName: string;
  buyerColorIndex: number;
  pieces: number;
  sam: number;
  rate: number;
};

export type ProductionLogView = {
  id: string;
  date: string;
  tailorId: string;
  tailorName: string;
  tailorCode: string;
  grade: SkillGrade;
  attendance: Attendance;
  hours: number;
  overtimeHours: number;
  wage: number;
  lines: ProductionLineView[];
  remarks: string;
  enteredByName: string;
  metrics: DayMetrics;
};

export type ActivityView = {
  id: string;
  kind: string;
  action: string;
  message: string;
  actorName: string;
  actorRole: string;
  sampleId: string | null;
  orderId: string | null;
  buyerId: string | null;
  createdAt: string;
};
