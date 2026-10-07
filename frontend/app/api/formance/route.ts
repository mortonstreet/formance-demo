import { connection } from "next/server";
import { formanceConfigured, formanceStackHost, LEDGER_PREFIX } from "@/lib/server/formance";

export async function GET() {
  await connection();
  return Response.json({ configured: formanceConfigured(), stack: formanceStackHost(), prefix: LEDGER_PREFIX, connector: Boolean(process.env.CONNECTOR_API_KEY) });
}
