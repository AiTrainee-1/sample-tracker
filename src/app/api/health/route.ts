import mongoose from "mongoose";
import { connection } from "next/server";
import { connectDB } from "@/lib/db";

/** GET /api/health - quick check that the app can reach MongoDB on Railway. */
export async function GET() {
  await connection(); // always run at request time

  const started = Date.now();
  try {
    await connectDB();
    await mongoose.connection.db!.admin().ping();
    return Response.json({
      status: "ok",
      database: "connected",
      dbName: mongoose.connection.name,
      latencyMs: Date.now() - started,
    });
  } catch (error) {
    console.error("[health] database check failed", error);
    return Response.json(
      {
        status: "error",
        database: "unreachable",
        error: error instanceof Error ? error.name : "UnknownError",
        hint: "Check MONGODB_URI (use Railway's public proxy URL) and that the Railway MongoDB service is running.",
      },
      { status: 503 },
    );
  }
}
