import { Readable } from "node:stream";
import { connection } from "next/server";
import { Types } from "mongoose";
import { getCurrentUser } from "@/lib/dal";
import { bucket, findFile, isInlineType } from "@/lib/server/files";

/**
 * GET /api/files/:id - streams a stored file to any signed-in user.
 * Supports Range requests (needed for audio seeking in Safari). `?download=1`
 * forces a download. Files are sandboxed so an uploaded document can never run
 * script on this site.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Please sign in", { status: 401 });

  const { id } = await params;
  const file = await findFile(id);
  if (!file) return new Response("File not found", { status: 404 });

  const type = file.metadata?.contentType ?? "application/octet-stream";
  const url = new URL(request.url);
  const inline = isInlineType(type) && url.searchParams.get("download") !== "1";
  const encoded = encodeURIComponent(file.filename).replace(/['()]/g, escape);
  const headers = new Headers({
    "Content-Type": type,
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encoded}`,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'",
    "Cache-Control": "private, max-age=86400, immutable",
    "Accept-Ranges": "bytes",
  });

  const size = file.length;
  const range = request.headers.get("range");
  const b = await bucket();
  const objectId = new Types.ObjectId(id) as never;

  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    let start = m && m[1] ? Number(m[1]) : NaN;
    let end = m && m[2] ? Number(m[2]) : size - 1;
    if (m && !m[1] && m[2]) {
      start = Math.max(0, size - Number(m[2]));
      end = size - 1;
    }
    if (!Number.isFinite(start) || start > end || start >= size) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    end = Math.min(end, size - 1);
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(end - start + 1));
    const stream = b.openDownloadStream(objectId, { start, end: end + 1 });
    return new Response(Readable.toWeb(stream as unknown as Readable) as ReadableStream, { status: 206, headers });
  }

  headers.set("Content-Length", String(size));
  const stream = b.openDownloadStream(objectId);
  return new Response(Readable.toWeb(stream as unknown as Readable) as ReadableStream, { status: 200, headers });
}
