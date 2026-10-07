# Formance value map for the P1 accounts

Reference for running the demo and for future builds. Not UI copy.
Cost figures come from `Formance P1 Account Briefs.md`. The ledger stack of every account is unknown, so confirm it on the first call.
The payroll and accounting systems assigned to each workspace in the app are assumptions, except Toku ↔ Rippling, which is documented.

## The core argument

Every P1 account is turning into a financial institution whose money sits in at least three places: bank, chain or custodian, and internal balances. Before they can ship product they need:

- a ledger that never loses or invents money
- safe retries
- an audit trail an examiner accepts
- connectors to every rail
- reconciliation of all of it
- multi-step flows that do not half-execute
- a clean feed into the GL

Building that in-house is 2 to 4 senior engineers plus 1 to 3 ops FTE indefinitely: $400K to $800K a year per the briefs. Those people are not building the product.

Formance ships those primitives:
- **Ledger:** open source, self-hostable.
- **Connectors:** the Payments module. Open-source connectors cover banks and PSPs. Enterprise connectors cover Fireblocks, Coinbase Prime, Kraken Pro and Bitstamp.
- **Reconciliation:** the Reconciliation module.
- **Orchestration:** Flows.

The customer either self-hosts (bank and regulator data-residency needs) or buys Formance Cloud or Enterprise for support and the enterprise modules. Check current licensing per module with Formance before quoting.

## Capabilities

Each entry: the problem, what Formance does, why that beats building it, where the demo proves it, and the docs page.

### 1. Double-entry, multi-asset ledger
- **Problem:** balances live as mutable numbers in app tables. USD, USDC, EUR and tokens are tracked in different places, and nobody can prove the totals.
- **Formance:** every movement is a posting from one account to another. Assets carry their precision (`USD/2`, `USDC/6`, `BTC/8`). `@world` is the only account that can go negative, so the sum of every account per asset is always zero.
- **Why better:** correctness is a property of the data model, not of every engineer remembering to write both sides.
- **Build-vs-buy:** a correct multi-asset ledger under concurrency is the 2-engineer line item in every brief.
- **Demo:** Overview → Balances by asset; Ledger → Σ badges.
- **Docs:** https://docs.formance.com/modules/ledger/core-concepts/double-entry

### 2. Chart of accounts on demand
- **Problem:** every new product, customer type or program means schema changes and migrations.
- **Formance:** accounts are addresses (`users:{id}:wallet`, `payroll:employees:{employer}:{id}:usdc`) created on first use. Structure comes from naming, and patterns can be enforced.
- **Why better:** a new card program, coin or entity is a naming decision, not a sprint.
- **Demo:** Customers → New customer (the account appears with no migration); Playbooks (each account gets its own namespace).
- **Docs:** https://docs.formance.com/v3.2/modules/ledger/core-concepts/chart-of-accounts

### 3. Atomic multi-leg transactions (Numscript)
- **Problem:** a payroll run, a card settlement with interchange or an FX conversion is several movements. A crash halfway leaves money in limbo.
- **Formance:** one transaction holds many postings across assets. All commit or none do. Numscript expresses splits, percentages and fallbacks declaratively.
- **Why better:** removes a whole class of partial-failure bugs and the cleanup scripts that come with them.
- **Demo:** Payroll run (fee + USD→USDC + N employees in one transaction); Ledger → expand an FX conversion.
- **Docs:** https://docs.formance.com/v3.2/modules/ledger/core-concepts/transactions

### 4. Overdraft protection
- **Problem:** race conditions let customers spend the same dollar twice. Balance checks in app code are easy to get wrong under load.
- **Formance:** source accounts are balance-checked inside the transaction. Overdraft is opt-in per source (bounded or unbounded) in Numscript.
- **Why better:** the guarantee lives in the ledger, not in every service.
- **Demo:** charge a fee larger than a balance → rejected with `INSUFFICIENT_FUND`.
- **Docs:** https://docs.formance.com/modules/numscript/reference/overdraft

### 5. Idempotency and references
- **Problem:** webhooks are delivered at least once. Retries double-credit customers.
- **Formance:** idempotency keys and unique transaction references make a replay a no-op or a conflict, never a second credit.
- **Why better:** retry safety without a bespoke dedup table and its edge cases.
- **Demo:** Reconciliation → Inject failure → Duplicate webhook (blocked); Lost webhook → Replay (safe to repeat).
- **Docs:** https://docs.formance.com/v3.2/modules/ledger/working-with/idempotency

