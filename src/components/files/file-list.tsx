import { Download, ExternalLink, FileArchive, FileImage, FileSpreadsheet, FileText, File as FileIcon, Presentation } from "lucide-react";
import { cn, formatBytes, formatDateTime } from "@/lib/format";
import type { FileView } from "@/lib/types";

export function fileIcon(name: string, type: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (type.startsWith("image/")) return { Icon: FileImage, tone: "text-pink-600 bg-pink-50" };
  if (type === "application/pdf" || ext === "pdf") return { Icon: FileText, tone: "text-rose-600 bg-rose-50" };
  if (["xls", "xlsx", "csv", "ods"].includes(ext)) return { Icon: FileSpreadsheet, tone: "text-emerald-600 bg-emerald-50" };
  if (["doc", "docx", "odt", "rtf", "txt"].includes(ext)) return { Icon: FileText, tone: "text-blue-600 bg-blue-50" };
  if (["ppt", "pptx", "odp"].includes(ext)) return { Icon: Presentation, tone: "text-orange-600 bg-orange-50" };
  if (["zip", "rar", "7z"].includes(ext)) return { Icon: FileArchive, tone: "text-amber-600 bg-amber-50" };
  return { Icon: FileIcon, tone: "text-ink-600 bg-ink-100" };
}

/** Read-only list of stored files with open / download links. */
export function FileList({ files, empty = "No files yet.", className }: { files: FileView[]; empty?: string; className?: string }) {
  if (!files.length) return <p className={cn("text-sm text-ink-400", className)}>{empty}</p>;
  return (
    <ul className={cn("space-y-1.5", className)}>
      {files.map((f) => {
        const { Icon, tone } = fileIcon(f.name, f.type);
        return (
          <li key={f.id} className="flex items-center gap-3 rounded-xl border border-ink-100 bg-white/80 px-3 py-2">
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg [&_svg]:size-4.5", tone)}>
              <Icon />
            </span>
            <div className="min-w-0 flex-1">
              <a href={f.url} target="_blank" rel="noreferrer" className="block truncate text-sm font-semibold text-ink-800 hover:text-brand hover:underline">
                {f.name}
              </a>
              <p className="truncate text-[11px] text-ink-400">
                {formatBytes(f.size)} · {formatDateTime(f.uploadedAt)}
                {f.byName ? ` · ${f.byName}` : ""}
              </p>
            </div>
            <a href={f.url} target="_blank" rel="noreferrer" title="Open" aria-label={`Open ${f.name}`} className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700">
              <ExternalLink className="size-4" />
            </a>
            <a href={`${f.url}?download=1`} title="Download" aria-label={`Download ${f.name}`} className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700">
              <Download className="size-4" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
