import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { runFollowUps } from "@/lib/server/follow-ups";

// Each run reminds every merchandiser; give it time on a large order book.
export const maxDuration = 60;

function authorized(header: string | null, secret: string) {
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * GET /api/cron/follow-ups - the daily follow-up (Vercel Cron, see vercel.json).
 * Vercel sends `Authorization: Bearer $CRON_SECRET`; any other scheduler must
 * send the same header. Runs at most once per factory day.
 */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET is not set on the server" }, { status: 503 });
  if (!authorized(request.headers.get("authorization"), secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const result = await runFollowUps({ force: false });
  return Response.json(result, { status: result.error ? 500 : 200 });
}
