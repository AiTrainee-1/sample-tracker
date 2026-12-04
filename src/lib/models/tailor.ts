import { Schema, model, models, type Model, type Types } from "mongoose";
import { SKILL_GRADES, type SkillGrade } from "@/lib/domain";

export interface ITailor {
  _id: Types.ObjectId;
  code: string; // TLR-001
  name: string;
  phone?: string;
  grade: SkillGrade;
  skill: string;
  /** Daily wage in ₹ for a full day (Settings.workdayHours). */
  dailyWage: number;
  joinedOn?: Date;
  active: boolean;
  isDemo?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TailorSchema = new Schema<ITailor>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, trim: true, maxlength: 20 },
    grade: { type: String, enum: SKILL_GRADES, default: "B" },
    skill: { type: String, trim: true, default: "Singer / Lockstitch" },
    dailyWage: { type: Number, required: true, min: 0 },
    joinedOn: Date,
    active: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const Tailor: Model<ITailor> = (models.Tailor as Model<ITailor>) || model<ITailor>("Tailor", TailorSchema);
