// Formance Payments "Generic connector" API for one tenant.
// Install the Generic connector on a Formance stack with:
//   endpoint = https://<host>/api/connector/<tenant>     apiKey = CONNECTOR_API_KEY
// Formance then polls accounts, balances, beneficiaries and transactions from here, so the
// demo's rails (including Base Sepolia transfers) appear in Formance Payments like any PSP.
// Spec: github.com/formancehq/payments ce/plugins/generic/client/generic-openapi.yaml

import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { getStore } from "@/lib/server/store";
import type { ProviderRecord, SimState } from "@/lib/sim";

const KEY = process.env.CONNECTOR_API_KEY ?? "";
const err = (status: number, Title: string, Detail: string) => Response.json({ Title, Detail }, { status });

function authorized(req: Request) {
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return KEY && got.length === KEY.length && timingSafeEqual(Buffer.from(got), Buffer.from(KEY));
}

function page<T>(items: T[], url: URL) {
  const size = Math.min(Math.max(Number(url.searchParams.get("pageSize") ?? 100), 1), 1000);
  const p = Math.max(Number(url.searchParams.get("page") ?? 1), 1);
  return items.slice((p - 1) * size, p * size);
}

const TYPE = (k: string) => (k === "authorization" ? "OTHER" : /pay-in|deposit|mint|wire-in|yield|in$/.test(k) ? "PAYIN" : /payout|out$|wire-out/.test(k) ? "PAYOUT" : "OTHER");
const STATUS = (r: ProviderRecord) => (r.kind === "authorization" ? "AUTHORISATION" : r.status === "pending" ? "PENDING" : r.status === "dropped" ? "FAILED" : "SUCCEEDED");

function transactions(s: SimState) {
  return [...s.records]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((r) => {
      const type = TYPE(r.kind);
      return {
        id: r.ref,
        createdAt: r.at,
        updatedAt: r.at,
        currency: r.asset,
        scheme: r.chain ? "other" : r.providerId === "visa" ? "visa" : "other",
        type,
        status: STATUS(r),
        amount: String(r.amount),
        ...(type === "PAYIN" ? { destinationAccountID: r.providerId } : { sourceAccountID: r.providerId }),
        metadata: {
          provider: r.providerName,
          kind: r.kind,
          ...(r.account ? { ledger_account: r.account } : {}),
          ...(r.chain ? { tx_hash: r.chain.hash, network: r.chain.network, onchain: r.chain.live ? "true" : "simulated" } : {}),
          ...(r.chain?.url ? { explorer_url: r.chain.url } : {}),
        },
      };
    });
}

export async function GET(req: Request, { params }: { params: Promise<{ tenant: string; path: string[] }> }) {
  await connection();
  if (!KEY) return err(503, "Not configured", "CONNECTOR_API_KEY is not set");
  if (!authorized(req)) return err(401, "Unauthorized", "Invalid API key");
  const { tenant, path } = await params;
  const row = await getStore().get(tenant);
  if (!row?.state) return err(404, "Not found", "Unknown tenant");
  const s = row.state;
  const url = new URL(req.url);
  const created = url.searchParams.get("createdAtFrom");
  const updated = url.searchParams.get("updatedAtFrom");
  const since = (t: string) => (!created || t >= created) && (!updated || t >= updated);
  const first = s.records[0]?.at ?? new Date().toISOString();

  if (path.length === 1 && path[0] === "accounts") {
    const accounts = s.providers
      .filter((p) => p.enabled || s.records.some((r) => r.providerId === p.id))
      .map((p) => ({ id: p.id, accountName: `${s.client.name} · ${p.name}`, createdAt: first, metadata: { kind: p.kind, assets: p.assets.join(",") } }));
    return Response.json(page(accounts.filter((a) => since(a.createdAt)), url));
  }
  if (path.length === 3 && path[0] === "accounts" && path[2] === "balances") {
    const id = path[1];
    const totals = new Map<string, number>();
    for (const r of s.records) {
      if (r.providerId !== id || r.status === "dropped" || r.status === "pending") continue;
      const sign = TYPE(r.kind) === "PAYIN" ? 1 : TYPE(r.kind) === "PAYOUT" ? -1 : 0;
      totals.set(r.asset, (totals.get(r.asset) ?? 0) + sign * r.amount);
    }
    return Response.json({
      id: `${id}-balances`,
      accountID: id,
      at: new Date().toISOString(),
      balances: [...totals].map(([currency, amount]) => ({ currency, amount: String(Math.max(0, amount)) })),
    });
  }
  if (path.length === 1 && path[0] === "beneficiaries") {
    return Response.json(page(s.users.filter((u) => since(u.createdAt)).map((u) => ({ id: u.id, createdAt: u.createdAt, ownerName: u.name, metadata: { type: u.type ?? "individual", country: u.country ?? "" } })), url));
  }
  if (path.length === 1 && path[0] === "transactions") {
    return Response.json(page(transactions(s).filter((t) => since(t.createdAt)), url));
  }
  return err(404, "Not found", `Unknown path /${path.join("/")}`);
}

export async function POST() {
  return err(501, "Not implemented", "Payouts are initiated from the demo app, not from Formance");
}
