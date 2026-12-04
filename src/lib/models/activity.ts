import { Schema, model, models, type Model, type Types } from "mongoose";

export type ActivityKind =
  | "auth"
  | "user"
  | "buyer"
  | "order"
  | "sample"
  | "stage"
  | "dispatch"
  | "feedback"
  | "conversion"
  | "cost"
  | "production"
  | "tailor"
  | "workflow"
  | "settings"
  | "system";

/** Append-only audit trail of who did what. */
export interface IActivity {
  _id: Types.ObjectId;
  kind: ActivityKind;
  action: string;
  message: string;
  actor?: Types.ObjectId;
  actorName: string;
  actorRole?: string;
  sample?: Types.ObjectId;
  order?: Types.ObjectId;
  buyer?: Types.ObjectId;
  meta?: Record<string, unknown>;
  isDemo?: boolean;
  createdAt: Date;
}

const ActivitySchema = new Schema<IActivity>(
  {
    kind: { type: String, required: true },
    action: { type: String, required: true },
    message: { type: String, required: true, maxlength: 500 },
    actor: { type: Schema.Types.ObjectId, ref: "User" },
    actorName: { type: String, required: true },
    actorRole: String,
    sample: { type: Schema.Types.ObjectId, ref: "Sample" },
    order: { type: Schema.Types.ObjectId, ref: "Order" },
    buyer: { type: Schema.Types.ObjectId, ref: "Buyer" },
    meta: { type: Schema.Types.Mixed },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
ActivitySchema.index({ createdAt: -1 });
ActivitySchema.index({ sample: 1, createdAt: -1 });
ActivitySchema.index({ order: 1, createdAt: -1 });

export const Activity: Model<IActivity> = (models.Activity as Model<IActivity>) || model<IActivity>("Activity", ActivitySchema);
