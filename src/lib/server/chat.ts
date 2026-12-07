import "server-only";
// Chat rooms and messages: one open team room for every merchandiser and MD,
// plus one-to-one rooms. Read by the /api/chat/sync route, the chat page and
// the chat Server Actions.
import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import type { CurrentUser } from "@/lib/dal";
import { REACTIONS, TEAM_CHAT_KEY } from "@/lib/domain";
import type { ChatPerson, MessageView, ReactionView, RoomView, SyncResponse } from "@/lib/chat-types";
import { ChatRead, Conversation, Message, type IConversation, type IMessage } from "@/lib/models/chat";
import { can } from "@/lib/roles";
import { getPeople } from "@/lib/server/data";

type People = Awaited<ReturnType<typeof getPeople>>;
type ChatUser = Pick<CurrentUser, "id" | "name" | "role">;

const HISTORY_PAGE = 60;
/** Overlap for `since` polling so writes stamped by a slightly-behind clock are not missed. */
const SINCE_OVERLAP_MS = 5_000;
const MAX_UNREAD = 99;

export const isObjectIdString = (v: unknown): v is string => typeof v === "string" && /^[a-f\d]{24}$/i.test(v);

export function directKey(a: string, b: string): string {
  return `dm:${[a, b].sort().join(":")}`;
}

