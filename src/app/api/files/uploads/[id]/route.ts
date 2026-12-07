import { connection } from "next/server";
import { getCurrentUser } from "@/lib/dal";
import { putChunk } from "@/lib/server/files";

/** PUT /api/files/uploads/:id?index=N - one chunk (raw bytes). Returns { file } once the last chunk is in. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Please sign in again" }, { status: 401 });
  const { id } = await params;
  const index = Number(new URL(request.url).searchParams.get("index"));
  const data = Buffer.from(await request.arrayBuffer());
  try {
    const res = await putChunk({ id: user.id, name: user.name }, id, index, data);
    if (res.error) return Response.json({ error: res.error }, { status: 400 });
    return Response.json({ file: res.file });
  } catch (error) {
    console.error("[files] chunk failed", error);
    return Response.json({ error: "Upload failed, please try again" }, { status: 500 });
  }
}
