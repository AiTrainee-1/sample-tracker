import { Schema, model, models, type Model, type Types } from "mongoose";
import {
  COST_CATEGORY_KEYS,
  DEPARTMENT_KEYS,
  FEEDBACK_OUTCOMES,
  PRIORITIES,
  SAMPLE_STATUSES,
  SAMPLE_TYPE_KEYS,
  STAGE_STATUSES,
  type CostCategory,
  type DepartmentKey,
  type FeedbackOutcome,
  type Priority,
  type SampleStatus,
  type SampleTypeKey,
  type StageStatus,
} from "@/lib/domain";

export interface ISampleStage {
  _id?: Types.ObjectId;
  key: string;
  name: string;
  department: DepartmentKey;
  seq: number;
  plannedStart: Date;
  plannedEnd: Date;
  actualStart?: Date | null;
  actualEnd?: Date | null;
  status: StageStatus;
  holdReason?: string;
  remarks?: string;
  updatedBy?: Types.ObjectId;
  updatedByName?: string;
  updatedAt?: Date;
}

export interface ISampleCost {
  _id?: Types.ObjectId;
  category: CostCategory;
  amount: number; // ₹
  note?: string;
  date: Date;
  by?: Types.ObjectId;
  byName?: string;
}

export interface ISample {
  _id: Types.ObjectId;
  code: string; // SMP-00001
  order: Types.ObjectId;
  buyer: Types.ObjectId; // denormalised from the order for fast analytics
  type: SampleTypeKey;
  round: number;
  /** Final submission: when dispatched, the order's bulk-conversion clock starts. */
  isFinal: boolean;
  quantity: number; // pieces
  sizes?: string;
  color?: string;
  priority: Priority;
  requiredBy?: Date | null;
  plannedStart: Date;
  stages: ISampleStage[];
  status: SampleStatus;
  /** Denormalised for list filters; recomputed on every stage change. */
  currentStage?: string | null;
  currentDepartment?: DepartmentKey | null;
  /** Standard minutes per piece and ₹ stitching rate per piece. */
  sam: number;
  stitchRate: number;
  costs: ISampleCost[];
  /** Sample charges billed to / recovered from the buyer (₹). */
  chargesRecovered: number;
  dispatch?: { date?: Date; courier?: string; awb?: string; pieces?: number };
  feedback?: { outcome?: FeedbackOutcome; date?: Date; comments?: string; byName?: string };
  merchandiser?: Types.ObjectId;
  notes?: string;
  isDemo?: boolean;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const StageSchema = new Schema<ISampleStage>({
  key: { type: String, required: true },
  name: { type: String, required: true },
  department: { type: String, enum: DEPARTMENT_KEYS, required: true },
  seq: { type: Number, required: true },
  plannedStart: { type: Date, required: true },
  plannedEnd: { type: Date, required: true },
  actualStart: Date,
  actualEnd: Date,
  status: { type: String, enum: STAGE_STATUSES, default: "pending" },
  holdReason: { type: String, trim: true, maxlength: 300 },
  remarks: { type: String, trim: true, maxlength: 1000 },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  updatedByName: String,
  updatedAt: Date,
});

const CostSchema = new Schema<ISampleCost>({
  category: { type: String, enum: COST_CATEGORY_KEYS, required: true },
  amount: { type: Number, required: true, min: 0 },
  note: { type: String, trim: true, maxlength: 200 },
  date: { type: Date, required: true },
  by: { type: Schema.Types.ObjectId, ref: "User" },
  byName: String,
});

const SampleSchema = new Schema<ISample>(
  {
    code: { type: String, required: true, unique: true },
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    buyer: { type: Schema.Types.ObjectId, ref: "Buyer", required: true },
    type: { type: String, enum: SAMPLE_TYPE_KEYS, required: true },
    round: { type: Number, default: 1 },
    isFinal: { type: Boolean, default: false },
    quantity: { type: Number, required: true, min: 1 },
    sizes: { type: String, trim: true, maxlength: 80 },
    color: { type: String, trim: true, maxlength: 80 },
    priority: { type: String, enum: PRIORITIES, default: "normal" },
    requiredBy: Date,
    plannedStart: { type: Date, required: true },
    stages: { type: [StageSchema], default: [] },
    status: { type: String, enum: SAMPLE_STATUSES, default: "planned" },
    currentStage: { type: String, default: null },
    currentDepartment: { type: String, default: null },
    sam: { type: Number, default: 0 },
    stitchRate: { type: Number, default: 0 },
    costs: { type: [CostSchema], default: [] },
    chargesRecovered: { type: Number, default: 0 },
    dispatch: { date: Date, courier: String, awb: String, pieces: Number },
    feedback: { outcome: { type: String, enum: FEEDBACK_OUTCOMES }, date: Date, comments: String, byName: String },
    merchandiser: { type: Schema.Types.ObjectId, ref: "User" },
    notes: { type: String, trim: true, maxlength: 4000 },
    isDemo: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);
SampleSchema.index({ status: 1, currentDepartment: 1 });
SampleSchema.index({ order: 1, createdAt: 1 });
SampleSchema.index({ buyer: 1, createdAt: -1 });

export const Sample: Model<ISample> = (models.Sample as Model<ISample>) || model<ISample>("Sample", SampleSchema);
