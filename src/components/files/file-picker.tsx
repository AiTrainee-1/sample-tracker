"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { CloudUpload, LoaderCircle, X } from "lucide-react";
import { toast } from "sonner";
import { FILE_LIMITS, type FileKind } from "@/lib/domain";
import { cn, formatBytes } from "@/lib/format";
import type { FileView } from "@/lib/types";
import { fileIcon } from "./file-list";
import { uploadFile } from "./upload";

type Pending = { key: string; name: string; size: number; progress: number };

/**
 * Drag-and-drop multi-file uploader for forms. Files upload as soon as they are
 * picked; the form receives the stored file ids as a JSON array in a hidden
 * input called `name`.
 */
export function FilePicker({
  name,
  kind,
  defaultFiles = [],
  accept,
  hint,
  onChange,
  onBusyChange,
  compact = false,
}: {
  name: string;
  kind: FileKind;
  defaultFiles?: FileView[];
  accept?: string;
  hint?: string;
  onChange?: (files: FileView[]) => void;
  /** Called with true while any file is still uploading (e.g. to hold the form's submit button). */
  onBusyChange?: (busy: boolean) => void;
  compact?: boolean;
}) {
  const [files, setFiles] = useState<FileView[]>(defaultFiles);
  const [pending, setPending] = useState<Pending[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const busy = pending.length > 0;
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  const update = (next: FileView[]) => {
    setFiles(next);
    onChange?.(next);
  };

  const add = async (list: FileList | File[]) => {
    const picked = Array.from(list);
    let current = files;
    await Promise.all(
      picked.map(async (file) => {
        const key = `${file.name}-${file.size}-${Math.random()}`;
        if (file.size > FILE_LIMITS[kind]) {
          toast.error(`${file.name} is larger than ${Math.round(FILE_LIMITS[kind] / 1024 / 1024)} MB`);
          return;
        }
        setPending((p) => [...p, { key, name: file.name, size: file.size, progress: 0 }]);
        try {
          const stored = await uploadFile(file, kind, { onProgress: (r) => setPending((p) => p.map((x) => (x.key === key ? { ...x, progress: r } : x))) });
          current = [...current, stored];
          update(current);
        } catch (error) {
          toast.error(`${file.name}: ${error instanceof Error ? error.message : "upload failed"}`);
        } finally {
          setPending((p) => p.filter((x) => x.key !== key));
        }
      }),
    );
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length) void add(e.dataTransfer.files);
  };

  return (
    <div>
      <input type="hidden" name={name} value={JSON.stringify(files.map((f) => f.id))} />
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed px-4 text-center transition-colors",
          compact ? "py-4" : "py-7",
          over ? "border-brand bg-brand/5" : "border-ink-200 bg-white/60 hover:border-brand/50 hover:bg-brand/[0.03]",
        )}
      >
        <CloudUpload className={cn("text-brand", compact ? "size-5" : "size-7")} aria-hidden />
        <span className="text-sm font-semibold text-ink-800">
          Drop files here or <span className="text-brand underline">browse</span>
        </span>
        <span className="text-xs text-ink-400">{hint ?? `PDF, Word, Excel, images and more · up to ${Math.round(FILE_LIMITS[kind] / 1024 / 1024)} MB each`}</span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept={accept}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void add(e.target.files);
          e.target.value = "";
        }}
      />

      {(files.length > 0 || pending.length > 0) && (
        <ul className="mt-3 space-y-1.5">
          {files.map((f) => {
            const { Icon, tone } = fileIcon(f.name, f.type);
            return (
              <li key={f.id} className="flex items-center gap-3 rounded-xl border border-ink-100 bg-white px-3 py-2">
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-4", tone)}>
                  <Icon />
                </span>
                <a href={f.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium text-ink-800 hover:text-brand">
                  {f.name}
                </a>
                <span className="text-[11px] text-ink-400 tabular-nums">{formatBytes(f.size)}</span>
                <button
                  type="button"
                  onClick={() => update(files.filter((x) => x.id !== f.id))}
                  className="grid size-7 place-items-center rounded-lg text-ink-400 hover:bg-rose-50 hover:text-rose-600"
                  aria-label={`Remove ${f.name}`}
                >
                  <X className="size-4" />
                </button>
              </li>
            );
          })}
          {pending.map((p) => (
            <li key={p.key} className="rounded-xl border border-brand/20 bg-brand/[0.03] px-3 py-2">
              <div className="flex items-center gap-3">
                <LoaderCircle className="size-4 animate-spin text-brand" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm text-ink-700">{p.name}</span>
                <span className="text-[11px] text-ink-500 tabular-nums">{Math.round(p.progress * 100)}%</span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-100">
                <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.max(4, p.progress * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
