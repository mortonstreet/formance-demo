// QuickBooks Online (Intuit) OAuth 2.0 + Accounting API helpers. Server-only.
//
// Env:
//   QBO_CLIENT_ID, QBO_CLIENT_SECRET   from an app at developer.intuit.com
//   QBO_ENVIRONMENT                    "sandbox" (default) | "production"
//   QBO_REDIRECT_URI                   optional; defaults to <origin>/api/integrations/quickbooks/callback
//                                      (must be registered on the Intuit app)
// Tokens live in an AES-GCM encrypted, httpOnly cookie, so no database is needed for the demo.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { JournalLine } from "@/lib/accounting";

const ID = process.env.QBO_CLIENT_ID ?? "";
const SECRET = process.env.QBO_CLIENT_SECRET ?? "";
const ENV = process.env.QBO_ENVIRONMENT === "production" ? "production" : "sandbox";
const API = ENV === "production" ? "https://quickbooks.api.intuit.com" : "https://sandbox-quickbooks.api.intuit.com";
const APP = ENV === "production" ? "https://app.qbo.intuit.com" : "https://app.sandbox.qbo.intuit.com";
const AUTH_URL = "https://appcenter.intuit.com/connect/oauth2";
const TOKEN_URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
const COOKIE = "qbo_session";
const MINOR = "75";

export const configured = () => Boolean(ID && SECRET);
export const environment = ENV;

type Session = { access: string; refresh: string; exp: number; realmId: string };

const key = () => createHash("sha256").update(`qbo:${SECRET}`).digest();

function seal(s: Session) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(s), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

function open(v: string): Session | null {
  try {
    const raw = Buffer.from(v, "base64url");
    const d = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8"));
  } catch {
    return null;
  }
}

export function redirectUri(origin: string) {
  return process.env.QBO_REDIRECT_URI ?? `${origin}/api/integrations/quickbooks/callback`;
}

export function authorizeUrl(origin: string, state: string) {
  const q = new URLSearchParams({
    client_id: ID,
    response_type: "code",
    scope: "com.intuit.quickbooks.accounting",
    redirect_uri: redirectUri(origin),
    state,
  });
  return `${AUTH_URL}?${q}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${ID}:${SECRET}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams(body),
  });
  if (!res.ok) throw new Error(`Intuit token error ${res.status}: ${await res.text()}`);
  return (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
}

async function store(s: Session) {
  (await cookies()).set(COOKIE, seal(s), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 90 });
}

export async function exchangeCode(code: string, realmId: string, origin: string) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(origin) });
  await store({ access: t.access_token, refresh: t.refresh_token, exp: Date.now() + t.expires_in * 1000, realmId });
}

export async function session(): Promise<Session | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  const s = raw ? open(raw) : null;
  if (!s) return null;
  if (s.exp > Date.now() + 60_000) return s;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: s.refresh });
  const next = { ...s, access: t.access_token, refresh: t.refresh_token, exp: Date.now() + t.expires_in * 1000 };
  await store(next);
  return next;
}

export async function clear() {
  (await cookies()).delete(COOKIE);
}

async function qbo<T>(s: Session, method: string, path: string, body?: unknown): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${API}/v3/company/${s.realmId}${path}${sep}minorversion=${MINOR}`, {
    method,
    headers: { Authorization: `Bearer ${s.access}`, Accept: "application/json", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fault = json?.Fault?.Error?.[0];
    throw new Error(fault ? `${fault.Message}: ${fault.Detail}` : `QuickBooks ${res.status}`);
  }
  return json as T;
}

export async function companyName(s: Session) {
  const r = await qbo<{ CompanyInfo?: { CompanyName: string } }>(s, "GET", `/companyinfo/${s.realmId}`);
  return r.CompanyInfo?.CompanyName ?? s.realmId;
}

/** Find the GL account by name, creating it in the chart of accounts if missing. */
async function ensureAccount(s: Session, line: JournalLine): Promise<string> {
  const name = `${line.code} ${line.name}`.replace(/[:"]/g, "").slice(0, 100);
  const q = encodeURIComponent(`select Id from Account where Name = '${name.replace(/'/g, "\\'")}'`);
  const found = await qbo<{ QueryResponse: { Account?: { Id: string }[] } }>(s, "GET", `/query?query=${q}`);
  const id = found.QueryResponse.Account?.[0]?.Id;
  if (id) return id;
  const created = await qbo<{ Account: { Id: string } }>(s, "POST", "/account", { Name: name, AccountType: line.type });
  return created.Account.Id;
}

export async function createJournalEntry(s: Session, input: { docNumber: string; privateNote: string; lines: JournalLine[] }) {
  const refs = new Map<string, string>();
  for (const l of input.lines) refs.set(l.code + l.name, await ensureAccount(s, l));
  const Line = input.lines.map((l) => ({
    DetailType: "JournalEntryLineDetail",
    Amount: (l.debit || l.credit) / 100,
    Description: `Formance ledger · ${l.code} ${l.name}`,
    JournalEntryLineDetail: { PostingType: l.debit ? "Debit" : "Credit", AccountRef: { value: refs.get(l.code + l.name)! } },
  }));
  const r = await qbo<{ JournalEntry: { Id: string; DocNumber?: string } }>(s, "POST", "/journalentry", {
    DocNumber: input.docNumber.slice(0, 21),
    PrivateNote: input.privateNote.slice(0, 4000),
    TxnDate: new Date().toISOString().slice(0, 10),
    Line,
  });
  return { id: r.JournalEntry.Id, url: `${APP}/app/journal?txnId=${r.JournalEntry.Id}` };
}
