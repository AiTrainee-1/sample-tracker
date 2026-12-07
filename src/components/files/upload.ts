// Browser side of the chunked upload protocol (see app/api/files).
import type { FileKind } from "@/lib/domain";
import type { FileView } from "@/lib/types";

async function json<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `Upload failed (${res.status})`);
  return body;
}

/** Uploads a file (or recorded Blob) in chunks; resolves with the stored file. */
export async function uploadFile(file: Blob, kind: FileKind, opts: { name?: string; onProgress?: (ratio: number) => void; signal?: AbortSignal } = {}): Promise<FileView> {
  const name = opts.name ?? (file instanceof File ? file.name : `upload-${Date.now()}`);
  const init = await json<{ uploadId: string; chunkSize: number; chunks: number }>(
    await fetch("/api/files", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, name, size: file.size, type: file.type || "application/octet-stream" }),
      signal: opts.signal,
    }),
  );
  opts.onProgress?.(0);
  for (let i = 0; i < init.chunks; i++) {
    const part = file.slice(i * init.chunkSize, Math.min(file.size, (i + 1) * init.chunkSize));
    const res = await json<{ file: FileView | null }>(
      await fetch(`/api/files/uploads/${init.uploadId}?index=${i}`, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: part,
        signal: opts.signal,
      }),
    );
    opts.onProgress?.((i + 1) / init.chunks);
    if (res.file) return res.file;
  }
  throw new Error("Upload did not complete");
}
