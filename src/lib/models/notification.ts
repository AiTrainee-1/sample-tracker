import { Schema, type Model, type Types } from "mongoose";
import { defineModel } from "./define";
import { NOTIFICATION_KINDS, type NotificationKind } from "@/lib/domain";

/** In-app notification for one user (bell + Notifications page). */
export interface INotification {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  kind: NotificationKind;
  title: string;
  body?: string;
  href?: string;
  read: boolean;
  /** Prevents the daily job from repeating the same alert (unique per user). */
  dedupeKey?: string;
  order?: Types.ObjectId;
  stageKey?: string;
  fromName?: string;
  isDemo?: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: NOTIFICATION_KINDS, required: true },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, maxlength: 2000 },
    href: { type: String, maxlength: 300 },
    read: { type: Boolean, default: false },
    dedupeKey: String,
    order: { type: Schema.Types.ObjectId, ref: "SampleOrder" },
    stageKey: String,
    fromName: String,
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
NotificationSchema.index({ user: 1, createdAt: -1 });
NotificationSchema.index({ user: 1, read: 1 });
NotificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } });

export const Notification: Model<INotification> = defineModel<INotification>("Notification", NotificationSchema);
