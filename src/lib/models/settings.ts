import { Schema, type Model } from "mongoose";
import { defineModel } from "./define";
import { DEFAULT_MAIL_SETTINGS } from "@/lib/domain";

/** Single "global" document: Gmail SMTP and the daily follow-up schedule (admin portal). */
export interface ISettings {
  _id: string; // "global"
  mail: {
    enabled: boolean;
    gmailUser?: string;
    /** AES-256-GCM encrypted Gmail App Password (lib/server/secret.ts). Never sent to the browser. */
    appPasswordEnc?: string;
    /** When / by whom the App Password was last saved (shown instead of the password). */
    appPasswordSetAt?: Date;
    appPasswordSetBy?: string;
    /** Last Gmail login check (Test connection, or automatically after saving a new password). */
    lastTestAt?: Date;
    lastTestOk?: boolean;
    lastTestError?: string;
    /** Last change to these settings (the document's updatedAt also moves on every follow-up run). */
    configUpdatedAt?: Date;
    configUpdatedBy?: string;
    fromName: string;
    sendHour: number;
    dueSoonDays: number;
    ccMd: boolean;
    /** Factory date of the last daily follow-up run (claimed atomically, so it runs once a day). */
    lastRunDate?: string;
    lastRunAt?: Date;
    lastRunSummary?: string;
  };
  updatedAt: Date;
}

const SettingsSchema = new Schema<ISettings>(
  {
    _id: { type: String, required: true },
    mail: {
      enabled: { type: Boolean, default: DEFAULT_MAIL_SETTINGS.enabled },
      gmailUser: { type: String, trim: true, lowercase: true },
      appPasswordEnc: String,
      appPasswordSetAt: Date,
      appPasswordSetBy: String,
      lastTestAt: Date,
      lastTestOk: Boolean,
      lastTestError: String,
      configUpdatedAt: Date,
      configUpdatedBy: String,
      fromName: { type: String, default: DEFAULT_MAIL_SETTINGS.fromName },
      sendHour: { type: Number, default: DEFAULT_MAIL_SETTINGS.sendHour },
      dueSoonDays: { type: Number, default: DEFAULT_MAIL_SETTINGS.dueSoonDays },
      ccMd: { type: Boolean, default: DEFAULT_MAIL_SETTINGS.ccMd },
      lastRunDate: String,
      lastRunAt: Date,
      lastRunSummary: String,
    },
  },
  { timestamps: { createdAt: false, updatedAt: true }, minimize: false },
);

export const Settings: Model<ISettings> = defineModel<ISettings>("Settings", SettingsSchema);
