// Chat view models shared by the server (sync route, actions) and the chat UI.
// Pure: no server-only imports.

export type ChatPerson = { id: string; name: string; role: string };

export type RoomView = {
  id: string;
  key: string;
  kind: "team" | "direct";
  /** "Team chat" or the other person's name. */
  title: string;
  /** The other person in a direct room. */
  other: ChatPerson | null;
  members: number;
  lastMessageAt: string | null;
  lastMessagePreview: string;
  unread: number;
};

export type AttachmentView = {
  id: string;
  kind: "image" | "voice";
  name: string;
  size: number;
  type: string;
  url: string;
  duration: number | null;
};

export type ReactionView = { emoji: string; count: number; mine: boolean; names: string[] };

export type MessageView = {
  id: string;
  conversationId: string;
  sender: ChatPerson;
  text: string;
  mentions: Array<{ id: string; name: string }>;
  attachments: AttachmentView[];
  replyTo: { id: string; senderName: string; preview: string } | null;
  forwardedFrom: { senderName: string } | null;
  reactions: ReactionView[];
  deleted: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SyncResponse = {
  rooms: RoomView[];
  /** The room the messages belong to (the team room when none was asked for). */
  roomId: string;
  messages: MessageView[];
  /** Older messages exist before the first one returned (history pages only). */
  hasMore: boolean;
  serverTime: string;
};

/** Attachment the composer has uploaded and wants to send. */
export type OutgoingAttachment = { id: string; kind: "image" | "voice"; duration?: number };

export type SendMessageInput = {
  conversationId: string;
  text: string;
  mentionIds: string[];
  attachments: OutgoingAttachment[];
  replyToId?: string | null;
};

/** One-line preview of a message ("📷 Photo", "🎤 Voice note 0:12" …). */
export function messagePreview(m: { text: string; attachments: Array<{ kind: string; duration?: number | null }>; deleted?: boolean }): string {
  if (m.deleted) return "Message deleted";
  const text = m.text.replace(/\s+/g, " ").trim();
  if (text) return text.slice(0, 120);
  const voice = m.attachments.find((a) => a.kind === "voice");
  if (voice) return `🎤 Voice note${voice.duration ? ` ${formatDuration(voice.duration)}` : ""}`;
  const images = m.attachments.filter((a) => a.kind === "image").length;
  if (images) return images > 1 ? `📷 ${images} photos` : "📷 Photo";
  return "";
}

/** 75 -> "1:15". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
