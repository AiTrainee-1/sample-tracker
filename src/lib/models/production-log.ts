import { Schema, model, models, type Model, type Types } from "mongoose";
import { ATTENDANCE, type Attendance } from "@/lib/domain";

export interface IProductionLine {
  _id?: Types.ObjectId;
  sample: Types.ObjectId;
  pieces: number;
  /** Snapshots taken at entry time so later edits to the sample don't rewrite history. */
  sam: number;
  rate: number;
}

/** One tailor, one factory day: attendance, wage snapshot and stitched pieces per sample. */
export interface IProductionLog {
  _id: Types.ObjectId;
  date: Date; // UTC midnight of the factory day
  tailor: Types.ObjectId;
  attendance: Attendance;
  hours: number;
  overtimeHours: number;
  /** Day wage snapshot in ₹ (daily wage × attendance + overtime). */
  wage: number;
  lines: IProductionLine[];
  remarks?: string;
  enteredBy?: Types.ObjectId;
  enteredByName?: string;
  isDemo?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const LineSchema = new Schema<IProductionLine>({
  sample: { type: Schema.Types.ObjectId, ref: "Sample", required: true },
  pieces: { type: Number, required: true, min: 0 },
  sam: { type: Number, default: 0 },
  rate: { type: Number, default: 0 },
});

const ProductionLogSchema = new Schema<IProductionLog>(
  {
    date: { type: Date, required: true },
    tailor: { type: Schema.Types.ObjectId, ref: "Tailor", required: true },
    attendance: { type: String, enum: ATTENDANCE, default: "present" },
    hours: { type: Number, default: 8 },
    overtimeHours: { type: Number, default: 0 },
    wage: { type: Number, default: 0 },
    lines: { type: [LineSchema], default: [] },
    remarks: { type: String, trim: true, maxlength: 300 },
    enteredBy: { type: Schema.Types.ObjectId, ref: "User" },
    enteredByName: String,
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);
ProductionLogSchema.index({ date: 1, tailor: 1 }, { unique: true });
ProductionLogSchema.index({ "lines.sample": 1 });

export const ProductionLog: Model<IProductionLog> =
  (models.ProductionLog as Model<IProductionLog>) || model<IProductionLog>("ProductionLog", ProductionLogSchema);
