# Formance Financial Infrastructure Lab

An interactive sales-engineering demo that shows what a fintech's financial infrastructure looks like when it is built on Formance instead of rebuilt in-house.

Every button writes **real double-entry transactions**: money moves between customer wallets, simulated payment providers, a simulated Base Sepolia testnet and a platform treasury. The ledger proves where every cent is, reconciliation catches what breaks, and every fix is a new auditable transaction.

## What you can do in the demo

| Tab | What it proves |
|---|---|
| **Wallets** | Create customers, deposit (Stripe / ACH / testnet), send P2P, convert USD↔USDC↔EUR, withdraw to bank or testnet, card authorize → settle / void / refund, charge fees. Overdrafts are rejected with `INSUFFICIENT_FUND`. |
| **Ledger** | Every account and balance, the immutable transaction log, Numscript and the raw `POST /v2/{ledger}/transactions` body for each tx, the hash-chained log, revert-as-new-transaction, and a live trial balance (Σ per asset = 0). |
| **Reconciliation** | One click breaks something: provider settles short, webhook lost, webhook duplicated (blocked by idempotency), testnet transfer dropped. Investigate the exception and resolve it with a new transaction. Add connectors (Wise, Adyen, Solana Devnet) and see the same model absorb them. |
| **P1 playbooks** | The 8 target accounts (Toku, Custodia, MoonPay, Rail, M0, KOHO, Reap, Crypto Finance) as step-by-step money flows with business invariants (e.g. reserve backing = token supply). |
| **Build vs buy** | Editable, clearly illustrative team-cost model. |
| **Architecture** | Without vs. with Formance, plus an honest table of what is real vs simulated. |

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

- **No credentials needed.** By default the built-in engine runs in the browser with the same rules Formance enforces, and state persists in localStorage. **Reset demo** reseeds.
- **Live Formance mode.** Set the env vars below and a **Connect live Formance** button appears. Each reset creates a fresh ledger (`demo-xxxx`) on your stack, and every transaction is committed to Formance first. The Formance transaction id is shown next to each local tx. Credentials stay server-side.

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

## Suggested demo script (5 minutes)

1. **Wallets**: Alice deposits $1,000 via Stripe → watch the posting land live. Convert $500 USD → USDC (3 postings, 2 assets, atomic). Withdraw 250 USDC to Base Sepolia and watch confirmations tick.
2. Try to charge Bob a $1,000,000 fee → the ledger refuses (`INSUFFICIENT_FUND`).
3. **Ledger**: open a tx → Numscript / API request tabs. Point at Σ = 0 and the hash chain.
4. **Reconciliation**: "Provider settles short" → investigate → absorb as processing fee. "Webhook delivered twice" → double credit prevented. "Testnet transfer dropped" → revert.
5. **P1 playbooks**: run the prospect's flow with mismatch on, then close it in Reconciliation.
6. **Build vs buy**: adjust the team with the prospect.

## Disclaimer

Company flows, volumes and ACVs are simulation hypotheses based on the P1 account brief (`docs/`), not claims about those companies' systems. Providers and the testnet are simulated; no real funds move.
