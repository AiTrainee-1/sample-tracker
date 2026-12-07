import type { Metadata } from "next";
import { ChatApp } from "@/components/chat/chat-app";
import { requirePermission } from "@/lib/dal";
import { chatPeople, isObjectIdString, syncForUser } from "@/lib/server/chat";
import { getPeople } from "@/lib/server/data";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("chat");
  const sp = await searchParams;
  const c = firstParam(sp.c);
  const m = firstParam(sp.m);
  const roomParam = isObjectIdString(c) ? c : null;

  const [initial, people] = await Promise.all([syncForUser(user, { conversationId: roomParam }), getPeople()]);

  return (
    <div className="h-[calc(100dvh-3.5rem-var(--bottom-nav))] md:h-[calc(100dvh-3.5rem-3rem-var(--bottom-nav))]">
      <ChatApp
        key={`${roomParam ?? ""}:${m ?? ""}`}
        me={{ id: user.id, name: user.name, role: user.role }}
        people={chatPeople(people).filter((p) => p.id !== user.id)}
        initial={initial}
        initialFocus={isObjectIdString(m) ? m : null}
        initialView={roomParam ? "chat" : "list"}
      />
    </div>
  );
}