### 6. Immutable history and reverts
- **Problem:** corrections done by editing rows destroy the audit trail. Examiners and auditors ask "who changed this and why".
- **Formance:** transactions are append-only. A revert is a new compensating transaction. The log is hash-chained.
- **Why better:** audit-grade history by construction. This matters most to Custodia (examiners) and Crypto Finance (FINMA, BaFin, MiCAR).
- **Demo:** Ledger → Revert transaction; Ledger → Logs; every reconciliation fix is a new transaction.
- **Docs:** https://docs.formance.com/v3.2/modules/ledger/working-with/reverting-transactions

### 7. Metadata
- **Problem:** finance cannot tie a ledger entry back to the payroll run, the card authorization or the on-chain hash.
- **Formance:** arbitrary metadata on transactions and accounts, queryable and usable in Numscript.
- **Why better:** traceability from on-chain hash to fiat leg without a side database.
- **Demo:** Ledger → expand any transaction (trace panel + metadata: provider_ref, tx_hash, payroll_run).
- **Docs:** https://docs.formance.com/modules/numscript/reference/metadata

### 8. Payments connectors
- **Problem:** every bank, PSP, custodian and exchange has its own API and vocabulary. Each integration is months of work plus maintenance.
- **Formance:** the Payments module normalizes pay-ins, payouts, transfers and balances.
  - Open source: Adyen, Atlar, Banking Circle, Column, Currencycloud, Increase, Mangopay, Modulr, Moneycorp, Plaid, Powens, Qonto, Stripe, Tink, Wise.
  - Enterprise: Fireblocks, Coinbase Prime, Kraken Pro, Bitstamp, Banking Bridge, Routable.
  - The Generic connector covers anything else via a small HTTP API.