/** Active merchandisers and MDs (everyone in the team room). */
export function chatPeople(people: People): ChatPerson[] {
  return [...people.values()]
    .filter((p) => p.active && (p.role === "merchandiser" || p.role === "md"))
    .map((p) => ({ id: p.id, name: p.name, role: p.role }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function ensureTeamRoom(): Promise<IConversation> {
  await connectDB();
  const filter = { key: TEAM_CHAT_KEY };
  try {
    const doc = await Conversation.findOneAndUpdate(filter, { $setOnInsert: { key: TEAM_CHAT_KEY, kind: "team", members: [] } }, { upsert: true, returnDocument: "after" }).lean();
    return doc as IConversation;
  } catch (error) {
    // Two first visits at once: the unique key rejects the second insert.
    if ((error as { code?: number }).code !== 11000) throw error;
    return (await Conversation.findOne(filter).lean()) as IConversation;
  }
}

export function isMember(room: Pick<IConversation, "kind" | "members">, user: ChatUser): boolean {
  if (!can(user.role, "chat")) return false;
  return room.kind === "team" || room.members.some((m) => String(m) === user.id);
}

/** The room if the user may read and write in it. */
export async function loadRoom(conversationId: string, user: ChatUser): Promise<IConversation | null> {
  if (!isObjectIdString(conversationId)) return null;
  await connectDB();
  const room = await Conversation.findById(conversationId).lean();
  return room && isMember(room as IConversation, user) ? (room as IConversation) : null;
}

/** Opens (or creates) the one-to-one room between two users. */
export async function directRoom(user: ChatUser, otherId: string): Promise<IConversation> {
  await connectDB();
  const key = directKey(user.id, otherId);
  try {
    const doc = await Conversation.findOneAndUpdate(
      { key },
      { $setOnInsert: { key, kind: "direct", members: [new Types.ObjectId(user.id), new Types.ObjectId(otherId)] } },
      { upsert: true, returnDocument: "after" },
    ).lean();
    return doc as IConversation;
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    return (await Conversation.findOne({ key }).lean()) as IConversation;
  }
}

/* ------------------------------------------------------------------ views */

export function toMessageView(m: IMessage, meId: string, people: People): MessageView {
  const deleted = !!m.deletedAt;
  const groups = new Map<string, ReactionView>();
  for (const r of deleted ? [] : (m.reactions ?? [])) {
    const g = groups.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false, names: [] };
    g.count++;
    if (String(r.user) === meId) g.mine = true;
    g.names.push(people.get(String(r.user))?.name ?? r.userName ?? "Someone");
    groups.set(r.emoji, g);
  }
  const order = REACTIONS as readonly string[];
  const senderId = String(m.sender);
  return {
    id: String(m._id),
    conversationId: String(m.conversation),
    sender: { id: senderId, name: people.get(senderId)?.name ?? m.senderName, role: m.senderRole },
    text: deleted ? "" : m.text,
    mentions: deleted ? [] : (m.mentions ?? []).map((id) => ({ id: String(id), name: people.get(String(id))?.name ?? "" })).filter((x) => x.name),
    attachments: deleted
      ? []
      : (m.attachments ?? []).map((a) => ({
          id: String(a.fileId),
          kind: a.kind,
          name: a.name,
          size: a.size,
          type: a.type,
          url: `/api/files/${a.fileId}`,
          duration: a.duration ?? null,
        })),
    replyTo: !deleted && m.replyTo?.id ? { id: String(m.replyTo.id), senderName: m.replyTo.senderName, preview: m.replyTo.preview } : null,
    forwardedFrom: !deleted && m.forwardedFrom?.senderName ? { senderName: m.forwardedFrom.senderName } : null,
    reactions: [...groups.values()].sort((a, b) => order.indexOf(a.emoji) - order.indexOf(b.emoji)),
    deleted,
    createdAt: new Date(m.createdAt).toISOString(),
    updatedAt: new Date(m.updatedAt).toISOString(),
  };
}

async function unreadIn(roomId: Types.ObjectId, userId: string, lastReadAt: Date | undefined): Promise<number> {
  return Message.countDocuments(
    {
      conversation: roomId,
      sender: { $ne: new Types.ObjectId(userId) },
      deletedAt: null,
      ...(lastReadAt ? { createdAt: { $gt: lastReadAt } } : {}),
    },
    { limit: MAX_UNREAD + 1 },
  );
}

/** Every room the user is in (team room first), with unread counts. */
export async function roomsFor(user: ChatUser, people?: People): Promise<RoomView[]> {
  if (!can(user.role, "chat")) return [];
  await connectDB();
  const [team, directs, map] = await Promise.all([
    ensureTeamRoom(),
    Conversation.find({ kind: "direct", members: new Types.ObjectId(user.id) }).sort({ lastMessageAt: -1, createdAt: -1 }).lean(),
    people ? Promise.resolve(people) : getPeople(),
  ]);
  const all = [team, ...(directs as IConversation[])];
  const reads = await ChatRead.find({ user: user.id, conversation: { $in: all.map((r) => r._id) } }).lean();
  const readAt = new Map(reads.map((r) => [String(r.conversation), r.lastReadAt]));
  const unread = await Promise.all(all.map((r) => unreadIn(r._id, user.id, readAt.get(String(r._id)))));
  const members = chatPeople(map).length;

  return all.map((r, i) => {
    const otherId = r.kind === "direct" ? r.members.map(String).find((m) => m !== user.id) : undefined;
    const other = otherId ? map.get(otherId) : undefined;
    return {
      id: String(r._id),
      key: r.key,
      kind: r.kind,
      title: r.kind === "team" ? "Team chat" : (other?.name ?? "Former user"),
      other: other ? { id: other.id, name: other.name, role: other.role } : otherId ? { id: otherId, name: "Former user", role: "" } : null,
      members: r.kind === "team" ? members : 2,
      lastMessageAt: r.lastMessageAt ? new Date(r.lastMessageAt).toISOString() : null,
      lastMessagePreview: r.lastMessagePreview ?? "",
      unread: unread[i] ?? 0,
    };
  });
}

/** Total unread chat messages (capped per room), for the nav badge. */
export async function unreadChat(user: ChatUser): Promise<number> {
  const rooms = await roomsFor(user);
  return rooms.reduce((n, r) => n + r.unread, 0);
}

export type SyncQuery = { conversationId?: string | null; since?: string | null; before?: string | null };

const validDate = (v: string | null | undefined) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Rooms plus messages for one room: latest page, an older page (`before`) or changes (`since`). */
export async function syncForUser(user: ChatUser, q: SyncQuery): Promise<SyncResponse> {
  await connectDB();
  const people = await getPeople();
  const rooms = await roomsFor(user, people);
  const room = (q.conversationId && rooms.find((r) => r.id === q.conversationId)) || rooms[0]!;
  const conversation = new Types.ObjectId(room.id);
  const since = validDate(q.since);
  const before = validDate(q.before);

  let docs: IMessage[];
  let hasMore = false;
  if (since) {
    docs = (await Message.find({ conversation, updatedAt: { $gt: new Date(since.getTime() - SINCE_OVERLAP_MS) } })
      .sort({ createdAt: 1 })
      .limit(300)
      .lean()) as IMessage[];
  } else {
    const page = (await Message.find({ conversation, ...(before ? { createdAt: { $lt: before } } : {}) })
      .sort({ createdAt: -1 })
      .limit(HISTORY_PAGE + 1)
      .lean()) as IMessage[];
    hasMore = page.length > HISTORY_PAGE;
    docs = page.slice(0, HISTORY_PAGE).reverse();
  }

  return {
    rooms,
    roomId: room.id,
    messages: docs.map((m) => toMessageView(m, user.id, people)),
    hasMore,
    serverTime: new Date().toISOString(),
  };
}
