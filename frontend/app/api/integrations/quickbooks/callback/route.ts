import { cookies } from "next/headers";
import { exchangeCode } from "@/lib/server/quickbooks";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const expected = jar.get("qbo_state")?.value;
  jar.delete("qbo_state");
  const code = url.searchParams.get("code");
  const realmId = url.searchParams.get("realmId");
  if (!code || !realmId || !expected || url.searchParams.get("state") !== expected) {
    return Response.redirect(`${url.origin}/?qbo=error#integrations`, 302);
  }
  try {
    await exchangeCode(code, realmId, url.origin);
    return Response.redirect(`${url.origin}/?qbo=connected#integrations`, 302);
  } catch {
    return Response.redirect(`${url.origin}/?qbo=error#integrations`, 302);
  }
}
