import { connection } from "next/server";
import { getCurrentUser } from "@/lib/dal";
import { can } from "@/lib/roles";
import { unreadChat } from "@/lib/server/chat";
import { unreadNotifications } from "@/lib/server/notify";

/** GET /api/pulse - unread counts for the shell badges (notifications + chat). */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Please sign in again" }, { status: 401 });
  try {
    const [notifications, chat] = await Promise.all([
      can(user.role, "notifications") ? unreadNotifications(user.id) : Promise.resolve(0),
      can(user.role, "chat") ? unreadChat(user) : Promise.resolve(0),
    ]);
    return Response.json({ notifications, chat }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[pulse] failed", error);
    return Response.json({ notifications: 0, chat: 0 }, { status: 500 });
  }
}