- **Why better:** adding a rail is configuration, and reconciliation works the same across all of them.
- **Demo:** Integrations → Money movement (add Wise, Adyen, Solana); Integrations → Formance → Generic connector endpoint (`/api/connector/<workspace>` implements Formance's Generic spec).
- **Docs:** https://docs.formance.com/modules/payments/connectors

### 8b. Exchange ledgering (Kraken Pro connector)
- **Problem:** exchange activity involves order types, asset pairs, partial fills, fees and transfer legs. Ledgering it by hand breaks quickly. Formance's launch post names exactly this problem.
- **Formance:** the Kraken Pro connector (Enterprise, read-only, spot) pulls balances, ledger payments (deposits, withdrawals, staking…), closed orders (`vol_exec`, `cost`, `fee`) and conversions (grouped by `refid`). Formance then reconciles them next to bank and custody data.
  - It needs a **Kraken Pro VIP API key**. It speaks the VIP dialect, which is incompatible with the public `api.kraken.com` API. Kraken provides a UAT host for testing.
  - It polls every 30 minutes by default (minimum 20).
- **Demo:** every Kraken order posts as ONE 5-leg atomic transaction keyed by the Kraken order txid: customer funding, market leg, fee, asset received, delivery. See Payments → Exchange orders and Reconciliation → Partial fill (Kraken filled 60%, ledger booked 100% → amount mismatch). Customers → Trade · Kraken places orders by hand.
- **Fits:** Crypto Finance (trading desk), MoonPay Enterprise and Rail (liquidity and conversions), Custodia/M0 (treasury rebalancing).
- **Docs:** https://docs.formance.com/v3.2/modules/payments/connectors/exchange/krakenpro

### 9. Reconciliation
- **Problem:** ops teams match bank files, PSP reports and chain explorers against internal balances in spreadsheets. Breaks are found weeks later.
- **Formance:** the Reconciliation module compares ledger state with provider balances and payments.
- **Why better:** breaks are caught the same day, and fixes are auditable transactions.
- **Build-vs-buy:** this is the 1 to 3 ops FTE line in every brief.
- **Demo:** Reconciliation (inject → investigate → resolve); Tie-out (ledger ↔ chain ↔ GL).
- **Docs:** https://docs.formance.com/v3.2/modules/reconciliation

### 10. Flows (orchestration)
- **Problem:** fund → convert → pay N people → wait for confirmations → settle → book needs retries, waits and compensation. Hand-rolled job queues get this wrong.
- **Formance:** Flows defines multi-stage workflows (send, wait for event, delay) with durable execution.
- **Why better:** long-running money movement is restartable and observable.
- **Demo:** Payroll (run status running → paying → completed, payouts held in-flight until confirmations).
- **Docs:** https://docs.formance.com/modules/flows

### 11. Events to the GL (journal entries)
- **Problem:** the GL (NetSuite, QuickBooks, Xero) needs summarized, balanced entries. Today someone builds CSVs.
- **Formance:** the ledger streams events. A small mapper turns them into balanced journal entries per chart of accounts. Formance has **no native ERP connector**: this layer is built on top, and the demo's Accounting module is that layer.
- **Why better:** the GL is fed from an already-balanced, already-reconciled source, so the close becomes a mapping exercise.
- **Demo:** Accounting (journal preview, chart-of-accounts tie-out, push to QuickBooks sandbox or live).
- **Docs:** https://docs.formance.com/manage/events/streaming

### 12. Holds and pending balances (card patterns)
- **Problem:** card authorizations must reduce available balance without moving money until settlement.
- **Formance:** a hold account per user (or the Wallets module's holds) gives available vs pending. Settle, void and refund are separate atomic transactions.
- **Demo:** Payments → Card authorizations (settle, void and refund each need a typed confirmation).
- **Docs:** https://docs.formance.com/modules/wallets/managing-holds

## Accounts

| Account | Model | Money touches | Capabilities that sell | Build-vs-buy (brief) | Demo path | Recipe |
|---|---|---|---|---|---|---|
| Toku | Stablecoin payroll | Employer bank → USD → USDC treasury → employee wallets | Atomic runs (3), Flows (10), Reconciliation fiat↔chain (9), Events→GL (11) | 2 eng $400K + 1 recon FTE $120K | Payroll → Tie-out → Accounting | stablecoin-operations, omnibus |
| Custodia | Stablecoin bank (Avit, SPDI) | Bank core, smart contracts, custody wallets | Immutable history (6), Double-entry reserve = supply (1), Metadata hash→fiat (7), self-host | 2–3 eng $400–600K, over 10% of revenue | Playbooks (Custodia: reserve = supply invariant) → Ledger logs | stablecoin-issuer, omnibus |
| MoonPay Enterprise | Stablecoin payments API (Iron + Helio + Meso) | Onramp bank/PSP, swap, payout chain | Chart of accounts per client (2), Connectors (8), Reconciliation per client (9) | 3–4 eng × 12 mo to merge ledgers, $600–800K | Playbooks (MoonPay) → Reconciliation | stablecoin-operations |
| Rail | Fiat + stablecoin infra | Banks, issuers (RLUSD), chains, local payouts | Atomic cross-asset (3), Reconciliation by client (9), Connectors (8) | 2 ops FTE $220K + 2 eng $400K | Playbooks (Rail) → Tie-out | stablecoin-operations, omnibus |
| M0 | Stablecoin infrastructure (branded coins) | Mint/burn on chain, T-bill reserves, partner revenue share | Numscript splits (3), Metadata with on-chain hash (7), Events→GL (11) | 2 eng $400K | Playbooks (M0: yield split + reserve invariant) | stablecoin-issuer |
| KOHO | Neobank via partner institution | Card, savings, credit, lending | Holds (12), Atomic repayment split (3), Reconciliation to partner (9), Events→GL (11) | 3 ops FTE C$300K, $1M/yr reversal risk | Payments (auth → settle → refund) → Reconciliation | neobank-fbo, issuing-financial-host |
| Reap | Stablecoin card issuing (Visa) | USDC funding, fiat auth, local settlement | Atomic cross-asset auth (3), Holds (12), Overdraft (4), Reconciliation per program (9) | 4 eng $720K | Playbooks (Reap) → Payments | issuing-financial-host, stablecoin-operations |
| Crypto Finance | Institutional custody/trading (FINMA, BaFin/MiCAR) | Custody, GCUL settlement, fiat per entity | Chart of accounts per client/asset/entity (2), Immutable history (6), Reconciliation (9), self-host | 3 ops FTE CHF 390K | Playbooks (Crypto Finance: segregation invariant) → Ledger | crypto-custody |

## Systems mapped in the demo workspaces (assumptions to confirm)

| Workspace | Payroll | Accounting |
|---|---|---|
| Toku | Rippling (documented) | QuickBooks Online |
| Custodia | Gusto | NetSuite |
| MoonPay Enterprise | Deel | NetSuite |
| Rail | Deel | Xero |
| M0 | Rippling | QuickBooks Online |
| KOHO | Rippling | NetSuite |
| Reap | Deel | Xero |
| Crypto Finance | Deel | NetSuite |

For the NetSuite/Oracle ICP, the integration to build next is NetSuite journal entry export (same balanced lines as the QuickBooks path).

## What is real in the demo today

- **Hosted:** Vercel. **State:** Supabase, one row per workspace, plus an SQL mirror of every transaction.
- **Ledger:** built-in engine with Formance Ledger v2 semantics. A real Formance stack is wired but needs `FORMANCE_STACK_URL` and credentials.
- **Chain:** simulated until the Base Sepolia wallet is funded and the demo token is deployed (Integrations → Blockchain). After that, deposits and payouts are real testnet transactions with Basescan links.
- **Accounting:** QuickBooks live path wired (needs Intuit app credentials). Xero and NetSuite are sandbox mocks.
- **Payroll systems:** mock payloads.
