import { Schema, type Model, type Types } from "mongoose";
import { defineModel } from "./define";
import {
  CONVERSION_STATUSES,
  FABRIC_TYPE_KEYS,
  SAMPLE_CATEGORY_KEYS,
  STAGE_STATUSES,
  type ConversionStatus,
  type FabricType,
  type SampleCategory,
  type StageRole,
  type StageStatus,
} from "@/lib/domain";

/** A file stored in GridFS (bucket "uploads"), referenced from a document. */
export interface IFileRef {
  fileId: Types.ObjectId;
  name: string;
  size: number;
  type: string;
  uploadedAt: Date;
  byName?: string;
}

export interface IStageDelay {
  _id?: Types.ObjectId;
  days: number;
  reason: string;
  at: Date;
  by?: Types.ObjectId;
  byName: string;
}

export interface IStageRemark {
  _id?: Types.ObjectId;
  text: string;
  at: Date;
  by?: Types.ObjectId;
  byName: string;
}

export interface IOrderStage {
  _id?: Types.ObjectId;
  key: string;
  name: string;
  parent?: string | null;
  role?: StageRole | null;
  after: string[];
  days: number;
  minDays: number;
  status: StageStatus;
  actualStart?: Date | null;
  actualEnd?: Date | null;
  delays: IStageDelay[];
  remarks: IStageRemark[];
  files: IFileRef[];
  /** Derived on every save (lib/stages.ts planDates). */
  plannedStart: Date;
  plannedEnd: Date;
  baselineStart: Date;
  baselineEnd: Date;
  updatedAt?: Date | null;
  updatedByName?: string;
}

export interface IConversion {
  status: ConversionStatus;
  /** When the order reached Order Confirmation (costing sheet done). */
  reachedAt?: Date | null;
  respondedAt?: Date | null;
  response?: string;
  decidedAt?: Date | null;
  poNumber?: string;
  poQty?: number | null;
  reason?: string;
  byName?: string;
}

export interface ISampleOrder {
  _id: Types.ObjectId;
  code: string; // SO-00001
  name: string;
  buyer: Types.ObjectId;
  ioNumber?: string;
  color?: string;
  style?: string;
  description?: string;
  season?: string;
  category: SampleCategory;
  quantity: number;
  fabricType: FabricType;
  orderDate: Date;
  deliveryDate?: Date | null;
  techPack: IFileRef[];
  stages: IOrderStage[];
  conversion: IConversion;
  cancelled: boolean;
  cancelReason?: string;
  /** The merchandiser responsible (follow-up emails and MD questions go to them). */
  merchandiser: Types.ObjectId;
  /** Last time anyone recorded something on this order (Monitor: "not followed up"). */
  lastActivityAt: Date;
  isDemo?: boolean;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FileRefSchema = new Schema<IFileRef>(
  {
    fileId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, maxlength: 200 },
    size: { type: Number, required: true },
    type: { type: String, default: "application/octet-stream" },
    uploadedAt: { type: Date, required: true },
    byName: String,
  },
  { _id: false },
);

const DelaySchema = new Schema<IStageDelay>({
  days: { type: Number, required: true, min: 1, max: 365 },
  reason: { type: String, required: true, trim: true, maxlength: 1000 },
  at: { type: Date, required: true },
  by: { type: Schema.Types.ObjectId, ref: "User" },
  byName: { type: String, required: true },
});

const RemarkSchema = new Schema<IStageRemark>({
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  at: { type: Date, required: true },
  by: { type: Schema.Types.ObjectId, ref: "User" },
  byName: { type: String, required: true },
});

const StageSchema = new Schema<IOrderStage>({
  key: { type: String, required: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  parent: { type: String, default: null },
  role: { type: String, default: null },
  after: { type: [String], default: [] },
  days: { type: Number, required: true, min: 0, max: 365 },
  minDays: { type: Number, default: 0 },
  status: { type: String, enum: STAGE_STATUSES, default: "pending" },
  actualStart: Date,
  actualEnd: Date,
  delays: { type: [DelaySchema], default: [] },
  remarks: { type: [RemarkSchema], default: [] },
  files: { type: [FileRefSchema], default: [] },
  plannedStart: { type: Date, required: true },
  plannedEnd: { type: Date, required: true },
  baselineStart: { type: Date, required: true },
  baselineEnd: { type: Date, required: true },
  updatedAt: Date,
  updatedByName: String,
});

const SampleOrderSchema = new Schema<ISampleOrder>(
  {
    code: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    buyer: { type: Schema.Types.ObjectId, ref: "Buyer", required: true },
    ioNumber: { type: String, trim: true, maxlength: 60 },
    color: { type: String, trim: true, maxlength: 80 },
    style: { type: String, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 4000 },
    season: { type: String, trim: true, maxlength: 40 },
    category: { type: String, enum: SAMPLE_CATEGORY_KEYS, required: true },
    quantity: { type: Number, required: true, min: 1 },
    fabricType: { type: String, enum: FABRIC_TYPE_KEYS, default: "regular" },
    orderDate: { type: Date, required: true },
    deliveryDate: Date,
    techPack: { type: [FileRefSchema], default: [] },
    stages: { type: [StageSchema], default: [] },
    conversion: {
      status: { type: String, enum: CONVERSION_STATUSES, default: "not_reached" },
      reachedAt: Date,
      respondedAt: Date,
      response: { type: String, trim: true, maxlength: 2000 },
      decidedAt: Date,
      poNumber: { type: String, trim: true, maxlength: 60 },
      poQty: Number,
      reason: { type: String, trim: true, maxlength: 1000 },
      byName: String,
    },
    cancelled: { type: Boolean, default: false },
    cancelReason: { type: String, trim: true, maxlength: 500 },
    merchandiser: { type: Schema.Types.ObjectId, ref: "User", required: true },
    lastActivityAt: { type: Date, required: true },
    isDemo: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, minimize: false },
);
SampleOrderSchema.index({ buyer: 1, createdAt: -1 });
SampleOrderSchema.index({ merchandiser: 1, cancelled: 1 });
SampleOrderSchema.index({ "conversion.status": 1 });

export const SampleOrder: Model<ISampleOrder> = defineModel<ISampleOrder>("SampleOrder", SampleOrderSchema);
