import { connection } from "next/server";
import { getCurrentUser } from "@/lib/dal";
import { FILE_KINDS, type FileKind } from "@/lib/domain";
import { can, type Role } from "@/lib/roles";
import { checkUpload, startUpload } from "@/lib/server/files";

function mayUpload(role: Role, kind: FileKind) {
  if (kind === "techpack") return can(role, "editOrders");
  if (kind === "costing") return can(role, "updateStages") || can(role, "editOrders");
  return can(role, "chat");
}

/** POST /api/files - starts a chunked upload. Body: { kind, name, size, type }. */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Please sign in again" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { kind?: string; name?: string; size?: number; type?: string } | null;
  const kind = body?.kind as FileKind;
  if (!body || !(FILE_KINDS as readonly string[]).includes(kind)) return Response.json({ error: "Unknown upload type" }, { status: 400 });
  if (!mayUpload(user.role, kind)) return Response.json({ error: "You cannot upload this file" }, { status: 403 });

  const name = String(body.name ?? "").trim().replace(/[\/\u0000-\u001f]/g, "_");
  const size = Number(body.size);
  const type = String(body.type ?? "").slice(0, 120) || "application/octet-stream";
  const problem = checkUpload(kind, name, size, type);
  if (problem) return Response.json({ error: problem }, { status: 400 });

  const started = await startUpload({ id: user.id, name: user.name }, { kind, name, size, type });
  return Response.json(started);
}
