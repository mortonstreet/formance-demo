// Server-side Formance Ledger v2 client (Formance Cloud or self-hosted).
import type { LedgerRemote } from "@/lib/sim";
import type { TxInput } from "@/lib/ledger";

const STACK = (process.env.FORMANCE_STACK_URL ?? "").replace(/\/$/, "");
export const formanceConfigured = () => Boolean(STACK);
export const formanceStackHost = () => (STACK ? new URL(STACK).host : null);
export const LEDGER_PREFIX = process.env.FORMANCE_LEDGER_PREFIX ?? "demo";

let cached: { token: string; exp: number } | null = null;
async function token(): Promise<string | null> {
  if (process.env.FORMANCE_TOKEN) return process.env.FORMANCE_TOKEN;
  const id = process.env.FORMANCE_CLIENT_ID;
  const secret = process.env.FORMANCE_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (cached && cached.exp > Date.now() + 30_000) return cached.token;
  const res = await fetch(`${STACK}/api/auth/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
  });
  if (!res.ok) throw new Error(`Formance auth failed: ${res.status}`);
  const data = await res.json();
  cached = { token: data.access_token, exp: Date.now() + (data.expires_in ?? 300) * 1000 };
  return cached.token;
}

async function call(method: string, path: string, body?: unknown) {
  const t = await token();
  const res = await fetch(`${STACK}/api/ledger/v2${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, json: text ? JSON.parse(text) : {} };
}

export async function ensureLedger(ledger: string) {
  const r = await call("POST", `/${ledger}`, {});
  if (!r.ok && r.status !== 400 && r.status !== 409) throw new Error(`Formance: could not create ledger (${r.status})`);
}

export const formanceRemote: LedgerRemote = {
  async createTransaction(ledger: string, input: TxInput) {
    const r = await call("POST", `/${ledger}/transactions`, { postings: input.postings, reference: input.reference, metadata: input.metadata ?? {} });
    if (!r.ok) throw Object.assign(new Error(`Formance: ${r.json.errorMessage ?? r.status}`), { code: r.json.errorCode === "INSUFFICIENT_FUND" ? "INSUFFICIENT_FUND" : r.json.errorCode === "CONFLICT" ? "CONFLICT" : "REMOTE" });
    return String(r.json.data?.id ?? "");
  },
  async revert(ledger: string, id: string) {
    const r = await call("POST", `/${ledger}/transactions/${encodeURIComponent(id)}/revert`);
    if (!r.ok) throw Object.assign(new Error(`Formance: ${r.json.errorMessage ?? r.status}`), { code: "REMOTE" });
    return String(r.json.data?.id ?? "");
  },
};
