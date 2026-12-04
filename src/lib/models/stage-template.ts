import { Schema, model, models, type Model, type Types } from "mongoose";
import { DEPARTMENT_KEYS, type DepartmentKey } from "@/lib/domain";

/** The admin-editable stage route that new samples are planned from. */
export interface IStageTemplate {
  _id: Types.ObjectId;
  key: string;
  name: string;
  department: DepartmentKey;
  days: number;
  seq: number;
  optional: boolean;
  defaultOn: boolean;
  system: boolean;
  active: boolean;
  description?: string;
  createdAt: Date;
  updatedAt: Date;
}

const StageTemplateSchema = new Schema<IStageTemplate>(
  {
    key: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    department: { type: String, enum: DEPARTMENT_KEYS, required: true },
    days: { type: Number, required: true, min: 0, max: 60 },
    seq: { type: Number, required: true },
    optional: { type: Boolean, default: false },
    defaultOn: { type: Boolean, default: true },
    system: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    description: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true },
);

export const StageTemplate: Model<IStageTemplate> =
  (models.StageTemplate as Model<IStageTemplate>) || model<IStageTemplate>("StageTemplate", StageTemplateSchema);
