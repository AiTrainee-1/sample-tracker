"use server";

import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { requirePermission } from "@/lib/dal";
import { REACTIONS } from "@/lib/domain";
import { messagePreview, type MessageView, type SendMessageInput } from "@/lib/chat-types";
import { ChatRead, Conversation, Message, type IAttachment, type IConversation, type IMessage } from "@/lib/models/chat";
import { chatPeople, directRoom, isObjectIdString, loadRoom, toMessageView } from "@/lib/server/chat";
import { getPeople } from "@/lib/server/data";
import { claimFiles } from "@/lib/server/files";
import { notify } from "@/lib/server/notify";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const MAX_TEXT = 4000;
const MAX_ATTACHMENTS = 10;

async function bumpRoom(roomId: Types.ObjectId | string, m: Pick<IMessage, "text" | "attachments" | "createdAt">) {
  await Conversation.updateOne(
    { _id: roomId },
    { $set: { lastMessageAt: m.createdAt, lastMessagePreview: messagePreview({ text: m.text, attachments: m.attachments }).slice(0, 140) } },
  );
}

async function markReadAt(userId: string, roomId: Types.ObjectId | string, at: Date) {
  await ChatRead.updateOne({ user: userId, conversation: roomId }, { $max: { lastReadAt: at } }, { upsert: true });
}

/** Members who may be @mentioned in a room: everyone in the team room, the other person in a direct room. */
function mentionable(room: IConversation, people: Awaited<ReturnType<typeof getPeople>>) {
  const all = chatPeople(people);
  if (room.kind === "team") return all;
  const members = new Set(room.members.map(String));
  return all.filter((p) => members.has(p.id));
}

export async function sendMessage(input: SendMessageInput): Promise<Result<{ message: MessageView }>> {
  const user = await requirePermission("chat");
  const room = await loadRoom(input?.conversationId, user);
  if (!room) return { ok: false, error: "This chat is not available" };

  const text = String(input.text ?? "").replace(/\r\n/g, "\n").trim();
  if (text.length > MAX_TEXT) return { ok: false, error: `Messages can be up to ${MAX_TEXT} characters` };
  const wanted = (Array.isArray(input.attachments) ? input.attachments : []).slice(0, MAX_ATTACHMENTS);
  if (!text && !wanted.length) return { ok: false, error: "Type a message first" };

  await connectDB();
  const people = await getPeople();

  // Attachments: only this user's own fresh chat uploads.
  const stored = await claimFiles(
    wanted.map((a) => a.id),
    user.id,
    ["chat-image", "chat-voice"],
  );
  const durations = new Map(wanted.map((a) => [a.id, a.duration]));
  const attachments: IAttachment[] = stored.map((f) => {
    const voice = f.metadata?.kind === "chat-voice";
    const d = Number(durations.get(String(f._id)));
    return {
      fileId: f._id,
      kind: voice ? "voice" : "image",
      name: f.filename,
      size: f.length,
      type: f.metadata?.contentType ?? "application/octet-stream",
      ...(voice && Number.isFinite(d) ? { duration: Math.max(0, Math.min(3600, Math.round(d))) } : {}),
    };
  });
  if (!text && !attachments.length) return { ok: false, error: "The attachment could not be found. Please upload it again." };

  // Mentions: members of this room whose "@Name" is still in the text.
  const ids = new Set((Array.isArray(input.mentionIds) ? input.mentionIds : []).filter(isObjectIdString));
  const mentions = mentionable(room, people).filter((p) => ids.has(p.id) && p.id !== user.id && text.includes(`@${p.name}`));

  // Reply: a message from the same room.
  let replyTo: IMessage["replyTo"] = null;
  if (input.replyToId && isObjectIdString(input.replyToId)) {
    const original = await Message.findOne({ _id: input.replyToId, conversation: room._id }).lean();
    if (original)
      replyTo = {
        id: original._id,
        senderName: people.get(String(original.sender))?.name ?? original.senderName,
        preview: messagePreview({ text: original.text, attachments: original.attachments, deleted: !!original.deletedAt }).slice(0, 140),
      };
  }

  const doc = await Message.create({
    conversation: room._id,
    sender: user.id,
    senderName: user.name,
    senderRole: user.role,
    text,
    mentions: mentions.map((p) => new Types.ObjectId(p.id)),
    attachments,
    replyTo,
    reactions: [],
  });
  await Promise.all([bumpRoom(room._id, doc), markReadAt(user.id, room._id, doc.createdAt)]);

  if (mentions.length) {
    const where = room.kind === "team" ? "in Team chat" : "in a direct message";
    await notify(
      mentions.map((p) => p.id),
      {
        kind: "mention",
        title: `${user.name} mentioned you ${where}`,
        body: messagePreview({ text, attachments }),
        href: `/chat?c=${room._id}&m=${doc._id}`,
        fromName: user.name,
      },
    );
  }

  return { ok: true, message: toMessageView(doc.toObject() as IMessage, user.id, people) };
}

