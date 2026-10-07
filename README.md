# Formance Financial Infrastructure Lab

An interactive sales-engineering demo that shows what a fintech's financial infrastructure looks like when it is built on Formance instead of rebuilt in-house.

Every button writes **real double-entry transactions**: money moves between customer wallets, simulated payment providers, a simulated Base Sepolia testnet and a platform treasury. The ledger proves where every cent is, reconciliation catches what breaks, and every fix is a new auditable transaction.

## Views

Six screens. The client switcher at the top of the sidebar holds one workspace per target account plus any you create.

| Screen | What it shows |
|---|---|
| **Overview** | **Run end-to-end** with a persistent 14-step run timeline (show in flow / full detail per step). **Flow**: the selected request moving through Request → Ledger → Rail/Chain → Reconciliation → Books, with the money movement drawn account to account. **Formance modules**: 12 tiles with live evidence, Open and Docs links, and **Prove it live**. **Live feed**: click any request to trace it |
| **Activity** | Customers (batch operations, onboarding, Kraken trades) with the same flow + feed; Cards (type-to-confirm settle/void/refund), Transfers, Exchange orders |
| **Workflows** | The client's playbook and the payroll run, with the matching Formance cookbook recipe |
| **Ledger** | **Schema** (Formance Studio style: chart of accounts with live counts and balances, 14 parameterized Numscript transaction templates incl. unhappy paths, 6 runnable FinOps queries), transactions (full detail view), accounts, hash-chained logs |
| **Reconciliation** | Exceptions with failure injection and resolution; Ledger ↔ chain ↔ books tie-out |
| **Connections** | Formance stack + Generic connector endpoint, payroll/accounting systems, blockchain wallet, rails; journal entries and chart of accounts |

**Simulate** (top right, presenters) generates traffic shaped to the client's business model.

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

## Architecture

```
Browser (Next.js UI)                    Vercel functions                         External
────────────────────                    ────────────────                         ────────
ClientSim (read helpers)  ──commands──▶  /api/t/[id]/cmd   ─┐
   polls every 1.5s       ◀──state────   /api/t/[id]       ─┤ lease tenant ─▶ Supabase Postgres
                                                            │                  tenants (state, version, lease)
                                                            │                  ledger_transactions (SQL mirror)
                                                            ▼
                                         Sim(state, deps)   ── LedgerRemote ──▶ Formance stack (optional)
                                         lib/sim.ts         ── ChainAdapter ──▶ Base Sepolia (viem, fUSDC)
                                                            ── Accounting  ──▶ QuickBooks Online (optional)
```

- **Server-authoritative.** Every write is a command executed by the tenant's `Sim` on the server. The browser only renders state and sends commands.
- **Dependency injection.** `Sim` takes `{ remote, chain, accounting }`. Without them it uses the built-in Formance-compatible engine and simulated rails. With them it commits to Formance, sends real testnet transactions, and posts to QuickBooks.
- **Multi-tenant.** One row per client workspace in `tenants`. Writes are serialized with a 60s lease. Progress is persisted every 400ms during long commands (payroll, playbooks), so every viewer of `?t=<tenant>` sees it live.
- **SQL mirror.** Every committed ledger transaction is also written to `ledger_transactions`, queryable in the Supabase table editor.
- **Fallback.** Without `SUPABASE_*` env vars, state lives in server memory, which is fine for local dev.

### Env vars (Vercel)

| Var | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Persistence (server only) |
| `CHAIN_PRIVATE_KEY` | Testnet-only platform wallet on Base Sepolia |
| `CHAIN_RPC_URL` | Optional, defaults to `https://sepolia.base.org` |
| `FORMANCE_STACK_URL`, `FORMANCE_CLIENT_ID`, `FORMANCE_CLIENT_SECRET` | Optional live Formance stack |
| `QBO_CLIENT_ID`, `QBO_CLIENT_SECRET` | Optional live QuickBooks Online |
| `DEMO_EDIT_KEY` | Optional presenter key. When set, everyone can view and only holders can change data (`/?key=…` link or the View only button). Unset = open editing |
| `CONNECTOR_API_KEY` | Bearer key for the Formance Generic connector endpoint |

### Formance Payments Generic connector

`/api/connector/<tenant>` implements Formance's Generic connector API (`accounts`, `accounts/{id}/balances`,
`beneficiaries`, `transactions`; spec in `formancehq/payments` `ce/plugins/generic/client/generic-openapi.yaml`).
Install the Generic connector on a Formance stack with that endpoint and `CONNECTOR_API_KEY`, and Formance Payments
polls the workspace's rails, including Base Sepolia transfers with tx hashes in metadata, like any PSP.

### Tie-out

Formance → Tie-out lists every external movement with its ledger transaction, rail or chain reference (on-chain amount
read from the token's Transfer event when live), and the journal entry it was posted in. Breaks can be injected and
are resolved in Reconciliation.

### Testnet

1. Fund the platform wallet (shown in Integrations → Blockchain) with Base Sepolia ETH.
2. Click **Deploy token**. This deploys `contracts/DemoUSD.sol` (fUSDC, 6 decimals) and stores its address in `app_config`.
3. From then on, Base Sepolia deposits mint fUSDC into the platform wallet and payouts transfer it out. Hashes link to sepolia.basescan.org, and confirmations come from real receipts.

Schema: `supabase/migrations/`.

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
