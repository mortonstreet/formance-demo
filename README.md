# Formance Financial Infrastructure Lab

An interactive sales-engineering demo that shows what a fintech's financial infrastructure looks like when it is built on Formance instead of rebuilt in-house.

Every button writes **real double-entry transactions**: money moves between customer wallets, simulated payment providers, a simulated Base Sepolia testnet and a platform treasury. The ledger proves where every cent is, reconciliation catches what breaks, and every fix is a new auditable transaction.

## Views

Left sidebar, grouped by layer. A client switcher at the top holds one workspace per target account
(Toku, Custodia, MoonPay, Rail, M0, KOHO, Reap, Crypto Finance) plus any you create. Each workspace has its own
ledger, sample customers, payroll employers and connected integrations.

| Group | View | Contents |
|---|---|---|
| Application | Overview | Totals, balances by asset, recent requests and transactions |
| | Customers | Multi-select table with live balances; batch operations; onboarding sheet (KYC/KYB → ledger account → funding); request log with loaders |
| | Payments | Card authorizations (settle / void / refund) and provider transfers with testnet confirmations |
| Formance | Ledger | Transactions (postings, Numscript, metadata, revert), accounts, hash-chained logs; filter by account, reference, `#tx` or run id |
| | Reconciliation | Ledger vs provider exceptions, failure injection, resolution via new transactions |
| Workflows | Payroll | Payroll system (Rippling / Gusto / Deel, mock) → funding → atomic payroll run → USDC (Base Sepolia, simulated) and ACH payouts → journal entry to the accounting system |
| | Playbooks | P1 account flows step by step, balance changes per account, invariant checks |
| Connect | Integrations | Payroll and accounting connections (sandbox or live), money-movement rails |
| | Accounting | Journal entries and push status, unposted preview, chart of accounts with ledger-vs-GL reconciliation |

**Simulate** (top right) generates sample transactions or runs live traffic.

## Accounting bridge

`lib/accounting.ts` maps ledger accounts to a chart of accounts and rolls ledger transactions into one balanced USD
journal entry. Customer-owned accounts are liabilities, revenue accounts are income, `@world` is cash or the custody
wallet for the asset. QuickBooks Online can be connected live (sandbox company):

```env
QBO_CLIENT_ID=...
QBO_CLIENT_SECRET=...
QBO_ENVIRONMENT=sandbox            # or production
# QBO_REDIRECT_URI=https://<host>/api/integrations/quickbooks/callback   (register on the Intuit app)
```

Integrations → QuickBooks Online → **Connect live** runs Intuit OAuth. Pushes create any missing GL accounts and then a
`JournalEntry` with a link back to QuickBooks. Xero, NetSuite and all payroll systems are sandbox mocks.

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
