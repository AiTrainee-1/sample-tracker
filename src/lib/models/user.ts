import { Schema, model, models, type Model, type Types } from "mongoose";
import { ROLES, type Role } from "@/lib/roles";

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  /** Login id: lowercase letters, digits, dot, dash, underscore. */
  username: string;
  passwordHash: string;
  role: Role;
  phone?: string;
  email?: string;
  active: boolean;
  /** The admin configured through ADMIN_USERNAME / ADMIN_PASSWORD (its password lives in env, not here). */
  isSystemAdmin: boolean;
  lastLoginAt?: Date;
  isDemo?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 32 },
    passwordHash: { type: String, default: "", select: false },
    role: { type: String, enum: ROLES, required: true },
    phone: { type: String, trim: true, maxlength: 20 },
    email: { type: String, trim: true, lowercase: true, maxlength: 120 },
    active: { type: Boolean, default: true },
    isSystemAdmin: { type: Boolean, default: false },
    lastLoginAt: Date,
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const User: Model<IUser> = (models.User as Model<IUser>) || model<IUser>("User", UserSchema);
