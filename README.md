# Formance Financial Infrastructure Lab

An interactive sales-engineering demo that shows what a fintech's financial infrastructure looks like when it is built on Formance instead of rebuilt in-house.

Every button writes **real double-entry transactions**: money moves between customer wallets, simulated payment providers, a simulated Base Sepolia testnet and a platform treasury. The ledger proves where every cent is, reconciliation catches what breaks, and every fix is a new auditable transaction.

## Views

Left sidebar, grouped by layer:

| Group | View | Contents |
|---|---|---|
| Application | Overview | Totals, balances by asset (customers / platform / in-flight / external), recent requests and transactions |
| | Customers | Multi-select customer table with live balances; run deposit, withdraw, transfer, convert, card auth or fee for all selected customers. Requests table shows each request pending → posted / rejected with tx ids and latency |
| | Payments | Card authorizations (settle / void / refund) and provider transfers with testnet confirmations |
| Formance | Ledger | Transactions (expand for postings, Numscript, metadata, revert), accounts, hash-chained logs, Σ per asset |
| | Reconciliation | Ledger vs provider exceptions, failure injection, resolve via new transactions |
| | Connectors | Providers with record / exception counts; enable more |
| Flows | Playbooks | P1 account flows executed step by step with invariant checks |

UI: Next.js 16, Tailwind v4, shadcn/ui (sidebar, table, select, dropdown-menu, tabs), lucide icons, light theme.

## How it works

```
Browser (Next.js on Vercel)
  ├─ lib/ledger.ts     Formance Ledger v2–compatible engine
  │                    double-entry · @world-only overdraft · atomic multi-posting
  │                    reference idempotency · reverts · hash-chained log
  ├─ lib/sim.ts        customers, wallets, providers, testnet clock,
  │                    continuous reconciliation, failure injection
  ├─ lib/scenarios.ts  P1 account playbooks
  └─ /api/formance     server-side bridge to a real Formance stack (optional)
```

- **No credentials needed.** By default the built-in engine runs in the browser with the same rules Formance enforces, and state persists in localStorage. **Reset data** (engine menu) reseeds.
- **Live Formance mode.** Set the env vars below and select **Formance stack** in the engine menu (sidebar footer). Each reset creates a fresh ledger (`demo-xxxx`) on your stack, and every transaction is committed to Formance first. The Formance transaction id is shown next to each local tx. Credentials stay server-side.

```env
FORMANCE_STACK_URL=https://<org>-<stack>.<region>.formance.cloud   # or http://localhost:8080
FORMANCE_CLIENT_ID=...          # Formance Cloud OAuth client credentials
FORMANCE_CLIENT_SECRET=...
# or: FORMANCE_TOKEN=...        # pre-issued bearer token
# FORMANCE_LEDGER_PREFIX=demo
```

For a local Formance stack: `./scripts/start-formance-local.sh`, then `FORMANCE_STACK_URL=http://localhost:8080` (no auth).

## Run locally

```bash
cd frontend
npm install
npm run dev
```

## Deploy

Vercel project root directory: `frontend/`. See `docs/DEPLOYMENT.md`.

## Disclaimer

Company flows, volumes and ACVs are simulation hypotheses based on the P1 account brief (`docs/`), not claims about those companies' systems. Providers and the testnet are simulated; no real funds move.