export async function toggleReaction(messageId: string, emoji: string): Promise<Result<{ message: MessageView }>> {
  const user = await requirePermission("chat");
  if (!isObjectIdString(messageId) || !(REACTIONS as readonly string[]).includes(emoji)) return { ok: false, error: "Unknown reaction" };
  await connectDB();
  const msg = await Message.findById(messageId).lean();
  if (!msg || msg.deletedAt || !(await loadRoom(String(msg.conversation), user))) return { ok: false, error: "Message not found" };

  const mine = msg.reactions.some((r) => r.emoji === emoji && String(r.user) === user.id);
  const updated = await Message.findByIdAndUpdate(
    messageId,
    mine
      ? { $pull: { reactions: { emoji, user: new Types.ObjectId(user.id) } } }
      : { $push: { reactions: { emoji, user: new Types.ObjectId(user.id), userName: user.name } } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) return { ok: false, error: "Message not found" };
  return { ok: true, message: toMessageView(updated as IMessage, user.id, await getPeople()) };
}

export async function forwardMessage(messageId: string, targets: { conversationIds?: string[]; userIds?: string[] }): Promise<Result<{ count: number }>> {
  const user = await requirePermission("chat");
  if (!isObjectIdString(messageId)) return { ok: false, error: "Message not found" };
  await connectDB();
  const source = await Message.findById(messageId).lean();
  if (!source || source.deletedAt || !(await loadRoom(String(source.conversation), user))) return { ok: false, error: "Message not found" };

  const people = await getPeople();
  const rooms = new Map<string, IConversation>();
  for (const id of (targets?.conversationIds ?? []).slice(0, 20)) {
    const room = await loadRoom(id, user);
    if (room) rooms.set(String(room._id), room);
  }
  const allowed = new Set(chatPeople(people).map((p) => p.id));
  for (const id of (targets?.userIds ?? []).slice(0, 20)) {
    if (!isObjectIdString(id) || id === user.id || !allowed.has(id)) continue;
    const room = await directRoom(user, id);
    rooms.set(String(room._id), room);
  }
  if (!rooms.size) return { ok: false, error: "Choose where to forward the message" };

  const originalSender = source.forwardedFrom?.senderName || people.get(String(source.sender))?.name || source.senderName;
  const now = new Date();
  for (const room of rooms.values()) {
    const doc = await Message.create({
      conversation: room._id,
      sender: user.id,
      senderName: user.name,
      senderRole: user.role,
      text: source.text,
      mentions: [],
      attachments: source.attachments,
      forwardedFrom: { senderName: originalSender },
      reactions: [],
    });
    await Promise.all([bumpRoom(room._id, doc), markReadAt(user.id, room._id, now)]);
  }
  return { ok: true, count: rooms.size };
}

export async function deleteMessage(messageId: string): Promise<Result<{ message: MessageView }>> {
  const user = await requirePermission("chat");
  if (!isObjectIdString(messageId)) return { ok: false, error: "Message not found" };
  await connectDB();
  const updated = await Message.findOneAndUpdate(
    { _id: messageId, sender: user.id, deletedAt: null },
    { $set: { deletedAt: new Date(), text: "", attachments: [], mentions: [], reactions: [] } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) return { ok: false, error: "You can only delete your own messages" };
  const room = await Conversation.findById(updated.conversation).select("lastMessageAt").lean();
  if (room?.lastMessageAt && +room.lastMessageAt === +updated.createdAt) await Conversation.updateOne({ _id: room._id }, { $set: { lastMessagePreview: "Message deleted" } });
  return { ok: true, message: toMessageView(updated as IMessage, user.id, await getPeople()) };
}

export async function markRead(conversationId: string): Promise<void> {
  const user = await requirePermission("chat");
  const room = await loadRoom(conversationId, user);
  if (!room) return;
  await markReadAt(user.id, room._id, new Date());
}

export async function openDirect(userId: string): Promise<Result<{ conversationId: string }>> {
  const user = await requirePermission("chat");
  if (!isObjectIdString(userId) || userId === user.id) return { ok: false, error: "Choose someone else" };
  await connectDB();
  const people = await getPeople();
  if (!chatPeople(people).some((p) => p.id === userId)) return { ok: false, error: "That person cannot use chat" };
  const room = await directRoom(user, userId);
  return { ok: true, conversationId: String(room._id) };
}
