// Lightweight edit protection for a public demo: anyone with the link can view,
// only people holding the presenter key can change data. No user accounts.
//   DEMO_EDIT_KEY   presenter key; when unset, editing is open.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const KEY = process.env.DEMO_EDIT_KEY ?? "";
const COOKIE = "lab_edit";
const token = () => createHmac("sha256", KEY).update("formance-lab:editor").digest("hex");

export const editProtected = () => Boolean(KEY);

export async function canEdit() {
  if (!KEY) return true;
  const v = (await cookies()).get(COOKIE)?.value ?? "";
  const t = token();
  return v.length === t.length && timingSafeEqual(Buffer.from(v), Buffer.from(t));
}

export async function unlock(key: string) {
  if (!KEY || key.length !== KEY.length || !timingSafeEqual(Buffer.from(key), Buffer.from(KEY))) return false;
  (await cookies()).set(COOKIE, token(), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return true;
}

export async function lock() {
  (await cookies()).delete(COOKIE);
}

export const viewOnly = () => Response.json({ error: "View only. Unlock with the presenter key to make changes." }, { status: 403 });
