# Deployment

## Topology

```
Vercel (frontend/)  ──/api/formance──▶  Formance Cloud sandbox (optional)
```

The earlier Vercel + Railway (FastAPI) split has been consolidated. The Next.js app holds the simulator,
and a server-side route handler (`app/api/formance/route.ts`) is the only place Formance credentials
live. No Railway service is needed for the demo.

## Vercel

- Root directory: `frontend`
- Framework: Next.js (auto-detected)
- Env vars (optional; leave unset for built-in engine mode):
  - `FORMANCE_STACK_URL`
  - `FORMANCE_CLIENT_ID` / `FORMANCE_CLIENT_SECRET` (or `FORMANCE_TOKEN`)
  - `FORMANCE_LEDGER_PREFIX` (default `demo`)

Never prefix these with `NEXT_PUBLIC_`.

## Getting Formance Cloud credentials

1. Install `fctl` and log in: `fctl login`
2. Create a sandbox stack: `fctl stack create demo`
3. Create an OAuth client with ledger write scope: `fctl auth clients create formance-lab` and add a secret
4. Put the stack URL + client id/secret into Vercel env, then redeploy
5. Open the app → engine menu (sidebar footer) → **Formance stack**

## Self-hosting Formance

Formance documents production self-hosting via its Kubernetes operator (PostgreSQL required for Ledger;
Temporal for Flows). Don't self-host for a sales demo. Use Cloud, or `scripts/start-formance-local.sh`
for a laptop stack.

## Security

- Credentials only in server env; browser talks to `/api/formance` only
- Ledger names are validated against `${FORMANCE_LEDGER_PREFIX}-[a-z0-9]+` so the route can't touch other ledgers
- References are used as idempotency keys
- Never put real customer or payment data into this demo
