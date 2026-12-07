import "server-only";
// Uploaded files live in MongoDB GridFS (bucket "uploads"), so no extra storage
// service is needed. Uploads arrive in chunks of UPLOAD_CHUNK_BYTES (works on
// Vercel's 4.5 MB request limit) and are assembled into GridFS on the last one.
import mongoose, { Types } from "mongoose";
import type { Db, GridFSBucket } from "mongodb";
import { connectDB } from "@/lib/db";
import { FILE_LIMITS, UPLOAD_CHUNK_BYTES, type FileKind } from "@/lib/domain";
import type { FileView } from "@/lib/types";

const BUCKET = "uploads";

async function db(): Promise<Db> {
  await connectDB();
  return mongoose.connection.db as unknown as Db;
}

export async function bucket(): Promise<GridFSBucket> {
  return new mongoose.mongo.GridFSBucket((await db()) as never, { bucketName: BUCKET }) as unknown as GridFSBucket;
}

let indexesReady: Promise<unknown> | null = null;
async function sessions() {
  const d = await db();
  // Abandoned uploads clean themselves up after a day.
  indexesReady ??= Promise.all([
    d.collection("upload_sessions").createIndex({ createdAt: 1 }, { expireAfterSeconds: 86_400 }),
    d.collection("upload_parts").createIndex({ createdAt: 1 }, { expireAfterSeconds: 86_400 }),
    d.collection("upload_parts").createIndex({ upload: 1, index: 1 }, { unique: true }),
  ]).catch((e) => {
    indexesReady = null;
    throw e;
  });
  await indexesReady;
  return { sessions: d.collection("upload_sessions"), parts: d.collection("upload_parts") };
}

/* ------------------------------------------------------------------ rules */

const BLOCKED_EXT = /\.(exe|bat|cmd|com|msi|scr|ps1|vbs|js|mjs|jar|apk|dll|sh|html?|svg|xhtml)$/i;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/heic", "image/heif"]);

/** Checks a requested upload; returns an error message or null. */
export function checkUpload(kind: FileKind, name: string, size: number, type: string): string | null {
  if (!name || name.length > 200) return "File name is missing or too long";
  if (!Number.isFinite(size) || size <= 0) return "The file is empty";
  const limit = FILE_LIMITS[kind];
  if (size > limit) return `File is larger than ${Math.round(limit / 1024 / 1024)} MB`;
  if (kind === "chat-image" && !IMAGE_TYPES.has(type)) return "Only PNG, JPEG, GIF, WebP or HEIC images can be sent";
  if (kind === "chat-voice" && !type.startsWith("audio/")) return "Voice notes must be audio";
  if ((kind === "techpack" || kind === "costing") && BLOCKED_EXT.test(name)) return "This file type is not allowed";
  return null;
}

/** File types the browser may show inline; everything else downloads. */
export function isInlineType(type: string) {
  return IMAGE_TYPES.has(type) || type.startsWith("audio/") || type === "application/pdf" || type === "video/mp4" || type === "video/webm";
}

/* --------------------------------------------------------------- uploads */

export type UploadOwner = { id: string; name: string };

export async function startUpload(owner: UploadOwner, input: { kind: FileKind; name: string; size: number; type: string }) {
  const { sessions: col } = await sessions();
  const chunks = Math.max(1, Math.ceil(input.size / UPLOAD_CHUNK_BYTES));
  const res = await col.insertOne({
    owner: new Types.ObjectId(owner.id),
    ownerName: owner.name,
    kind: input.kind,
    name: input.name,
    size: input.size,
    type: input.type || "application/octet-stream",
    chunks,
    createdAt: new Date(),
  });
  return { uploadId: String(res.insertedId), chunkSize: UPLOAD_CHUNK_BYTES, chunks };
}

type Session = { _id: Types.ObjectId; owner: Types.ObjectId; ownerName: string; kind: FileKind; name: string; size: number; type: string; chunks: number };

/**
 * Stores chunk `index`. When every chunk is in, assembles the file into GridFS
 * and returns it; otherwise returns null.
 */
