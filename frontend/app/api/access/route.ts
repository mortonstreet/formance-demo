import { connection } from "next/server";
import { canEdit, editProtected, lock, unlock } from "@/lib/server/access";

export async function GET() {
  await connection();
  return Response.json({ protected: editProtected(), canEdit: await canEdit() });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (body.action === "lock") {
    await lock();
    return Response.json({ canEdit: !editProtected() });
  }
  const ok = await unlock(String(body.key ?? ""));
  return Response.json({ canEdit: ok }, { status: ok ? 200 : 401 });
}
