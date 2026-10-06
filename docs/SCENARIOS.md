# Scenario map

These scenarios are derived from the supplied P1 account brief. They are implemented in `frontend/lib/scenarios.ts` as valid double-entry flows. They are demonstrations of the proposed Formance fit, not representations of the companies' confirmed internal systems.

| Account | Demonstrated flow | Key ledger idea |
|---|---|---|
| Toku | Fiat payroll → FX → USDC payroll | Employer/employee sub-accounts, atomic multi-asset flow |
| Custodia | Fiat reserve → Avit mint | Reserve-backed issuance and reserve attribution |
| MoonPay Enterprise | Onramp → swap → payout | Unified client ledger across acquired rails |
| Rail | Fiat → RLUSD → local payout | Client balances + cross-rail reconciliation |
| M0 | Mint → yield → revenue share | Per-coin accounting and deterministic splits |
| KOHO | Credit repayment → principal/interest/fees | Product-level balances and repayment allocation |
| Reap | Stablecoin funding → card auth → Visa settlement | Pending/available program balances |
| Crypto Finance | Bank → settlement → custody | Client/asset/legal-entity positions |

## Recommended pitch order

1. Toku — easiest to explain end-to-end.
2. M0 — best programmable split / stablecoin story.
3. KOHO — strongest traditional fintech/product-ledger story.
4. Crypto Finance — strongest regulated / reconciliation story.
5. Reap — strongest card + stablecoin story.
6. MoonPay — strongest consolidation story.
7. Rail — strongest cross-border payout story.
8. Custodia — strongest reserve/audit story.
