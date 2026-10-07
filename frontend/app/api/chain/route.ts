import { canEdit, viewOnly } from "@/lib/server/access";
import { connection } from "next/server";
import { chainStatus, setupToken } from "@/lib/server/chain";

export async function GET() {
  await connection();
  try {
    return Response.json(await chainStatus());
  } catch (e) {
    return Response.json({ configured: true, error: (e as Error).message });
  }
}

export async function POST() {
  if (!(await canEdit())) return viewOnly();
  try {
    const token = await setupToken();
    return Response.json({ token, ...(await chainStatus()) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
