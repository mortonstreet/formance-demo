// Server-side bridge to a real Formance stack. Credentials never reach the browser.
//
// Env (all optional — without them the UI runs on the built-in Formance-compatible engine):
//   FORMANCE_STACK_URL      e.g. https://<org>-<stack>.<region>.formance.cloud  or  http://localhost:8080
//   FORMANCE_CLIENT_ID      OAuth client credentials (Formance Cloud)
//   FORMANCE_CLIENT_SECRET
//   FORMANCE_TOKEN          alternatively, a pre-issued bearer token
//   FORMANCE_LEDGER_PREFIX  ledger name prefix (default "demo")

const STACK = (process.env.FORMANCE_STACK_URL ?? "").replace(/\/$/, "");
const PREFIX = process.env.FORMANCE_LEDGER_PREFIX ?? "demo";
const LEDGER_RE = new RegExp(`^${PREFIX}-[a-z0-9]{4,16}$`);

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
  if (!res.ok) throw new Error(`Formance auth failed: ${res.status} ${await res.text()}`);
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
  const json = text ? JSON.parse(text) : {};
  return { ok: res.ok, status: res.status, json };
}

export async function GET() {
  return Response.json({ configured: Boolean(STACK), stack: STACK ? new URL(STACK).host : null, prefix: PREFIX });
}

export async function POST(req: Request) {
  if (!STACK) return Response.json({ error: "Formance is not configured" }, { status: 400 });
  const body = await req.json();
  const ledger: string = body.ledger;
  if (!LEDGER_RE.test(ledger ?? "")) return Response.json({ error: "invalid ledger name" }, { status: 400 });

  try {
    switch (body.action) {
      case "ensureLedger": {
        const r = await call("POST", `/${ledger}`, {});
        // 400/409 when it already exists is fine
        return Response.json({ ok: r.ok || r.status === 400 || r.status === 409, ledger });
      }
      case "createTransaction": {
        const r = await call("POST", `/${ledger}/transactions`, {
          postings: body.postings,
          reference: body.reference,
          metadata: body.metadata ?? {},
        });
        if (!r.ok) return Response.json({ error: r.json.errorMessage ?? r.json.errorCode ?? "error", code: r.json.errorCode }, { status: r.status });
        return Response.json({ id: String(r.json.data?.id ?? "") });
      }
      case "revert": {
        const r = await call("POST", `/${ledger}/transactions/${encodeURIComponent(body.id)}/revert`);
        if (!r.ok) return Response.json({ error: r.json.errorMessage ?? "error", code: r.json.errorCode }, { status: r.status });
        return Response.json({ id: String(r.json.data?.id ?? "") });
      }
      case "balances": {
        const r = await call("GET", `/${ledger}/aggregate/balances`);
        return Response.json({ ok: r.ok, data: r.json.data ?? {} });
      }
      case "stats": {
        const r = await call("GET", `/${ledger}/stats`);
        return Response.json({ ok: r.ok, data: r.json.data ?? {} });
      }
      default:
        return Response.json({ error: "unknown action" }, { status: 400 });
    }
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
