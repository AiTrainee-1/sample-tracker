import { Schema, model, models, type Model, type Types } from "mongoose";
import {
  CONVERSION_STATUSES,
  CURRENCIES,
  GARMENT_TYPE_KEYS,
  PRIORITIES,
  type ConversionStatus,
  type Currency,
  type GarmentTypeKey,
  type Priority,
} from "@/lib/domain";

export interface IOrderConversion {
  status: ConversionStatus;
  finalSubmittedAt?: Date;
  finalSample?: Types.ObjectId;
  dueAt?: Date;
  poNumber?: string;
  poDate?: Date;
  poQty?: number;
  /** Bulk PO value in ₹ (used for ROI analytics). */
  poValueInr?: number;
  lostReason?: string;
  decidedAt?: Date;
  remarks?: string;
}

/** A buyer enquiry / style developed through samples towards a bulk order. */
export interface IOrder {
  _id: Types.ObjectId;
  code: string; // ORD-00001
  buyer: Types.ObjectId;
  styleNo: string;
  styleName: string;
  garmentType: GarmentTypeKey;
  fabric?: string;
  gsm?: number;
  colors: string[];
  sizeRange?: string;
  season?: string;
  /** Expected bulk quantity in pieces. */
  expectedQty?: number;
  /** Target FOB per piece in the buyer currency. */
  targetPrice?: number;
  currency: Currency;
  priority: Priority;
  enquiryDate: Date;
  merchandiser?: Types.ObjectId;
  notes?: string;
  cancelled: boolean;
  /** Bulk-order conversion, tracked from the final sample submission. */
  conversion: IOrderConversion;
  isDemo?: boolean;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const OrderSchema = new Schema<IOrder>(
  {
    code: { type: String, required: true, unique: true },
    buyer: { type: Schema.Types.ObjectId, ref: "Buyer", required: true },
    styleNo: { type: String, required: true, trim: true, maxlength: 60 },
    styleName: { type: String, required: true, trim: true, maxlength: 160 },
    garmentType: { type: String, enum: GARMENT_TYPE_KEYS, default: "tshirt" },
    fabric: { type: String, trim: true, maxlength: 200 },
    gsm: Number,
    colors: { type: [String], default: [] },
    sizeRange: { type: String, trim: true, maxlength: 60 },
    season: { type: String, trim: true, maxlength: 20 },
    expectedQty: Number,
    targetPrice: Number,
    currency: { type: String, enum: CURRENCIES, default: "USD" },
    priority: { type: String, enum: PRIORITIES, default: "normal" },
    enquiryDate: { type: Date, required: true },
    merchandiser: { type: Schema.Types.ObjectId, ref: "User" },
    notes: { type: String, trim: true, maxlength: 4000 },
    cancelled: { type: Boolean, default: false },
    conversion: {
      status: { type: String, enum: CONVERSION_STATUSES, default: "open" },
      finalSubmittedAt: Date,
      finalSample: { type: Schema.Types.ObjectId, ref: "Sample" },
      dueAt: Date,
      poNumber: { type: String, trim: true, maxlength: 60 },
      poDate: Date,
      poQty: Number,
      poValueInr: Number,
      lostReason: { type: String, trim: true, maxlength: 500 },
      decidedAt: Date,
      remarks: { type: String, trim: true, maxlength: 1000 },
    },
    isDemo: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, minimize: false },
);
OrderSchema.index({ buyer: 1, createdAt: -1 });
OrderSchema.index({ "conversion.status": 1, "conversion.dueAt": 1 });

export const Order: Model<IOrder> = (models.Order as Model<IOrder>) || model<IOrder>("Order", OrderSchema);
