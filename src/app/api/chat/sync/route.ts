import { connection } from "next/server";
import { getCurrentUser } from "@/lib/dal";
import { can } from "@/lib/roles";
import { syncForUser } from "@/lib/server/chat";

/**
 * GET /api/chat/sync?c=<roomId>&since=<iso>&before=<iso>
 *   no since/before: the latest page of the room
 *   since:           messages created or changed since then (polling)
 *   before:          the page of older messages before that time
 * Always returns the user's rooms with unread counts.
 */
export async function GET(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Please sign in again" }, { status: 401 });
  if (!can(user.role, "chat")) return Response.json({ error: "Chat is for merchandisers and MDs" }, { status: 403 });

  const params = new URL(request.url).searchParams;
  try {
    const data = await syncForUser(user, { conversationId: params.get("c"), since: params.get("since"), before: params.get("before") });
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[chat] sync failed", error);
    return Response.json({ error: "Could not load messages" }, { status: 500 });
  }
}
