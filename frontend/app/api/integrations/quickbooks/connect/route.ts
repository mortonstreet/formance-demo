import { canEdit } from "@/lib/server/access";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { authorizeUrl, configured } from "@/lib/server/quickbooks";

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  if (!(await canEdit())) return Response.redirect(`${origin}/#integrations`, 302);
  if (!configured()) return Response.redirect(`${origin}/#integrations`, 302);
  const state = randomBytes(16).toString("hex");
  (await cookies()).set("qbo_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 });
  return Response.redirect(authorizeUrl(origin, state), 302);
}
