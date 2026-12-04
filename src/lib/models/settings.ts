import { Schema, model, models, type Model } from "mongoose";
import { DEFAULT_SETTINGS } from "@/lib/domain";

export interface ISettings {
  _id: string; // "global"
  conversionWindowDays: number;
  workdayHours: number;
  costPerMinute: number;
  weeklyOff: number;
  feedbackDays: number;
  updatedAt: Date;
}

const SettingsSchema = new Schema<ISettings>(
  {
    _id: { type: String, required: true },
    conversionWindowDays: { type: Number, default: DEFAULT_SETTINGS.conversionWindowDays },
    workdayHours: { type: Number, default: DEFAULT_SETTINGS.workdayHours },
    costPerMinute: { type: Number, default: DEFAULT_SETTINGS.costPerMinute },
    weeklyOff: { type: Number, default: DEFAULT_SETTINGS.weeklyOff },
    feedbackDays: { type: Number, default: DEFAULT_SETTINGS.feedbackDays },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

export const Settings: Model<ISettings> = (models.Settings as Model<ISettings>) || model<ISettings>("Settings", SettingsSchema);
