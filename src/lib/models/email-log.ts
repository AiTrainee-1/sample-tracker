import { Schema, type Model, type Types } from "mongoose";
import { defineModel } from "./define";

export type EmailKind = "follow_up" | "md_query" | "test";

/** Every email the app tried to send (shown to the admin; MD questions also show on the stage). */
export interface IEmailLog {
  _id: Types.ObjectId;
  kind: EmailKind;
  to: string;
  toName?: string;
  toUser?: Types.ObjectId;
  cc?: string[];
  subject: string;
  /** Plain-text body as composed (MD questions) or a short summary (follow-ups). */
  body?: string;
  status: "sent" | "failed" | "skipped";
  error?: string;
  order?: Types.ObjectId;
  stageKey?: string;
  by?: Types.ObjectId;
  byName?: string;
  isDemo?: boolean;
  createdAt: Date;
}

const EmailLogSchema = new Schema<IEmailLog>(
  {
    kind: { type: String, enum: ["follow_up", "md_query", "test"], required: true },
    to: { type: String, default: "" },
    toName: String,
    toUser: { type: Schema.Types.ObjectId, ref: "User" },
    cc: { type: [String], default: [] },
    subject: { type: String, required: true, maxlength: 300 },
    body: { type: String, maxlength: 6000 },
    status: { type: String, enum: ["sent", "failed", "skipped"], required: true },
    error: { type: String, maxlength: 500 },
    order: { type: Schema.Types.ObjectId, ref: "SampleOrder" },
    stageKey: String,
    by: { type: Schema.Types.ObjectId, ref: "User" },
    byName: String,
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
EmailLogSchema.index({ createdAt: -1 });
EmailLogSchema.index({ order: 1, stageKey: 1, createdAt: -1 });

export const EmailLog: Model<IEmailLog> = defineModel<IEmailLog>("EmailLog", EmailLogSchema);
