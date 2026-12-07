import { Schema, type Model, type Types } from "mongoose";
import { defineModel } from "./define";

/**
 * Chat: one open team room (key "team") for every merchandiser and MD, plus
 * one-to-one rooms (key "dm:<idA>:<idB>", ids sorted) used for forwarding and
 * private questions.
 */
export interface IConversation {
  _id: Types.ObjectId;
  key: string;
  kind: "team" | "direct";
  /** Direct rooms only: the two members. */
  members: Types.ObjectId[];
  lastMessageAt?: Date | null;
  lastMessagePreview?: string;
  isDemo?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ConversationSchema = new Schema<IConversation>(
  {
    key: { type: String, required: true, unique: true },
    kind: { type: String, enum: ["team", "direct"], required: true },
    members: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    lastMessageAt: Date,
    lastMessagePreview: { type: String, maxlength: 140 },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);
ConversationSchema.index({ members: 1 });

export const Conversation: Model<IConversation> = defineModel<IConversation>("Conversation", ConversationSchema);

export type AttachmentKind = "image" | "voice";

export interface IAttachment {
  fileId: Types.ObjectId;
  kind: AttachmentKind;
  name: string;
  size: number;
  type: string;
  /** Voice notes: length in seconds. */
  duration?: number;
}

export interface IReaction {
  emoji: string;
  user: Types.ObjectId;
  userName: string;
}

export interface IMessage {
  _id: Types.ObjectId;
  conversation: Types.ObjectId;
  sender: Types.ObjectId;
  senderName: string;
  senderRole: string;
  text: string;
  mentions: Types.ObjectId[];
  attachments: IAttachment[];
  replyTo?: { id: Types.ObjectId; senderName: string; preview: string } | null;
  forwardedFrom?: { senderName: string } | null;
  reactions: IReaction[];
  deletedAt?: Date | null;
  isDemo?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const MessageSchema = new Schema<IMessage>(
  {
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
    senderName: { type: String, required: true },
    senderRole: { type: String, required: true },
    text: { type: String, default: "", maxlength: 4000 },
    mentions: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    attachments: {
      type: [
        new Schema<IAttachment>(
          {
            fileId: { type: Schema.Types.ObjectId, required: true },
            kind: { type: String, enum: ["image", "voice"], required: true },
            name: { type: String, required: true },
            size: { type: Number, required: true },
            type: { type: String, required: true },
            duration: Number,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    replyTo: { type: { id: Schema.Types.ObjectId, senderName: String, preview: String }, default: null, _id: false },
    forwardedFrom: { type: { senderName: String }, default: null, _id: false },
    reactions: {
      type: [new Schema<IReaction>({ emoji: { type: String, required: true }, user: { type: Schema.Types.ObjectId, required: true }, userName: String }, { _id: false })],
      default: [],
    },
    deletedAt: Date,
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);
MessageSchema.index({ conversation: 1, createdAt: -1 });
MessageSchema.index({ conversation: 1, updatedAt: 1 });

export const Message: Model<IMessage> = defineModel<IMessage>("Message", MessageSchema);

/** How far each user has read each room (for unread counts). */
export interface IChatRead {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  conversation: Types.ObjectId;
  lastReadAt: Date;
}

const ChatReadSchema = new Schema<IChatRead>({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true },
  conversation: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
  lastReadAt: { type: Date, required: true },
});
ChatReadSchema.index({ user: 1, conversation: 1 }, { unique: true });

export const ChatRead: Model<IChatRead> = defineModel<IChatRead>("ChatRead", ChatReadSchema);
