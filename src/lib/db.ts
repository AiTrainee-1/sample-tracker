import "server-only";
import mongoose from "mongoose";
import { attachDatabasePool } from "@vercel/functions";

/**
 * Cached Mongoose connection.
 *
 * On Vercel each function instance is reused between requests, and in dev
 * Next.js hot-reloads modules, so we keep the connection on `globalThis`
 * instead of opening a new one per request.
 */
type MongooseCache = {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
};

declare global {
  var __mongoose: MongooseCache | undefined;
}

const cache: MongooseCache = (globalThis.__mongoose ??= { conn: null, promise: null });

export async function connectDB(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Add your Railway MongoDB public URL to .env.local (local) or to Vercel's Environment Variables (production).",
    );
  }
  if (/YOUR_(PASSWORD|HOST|PORT)/.test(uri)) {
    throw new Error(
      "MONGODB_URI still contains the YOUR_PASSWORD / YOUR_HOST / YOUR_PORT placeholders. Paste Railway's MONGO_PUBLIC_URL into .env.local (it overrides .env).",
    );
  }

  if (!cache.promise) {
    cache.promise = mongoose
      .connect(uri, {
        dbName: process.env.MONGODB_DB || "sample-tracker",
        // Railway's (and Atlas') root user authenticates against "admin". Without this the
        // driver would try to authenticate against `dbName` and fail with "Authentication failed".
        ...(/[?&]authSource=/i.test(uri) ? {} : { authSource: "admin" }),
        bufferCommands: false,
        maxPoolSize: 10,
        maxIdleTimeMS: 5_000,
        serverSelectionTimeoutMS: 10_000,
        appName: "sample-tracker",
      })
      .then((m) => {
        // Lets Vercel Fluid compute close idle connections cleanly (no-op elsewhere).
        attachDatabasePool(m.connection.getClient());
        return m;
      });
  }

  try {
    cache.conn = await cache.promise;
  } catch (error) {
    cache.promise = null;
    throw error;
  }

  return cache.conn;
}
