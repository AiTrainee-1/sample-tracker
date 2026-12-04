import { Schema, model, models, type Model, type Types } from "mongoose";
import { CURRENCIES, type Currency } from "@/lib/domain";

export interface IBuyer {
  _id: Types.ObjectId;
  name: string;
  /** Short code used on cards, e.g. "NKB". */
  code: string;
  country?: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  currency: Currency;
  /** Fixed categorical chart slot so a buyer keeps its colour everywhere. */
  colorIndex: number;
  notes?: string;
  active: boolean;
  isDemo?: boolean;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const BuyerSchema = new Schema<IBuyer>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 8 },
    country: { type: String, trim: true, maxlength: 60 },
    contactPerson: { type: String, trim: true, maxlength: 80 },
    email: { type: String, trim: true, lowercase: true, maxlength: 120 },
    phone: { type: String, trim: true, maxlength: 30 },
    currency: { type: String, enum: CURRENCIES, default: "USD" },
    colorIndex: { type: Number, default: 0 },
    notes: { type: String, trim: true, maxlength: 2000 },
    active: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);
BuyerSchema.index({ name: 1 });

export const Buyer: Model<IBuyer> = (models.Buyer as Model<IBuyer>) || model<IBuyer>("Buyer", BuyerSchema);
