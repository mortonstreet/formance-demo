import { clear } from "@/lib/server/quickbooks";

export async function POST() {
  await clear();
  return Response.json({ ok: true });
}
