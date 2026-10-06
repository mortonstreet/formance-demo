import { connection } from "next/server";
import { companyName, configured, environment, session } from "@/lib/server/quickbooks";

export async function GET() {
  await connection();
  if (!configured()) return Response.json({ configured: false, connected: false, environment });
  try {
    const s = await session();
    if (!s) return Response.json({ configured: true, connected: false, environment });
    return Response.json({ configured: true, connected: true, environment, realmId: s.realmId, company: await companyName(s) });
  } catch (e) {
    return Response.json({ configured: true, connected: false, environment, error: (e as Error).message });
  }
}