export async function putChunk(owner: UploadOwner, uploadId: string, index: number, data: Buffer): Promise<{ file: FileView | null; error?: string }> {
  if (!Types.ObjectId.isValid(uploadId)) return { file: null, error: "Upload not found" };
  const { sessions: col, parts } = await sessions();
  const session = (await col.findOne({ _id: new Types.ObjectId(uploadId) })) as Session | null;
  if (!session || String(session.owner) !== owner.id) return { file: null, error: "Upload not found or expired" };
  if (!Number.isInteger(index) || index < 0 || index >= session.chunks) return { file: null, error: "Bad chunk index" };
  if (data.length > UPLOAD_CHUNK_BYTES || data.length === 0) return { file: null, error: "Bad chunk size" };

  await parts.updateOne(
    { upload: session._id, index },
    { $set: { upload: session._id, index, data, size: data.length, createdAt: new Date() } },
    { upsert: true },
  );
  const have = await parts.countDocuments({ upload: session._id });
  if (have < session.chunks) return { file: null };

  // All chunks are in: check the total and write the file.
  const all = await parts.find({ upload: session._id }, { projection: { index: 1, size: 1 } }).sort({ index: 1 }).toArray();
  const total = all.reduce((n, p) => n + (p.size as number), 0);
  if (total !== session.size) {
    await parts.deleteMany({ upload: session._id });
    await col.deleteOne({ _id: session._id });
    return { file: null, error: "The upload was incomplete, please try again" };
  }

  const b = await bucket();
  const uploadedAt = new Date();
  const stream = b.openUploadStream(session.name, {
    metadata: { kind: session.kind, contentType: session.type, owner: session.owner, ownerName: session.ownerName, attached: false, uploadedAt },
  });
  for (let i = 0; i < session.chunks; i++) {
    const part = await parts.findOne({ upload: session._id, index: i });
    const bin = part?.data as Buffer | { buffer: Uint8Array } | undefined;
    if (!bin) throw new Error(`Upload chunk ${i} is missing`);
    const bytes = Buffer.isBuffer(bin) ? bin : Buffer.from(bin.buffer);
    await new Promise<void>((resolve, reject) => stream.write(bytes, (err) => (err ? reject(err) : resolve())));
  }
  await new Promise<void>((resolve, reject) => {
    stream.once("finish", () => resolve());
    stream.once("error", reject);
    stream.end();
  });
  await parts.deleteMany({ upload: session._id });
  await col.deleteOne({ _id: session._id });

  const id = String(stream.id);
  return {
    file: { id, name: session.name, size: session.size, type: session.type, uploadedAt: uploadedAt.toISOString(), byName: session.ownerName, url: `/api/files/${id}` },
  };
}

/* ---------------------------------------------------------- bookkeeping */

export type StoredFile = { _id: Types.ObjectId; length: number; filename: string; uploadDate: Date; metadata?: { kind?: FileKind; contentType?: string; owner?: Types.ObjectId; ownerName?: string; attached?: boolean } };

export async function findFile(id: string): Promise<StoredFile | null> {
  if (!Types.ObjectId.isValid(id)) return null;
  const d = await db();
  return (await d.collection(`${BUCKET}.files`).findOne({ _id: new Types.ObjectId(id) })) as StoredFile | null;
}

/**
 * Looks up uploads the caller just made, so a form can only attach its own
 * fresh files of the right kind. Returns the files in the requested order.
 */
export async function claimFiles(ids: string[], ownerId: string, kinds: FileKind[]): Promise<StoredFile[]> {
  const valid = [...new Set(ids)].filter((i) => Types.ObjectId.isValid(i)).map((i) => new Types.ObjectId(i));
  if (!valid.length) return [];
  const d = await db();
  const docs = (await d
    .collection(`${BUCKET}.files`)
    .find({ _id: { $in: valid }, "metadata.owner": new Types.ObjectId(ownerId), "metadata.kind": { $in: kinds } })
    .toArray()) as StoredFile[];
  await d.collection(`${BUCKET}.files`).updateMany({ _id: { $in: docs.map((x) => x._id) } }, { $set: { "metadata.attached": true } });
  const byId = new Map(docs.map((x) => [String(x._id), x]));
  return valid.map((v) => byId.get(String(v))).filter((x): x is StoredFile => !!x);
}

export function storedToRef(f: StoredFile) {
  return {
    fileId: f._id,
    name: f.filename,
    size: f.length,
    type: f.metadata?.contentType ?? "application/octet-stream",
    uploadedAt: f.metadata && "uploadedAt" in f.metadata ? ((f.metadata as { uploadedAt: Date }).uploadedAt ?? f.uploadDate) : f.uploadDate,
    byName: f.metadata?.ownerName ?? "",
  };
}

export async function deleteFiles(ids: Array<string | Types.ObjectId>) {
  if (!ids.length) return;
  const b = await bucket();
  for (const id of ids) {
    try {
      await b.delete(new Types.ObjectId(String(id)) as never);
    } catch {
      // already gone
    }
  }
}

/** Deletes uploads that were never attached to an order or message (older than a day). */
export async function deleteOrphanFiles(): Promise<number> {
  const d = await db();
  const cutoff = new Date(Date.now() - 86_400_000);
  const orphans = await d
    .collection(`${BUCKET}.files`)
    .find({ uploadDate: { $lt: cutoff }, "metadata.attached": false }, { projection: { _id: 1 } })
    .toArray();
  await deleteFiles(orphans.map((o) => o._id as Types.ObjectId));
  return orphans.length;
}
