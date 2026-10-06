# Formance P1 Account Briefs

Oct 6, 2026 · @Fox

Eight accounts rank P1: high Formance fit, no known ledger vendor, and a trigger in the last 12 months. Each brief below covers the trigger, the pain, how Formance fits their stack, the money at stake, the stakeholders, and the play.

| # | Account | Tier | Est. ACV | Trigger |
| --- | --- | --- | --- | --- |
| 1 | [Toku](https://www.toku.com/) | 1 | $60K to $120K | Stablecoin payroll API + Rippling integration |
| 2 | [Custodia Bank](https://custodiabank.com/) | 2 | $120K to $250K | Avit stablecoin and tokenized deposits |
| 3 | [MoonPay Enterprise (Iron)](https://iron.xyz/) | 2 | $120K to $250K | Iron rebranded into MoonPay Enterprise, 2026 |
| 4 | [Rail](https://rail.io/) | 2 | $120K to $250K | RLUSD tokenization + stablecoin payouts |
| 5 | [M0](https://www.m0.org/) | 2 | $120K to $250K | PYUSDx launch with PayPal, Sept 2026 |
| 6 | [KOHO](https://www.koho.ca/) | 2 | $120K to $250K | Payments ops + treasurer hires, 2026 |
| 7 | [Reap](https://reap.global/) | 3 | $250K to $500K | Acquired by Payward (Kraken), July 2026 |
| 8 | [Crypto Finance](https://www.crypto-finance.com/) | 3 | $250K to $500K | Ledger pilots on Google Cloud Universal Ledger |

Notes:

- Contacts and emails come from Clay enrichment on Oct 6, 2026. Verify each before sending.
- Ledger stack is "unknown" for all eight. Confirm the current ledger on the first call.
- Savings figures are estimates built from stated assumptions, not account data.
- ACV bands follow Formance AE postings ($100K to $300K) and the tier model in the account map.

## 1. Toku

[toku.com](https://www.toku.com/) | Stablecoin and token payroll, EOR | New York | 61 employees | Tier 1 | Est. ACV $60K to $120K

**Trigger**

- Live [stablecoin payroll API](https://www.toku.com/) and a [Rippling integration](https://www.toku.com/resources/how-toku-brings-stablecoin-payroll-to-rippling) that pays employees in USDC from payroll runs.
- Expanding the same stack from crypto employers to AI companies, which adds fiat-heavy payroll volume.

**Pain**

- Each payroll run is funded in fiat, paid out in stablecoins or tokens, and reported for tax in local currency. That is three ledgers to tie out per run.
- Customer funds sit in pooled accounts. Toku must prove which employer owns which dollar at any moment.
- A run that pays twice, or pays before funds clear, is a direct cash loss to Toku.

**How Formance plugs in**

- Formance Ledger becomes the system of record between Rippling (payroll input), the bank (funding), and the wallet or custodian (payout).
- One sub-account per employer and per employee inside the omnibus account. Balance rules block a payout that exceeds funded cash.
- Each run posts as one atomic transaction: fiat in, FX, stablecoin out, fees. It cannot partially fail.
- Reconciliation matches bank and onchain records to the ledger daily and flags breaks before the next run.

**Money at stake (estimate)**

- Build and maintain a multi-asset ledger in-house: 2 engineers at $200K loaded = $400K per year.
- Manual reconciliation of fiat to onchain payouts: 1 FTE at $120K per year.
- Formance at $60K to $120K replaces most of that $520K. One prevented duplicate payroll run on a 500-person customer can exceed the annual contract.

**Stakeholders**

| Role | Name | Title | Email | LinkedIn |
| --- | --- | --- | --- | --- |
| Champion | Mike Sharpe | CTO, Co-Founder | <michael@toku.com> | [Profile](https://www.linkedin.com/in/mike-sharpe-a9022942/) |
| Technical | Spencer Binney | CTO, Co-Founder | Not found | [Profile](https://www.linkedin.com/in/spencer-binney-1695324/) |
| Economic buyer | Kenneth O'Friel | CEO, Co-Founder | <ken@toku.com> | [Profile](https://www.linkedin.com/in/kenneth-o-friel-234ab073/) |
| Finance | Stefan Stadlinger | Head of Finance | Pending | [Profile](https://www.linkedin.com/in/stefanstadlinger/) |
| Finance ops | Sujatha S. | Finance Controller | <sujatha@toku.com> | [Profile](https://www.linkedin.com/in/sujathashankar/) |

**Play**

1. Nov: email Mike Sharpe. Lead with how they tie fiat funding to USDC payouts per Rippling run.
2. Nov: separate note to Stefan Stadlinger on month-end close time across fiat and stablecoin.
3. Jan: 45-minute technical session with both CTOs. Map one payroll run end to end in Formance.
4. Feb: sandbox on one live employer. Success metric: zero manual matches for one month of runs.
5. Mar: close with Ken O'Friel on cost replaced vs in-house build.

**Confirm on first call:** current ledger, number of employers paid per month, and who owns reconciliation today.

## 2. Custodia Bank

[custodiabank.com](https://custodiabank.com/) | Wyoming special purpose depository institution | Cheyenne, WY | 19 employees | Tier 2 | Est. ACV $120K to $250K

**Trigger**

- Issuing [Avit](https://custodiabank.com/about), a payment stablecoin on the Hazel Network, plus tokenized deposits with onchain settlement ([white paper](https://custodiabank.com/Hazel-Network-White-Paper.pdf)).
- Wyoming SPDI rules require fiat deposits to be [100% reserved](https://custodiabank.com/licenses-and-disclosures).

**Pain**

- Every token issued must tie to a reserved dollar, every day. Any gap is a regulatory finding.
- Balances live in three places: the bank core, smart contracts, and custody wallets. Examiners want one answer.
- A 19-person bank cannot staff a ledger engineering team and a reconciliation team at the same time.

**How Formance plugs in**

- Formance sits between the bank core and the Hazel Network contracts as the sub-ledger for Avit and tokenized deposits.
- Each mint and burn posts against the reserve account in one atomic transaction. Balance rules stop a mint without matching reserves.
- Per-client ownership is tracked inside omnibus reserve and custody accounts.
- Immutable history from onchain hash to fiat leg gives examiners a reserve report on demand.

**Money at stake (estimate)**

- In-house ledger build: 2 to 3 engineers at $200K loaded = $400K to $600K per year, more than 10% of revenue at a $5M to $10M band.
- Daily reserve reconciliation by hand: 1 FTE at $130K per year.
- One reserve shortfall flagged in an exam can halt issuance. That pause costs more than the contract.

**Stakeholders**

| Role | Name | Title | Email | LinkedIn |
| --- | --- | --- | --- | --- |
| Champion | Josh Marlow-Grell | Head of Engineering | <josh@custodiabank.com> | [Profile](https://www.linkedin.com/in/josh-marlow-grell-ba230326/) |
| Economic buyer | Mike Borges | CFO | <mike.borges@custodiabank.com> | [Profile](https://www.linkedin.com/in/michaelborgescpa/) |
| Executive sponsor | Caitlin Long | Founder and CEO | <caitlin@custodiabank.com> | [Profile](https://www.linkedin.com/in/caitlin-long-/) |

**Play**

1. Nov: email Josh Marlow-Grell on how Avit mints are reconciled to reserves today.
2. Nov: email Mike Borges with a one-page daily reserve report mockup from Formance.
3. Jan: workshop on the Hazel Network flow: deposit, mint, transfer, redeem.
4. Feb: self-hosted proof of concept. Custodia keeps data in its own environment, which suits bank security review.
5. Mar to Apr: present to Caitlin Long as exam-ready reserve reporting at a fraction of build cost.

**Confirm on first call:** core banking vendor, Avit launch date and volume, and current reserve reporting process.

## 3. MoonPay Enterprise (formerly Iron)

[iron.xyz](https://iron.xyz/) and [moonpay.com/enterprise](https://www.moonpay.com/enterprise) | Stablecoin payments API for enterprises | New York, Berlin | 36 employees (Enterprise unit) | Tier 2 | Est. ACV $120K to $250K

**Trigger**

- MoonPay bought Iron in a [nine-figure deal](https://www.theblock.co/post/346135/moonpay-acquires-stablecoin-infrastructure-firm-iron-in-a-deal-worth-at-least-100-million) in March 2025, after buying Helio for $175M.
- Iron relaunched as [MoonPay Enterprise](https://support.moonpay.com/en/articles/682861-moonpay-enterprise-s-product-suite-at-a-glance) in 2026: one API for onramp, offramp, swaps, payments, and bank rails.
- Max von Wallenberg became CEO of Enterprise in August 2026.

**Pain**

- Three acquired stacks (Iron, Helio, Meso) now sit behind one product. Each came with its own balances and transaction records.
- Enterprise clients hold balances in pooled fiat and stablecoin accounts. MoonPay must show each client its exact position.
- Cross-rail flows (bank in, stablecoin out, swap in between) break easily when ledgers do not agree.

**How Formance plugs in**

- Formance becomes the single ledger under the MoonPay Enterprise API. Iron, Helio, and Meso events post into one chart of accounts.
- One account per enterprise client and per end user inside each omnibus account, with posted, pending, and available balances.
- Each onramp, swap, and payout posts as one atomic transaction across fiat and stablecoin legs.
- Reconciliation connectors match bank, PSP, and onchain data to the ledger and surface breaks per client.

**Money at stake (estimate)**

- Merging three ledgers in-house: 3 to 4 engineers for 12 months = $600K to $800K, plus ongoing upkeep.
- At $1B monthly flow, unresolved breaks of 0.01% equal $100K per month held in suspense or written off.
- Formance at $120K to $250K costs less than one quarter of the build.

**Stakeholders**

| Role | Name | Title | Email | LinkedIn |
| --- | --- | --- | --- | --- |
| Champion | Bruno Wozniak | Director of Engineering, MoonPay Enterprise | Not verified | [Profile](https://www.linkedin.com/in/brunowozniak/) |
| Economic buyer | Max von Wallenberg | CEO, Enterprise | Pending | [Profile](https://www.linkedin.com/in/maxvonwallenberg/) |
| Technical | Tanaka Mutakwa | Senior Engineering Manager, MoonPay | Not found | [Profile](https://www.linkedin.com/in/trmutakwa/) |
| Institutional | Caroline D. Pham | CEO, MoonPay Institutional | <cpham@moonpay.com> | [Profile](https://www.linkedin.com/in/carolinedpham/) |
| Executive sponsor | Ivan Soto-Wright | Founder and CEO, MoonPay | Not found | [Profile](https://www.linkedin.com/in/isotowright/) |

**Play**

1. Nov: LinkedIn message to Bruno Wozniak. Ask how Iron, Helio, and Meso balances are unified today.
2. Nov: email Max von Wallenberg. Frame Formance as the ledger behind one Enterprise API.
3. Jan: architecture session in Berlin or New York. Map one onramp-to-payout flow across the acquired rails.
4. Feb: proof of concept on one rail (Iron) with reconciliation against bank and chain.
5. Apr: close Enterprise unit. Use it as the reference to expand into MoonPay consumer and Institutional.

**Confirm on first call:** which ledger Iron runs today, migration plan for Helio and Meso, and monthly enterprise volume.

## 4. Rail

[rail.io](https://rail.io/) | Fiat and stablecoin payment infrastructure for fintechs and enterprises | Toronto, Miami | 214 employees | Tier 2 | Est. ACV $120K to $250K

**Trigger**

- Live products for [RLUSD tokenization](https://rail.io/products/tokenization), [stablecoin acceptance](https://rail.io/use-case/accept-stablecoin-payments), and global payouts.
- Reported acquisition by Ripple in 2025. Verify status before outreach; if confirmed, Rail is the land account into Ripple.

**Pain**

- Rail sells fiat and stablecoin rails to other fintechs. Each client needs its own balances, fees, and statements.
- Funds move across banks, stablecoin issuers, and chains. A payout can settle on one side and fail on the other.
- If Rail sits inside Ripple, its books must roll up to Ripple's RLUSD reserve and treasury reporting.

**How Formance plugs in**

- Formance becomes the client ledger behind the Rail API. One account per client and per end beneficiary.
- Each payout posts fiat debit, FX, stablecoin credit, and fee in one atomic transaction.
- Reconciliation matches bank statements, issuer records, and onchain transfers to the ledger and shows breaks by client.
- Ledger exports give Ripple finance a clean roll-up without rebuilding Rail's stack.

**Money at stake (estimate)**

- Payments-ops staff matching fiat and chain records by hand: 2 FTE at $110K = $220K per year.
- At $500M monthly flow, a 0.01% unresolved break rate is $50K per month in suspense.
- In-house ledger upkeep: 2 engineers at $200K loaded = $400K per year.

**Stakeholders**

| Role | Name | Title | Email | LinkedIn |
| --- | --- | --- | --- | --- |
| Economic buyer | Jeff Tran | CFO | <jeff.tran@rail.io> | [Profile](https://www.linkedin.com/in/jeff-tran-cpa/) |
| Champion | Not found | CTO or Head of Engineering | Open | Search Rail engineering on LinkedIn |

**Play**

1. Oct: confirm Ripple ownership and find the engineering lead (LinkedIn, Rail careers page).
2. Nov: email Jeff Tran on close time and per-client statements across fiat and stablecoin.
3. Nov: ask Jeff for the intro to engineering. Lead with the reconciliation pain, not the ledger.
4. Jan: discovery on one corridor (USD to stablecoin to local payout). Map breaks and manual work.
5. Feb to Apr: proof of concept on that corridor, then close. Use as the reference into Ripple treasury.

**Confirm on first call:** Ripple ownership, current ledger, monthly volume, and who owns reconciliation.

## 5. M0

[m0.org](https://www.m0.org/) | Platform for branded stablecoins and tokenized money | New York | 56 employees | Tier 2 | Est. ACV $120K to $250K

**Trigger**

- [PYUSDx launched](https://www.linkedin.com/posts/m0-infrastructure_pyusdx-is-live-and-already-surpassed-100-activity-7503879783622189056-0tiE) in September 2026, built with PayPal and MoonPay. Apps can issue their own stablecoins backed by PYUSD.
- M0 reports 20+ products live and $24B in annual volume, powering MetaMask, KAST, and Exodus, with issuance through Anchorage, Bridge, MoonPay, and 1Money.

**Pain**

- Every branded coin on M0 needs an offchain record: who minted, which reserve backs it, and what each partner earns.
- Revenue share on reserve yield is split across M0, issuers, and apps. Errors here mean overpaying partners or disputes.
- Partners under GENIUS and MiCA will ask M0 for audit-grade statements per coin.

**How Formance plugs in**

- Formance runs alongside the M0 protocol as the offchain ledger. One ledger per branded coin, one account per partner.
- Mint, burn, and yield events from chain post into Formance with the onchain hash attached.
- Revenue share runs as Formance transactions with fixed split rules, so every payout traces to its source.
- Partner statements and reserve attribution come straight from the ledger.
- Second angle: offer Formance to M0's builders as the ledger for their own apps. That makes M0 a channel, not just a customer.

**Money at stake (estimate)**

- A 1% split error on $10M in annual reserve yield is $100K paid to the wrong party.
- Partner statements and reconciliation by hand: 1 to 2 finance FTE at $130K each.
- Building per-coin offchain accounting in-house: 2 engineers at $200K loaded = $400K per year.

**Stakeholders**

| Role | Name | Title | Email | LinkedIn |
| --- | --- | --- | --- | --- |
| Champion | Antonina Norair | CTO | <antonina.norair@m0.xyz> | [Profile](https://www.linkedin.com/in/antoninanorair/) |
| Technical | Gregory Di Prisco | Co-Founder, Chief Architect | <greg@m0.xyz> | [Profile](https://www.linkedin.com/in/gregory-di-prisco-0672a9125/) |
| Economic buyer | Carlo Alberto Verona | Head of Finance | <carloalberto.verona@m0.xyz> | [Profile](https://www.linkedin.com/in/carloalberto222/) |
| Executive sponsor | Luca Prosperi | CEO, Co-Founder | Pending | [Profile](https://www.linkedin.com/in/lucaprosperi/) |

**Play**

1. Oct: ask PayPal Ventures (Formance investor) for a warm intro through the PYUSDx relationship.
2. Nov: email Carlo Alberto Verona on how revenue share and partner statements are produced per coin.
3. Nov: email Antonina Norair on syncing onchain events into an offchain ledger.
4. Jan: workshop on PYUSDx: mint, yield accrual, split, partner payout.
5. Feb to Mar: close core ledger deal, then pitch a builder program that bundles Formance for M0 partners.

**Confirm on first call:** current offchain accounting tool, number of live coins, and how yield splits are calculated today.

## 6. KOHO

[koho.ca](https://www.koho.ca/) | Consumer neobank: card, savings, credit, lending | Vancouver, Toronto | 473 employees | Tier 2 | Est. ACV $120K to $250K

**Trigger**

- 2026 hires of a [Treasurer](https://ca.linkedin.com/in/hoeegsberg) (Jan 2026, owns reconciliation to GL) and a [Senior Payments Operations Analyst](https://ca.linkedin.com/in/chloeerazua). New finance owners re-examine tooling.
- Backed by Portage, a Formance investor. Warm intro available.
- Accounts are issued through a [partner institution](https://help.koho.ca/hc/en-us/articles/360047450451-Who-issues-my-KOHO-account), so KOHO's books must match the partner's.

**Pain**

- 1.7M users across card, savings, credit, and lending. Each product moves money on a different rail and posts to a different system.
- Card settlement, interest, cashback, and loan repayments each need to split into principal, interest, and fees correctly.
- Any gap between KOHO's balances and the partner institution's records is a regulatory and customer-trust risk.

**How Formance plugs in**

- Formance becomes the product ledger across card, savings, and credit. One account per user per product.
- Card auth, settlement, and reversal post as atomic transactions with pending and available balances.
- Loan repayments split into principal, interest, and fees in one posting. This is the Liberis pattern Formance already runs in production.
- Daily reconciliation against the partner institution and card processor, with breaks routed to the Treasurer's team.

**Money at stake (estimate)**

- Payments ops and treasury reconciliation: 3 FTE at $100K CAD = $300K CAD per year, much of it matching files.
- Card disputes and reversals booked wrong: 0.05% on $2B annual card spend = $1M per year at risk.
- Formance at $120K to $250K pays back if it removes one FTE and cuts write-offs by a fraction.

**Stakeholders**

| Role | Name | Title | Email | LinkedIn |
| --- | --- | --- | --- | --- |
| Champion | David Kormushoff | CTO | <david.kormushoff@koho.ca> | [Profile](https://www.linkedin.com/in/davidkormushoff/) |
| Economic buyer | Kelly Brink | CFO | <kelly.brink@koho.ca> | [Profile](https://www.linkedin.com/in/kelly-brink-283b993/) |
| Product | Rusen Baragiola | Chief Product Officer | <rusen.baragiola@koho.ca> | [Profile](https://www.linkedin.com/in/rusenbaragiola/) |
| Executive sponsor | Daniel Eberhard | CEO | Pending | [Profile](https://www.linkedin.com/in/danieleberhard/) |
| Finance ops | Treasurer (hired Jan 2026) | Treasurer | Not enriched | [Profile](https://ca.linkedin.com/in/hoeegsberg) |

**Play**

1. Oct: ask Portage's value-creation team for an intro to Kelly Brink.
2. Nov: email the Treasurer on time spent reconciling partner and processor files to GL.
3. Nov: email David Kormushoff on one ledger across card, savings, and credit.
4. Jan: discovery with finance and engineering together. Pick one product (credit) for a pilot.
5. Feb to Apr: pilot on credit repayments, then expand to card and savings.

**Confirm on first call:** current ledger and core vendor, partner institution reporting cadence, and annual card volume.

## 7. Reap

[reap.global](https://reap.global/) | Stablecoin card issuing, cross-border payments, business accounts | Hong Kong | 274 employees | Tier 3 | Est. ACV $250K to $500K

**Trigger**

- Payward, Kraken's parent, [announced](https://www.payward.com/press-release/payward-acquires-reap) the Reap acquisition in May 2026 and [closed it](https://reap.global/newsroom/payward-completes-acquisition-of-reap) in July 2026.
- [Visa partnership](https://www.visa.com.sg/about-visa/newsroom/press-releases/reap-and-visa-collaborate-to-launch-stablecoin-card-programs-across-100-markets.html) in September 2026 to launch stablecoin-linked card programs in 100+ markets.

**Pain**

- Card programs in 100+ markets mean card auth in fiat, funding in stablecoins, and settlement with Visa in local currency. Every swipe touches three balances.
- Each program partner needs its own balances and statements inside Reap's pooled accounts.
- Post-acquisition, Reap's books must roll up into Payward next to Kraken and NinjaTrader.

**How Formance plugs in**

- Formance becomes the card program ledger: one account per program, per business client, per cardholder.
- Auth holds, settlement, reversals, and FX post as atomic transactions with pending and available balances.
- Stablecoin funding and Visa settlement reconcile against the ledger daily, per program.
- A clean, exportable ledger makes Payward consolidation a data feed, not a migration.

**Money at stake (estimate)**

- Launching 100+ market programs on a homegrown ledger: 4 engineers at $180K loaded = $720K per year.
- Settlement breaks at 0.02% on $3B annual card volume = $600K per year held or written off.
- Win here is the reference into Payward: Kraken and NinjaTrader (Tier 5 and Tier 3 in the map).

**Stakeholders**

| Role | Name | Title | Email | LinkedIn |
| --- | --- | --- | --- | --- |
| Champion | Alberto Fiochi | Product and Engineering Lead, NA and LAC | <alberto.fiochi@reap.global> | [Profile](https://www.linkedin.com/in/alberto-fiochi-b092394/) |
| Technical | Emmanuel Ofembe | Engineering Manager | Not found | [Profile](https://www.linkedin.com/in/ofembe/) |
| Product | Ajay Singh | Product Lead | <ajay@reap.global> | [Profile](https://www.linkedin.com/in/ajay-singh-425060119/) |
| Product | OnTing Chan | Senior Product Manager | <onting.chan@reap.global> | [Profile](https://www.linkedin.com/in/ontingchan/) |
| Economic buyer | Daren Guo | Co-Founder | <daren@reap.global> | [Profile](https://www.linkedin.com/in/daren-guo/) |
| Executive sponsor | Kevin Kang | Co-Founder | Not found | [Profile](https://www.linkedin.com/in/kevin-kang-07086821/) |
| Compliance | Joy Marzan | Senior Scheme Compliance Officer | <joy.marzan@reap.global> | [Profile](https://www.linkedin.com/in/joyrachellamarzan/) |

**Play**

1. Nov: email Alberto Fiochi. He owns NA and LAC, the US-facing region closest to the NY team. Lead with Visa program launches.
2. Nov: email Daren Guo on program-level balances and Payward reporting.
3. Jan: discovery on one new Visa program: funding, auth, settlement, partner statement.
4. Feb to Apr: pilot that program on Formance and close.
5. May: use the Reap result to open Payward finance and NinjaTrader.

**Confirm on first call:** current ledger, Payward integration timeline, and card volume per program.

## 8. Crypto Finance (Deutsche Boerse Group)

[crypto-finance.com](https://www.crypto-finance.com/) | Institutional crypto trading, custody, settlement | Zurich, Frankfurt | 266 employees | Tier 3 | Est. ACV $250K to $500K

**Trigger**

- Two payment pilots on Google Cloud Universal Ledger with AMINA and Incore Bank: [Nov 2025](https://crypto-finance.com/switzerlands-amina-bank-and-crypto-finance-group-complete-successful-payment-infrastructure-pilot-on-google-cloud-universal-ledger) and [Apr 2026](https://crypto-finance.com/crypto-finance-amina-and-incore-bank-complete-second-phase-payment-infrastructure-pilot-on-google-cloud-universal-ledger-for-instant-account-to-account-transfers). They are actively evaluating ledger infrastructure.
- [Trever partnership](https://crypto-finance.com/crypto-finance-x-trever-enhanced-institutional-digital-asset-trading-and-settlement-capabilities) for trading and settlement, Sept 2026.
- New leadership: [Chief Commercial Officer](https://crypto-finance.com/crypto-finance-appoints-mike-schwitalla-as-chief-commercial-officer) (Jan 2026) and [Germany Managing Director](https://crypto-finance.com/laura-hermann-appointed-managing-director-at-crypto-finance-deutschland-gmbh) (Sept 2026).
- Holds FINMA (Switzerland) and BaFin plus MiCAR (Germany) licenses.

**Pain**

- Two regulated entities, two regulators, one client base. Client positions must reconcile across custody, trading, and fiat accounts in each.
- MiCAR requires segregation of client assets and audit-ready records per client.
- GCUL handles settlement between institutions. It does not replace the internal client ledger and reconciliation.

**How Formance plugs in**

- Formance is the internal client ledger beside GCUL: one account per client, per asset, per legal entity.
- Trades, custody movements, and fiat legs post as atomic transactions with full history.
- Reconciliation matches custody wallets, GCUL settlement, and bank accounts to client positions daily.
- Self-hosted deployment keeps data in Swiss and German environments for regulators.

**Money at stake (estimate)**

- Client asset reconciliation across two entities: 3 operations FTE at CHF 130K = CHF 390K per year.
- A MiCAR segregation finding can restrict new client onboarding in the EU until fixed.
- Win here is the reference into Deutsche Boerse and Clearstream digital assets (Tier 5 in the map).

**Stakeholders**

| Role | Name | Title | Email | LinkedIn |
| --- | --- | --- | --- | --- |
| Champion | Nathaniel Zollinger | CIO and CTO | <nathaniel.zollinger@crypto-finance.com> | [Profile](https://www.linkedin.com/in/nathaniel-zollinger-2b578446/) |
| Economic buyer | Florian Lachenmeier | CFO | <florian.lachenmeier@crypto-finance.com> | [Profile](https://www.linkedin.com/in/florian-lachenmeier-2114a167/) |
| Compliance | Yi Zhao | Chief Compliance Officer | <yi.zhao@crypto-finance.com> | [Profile](https://www.linkedin.com/in/dr-jur-yi-zhao-ll-m-39a243113/) |

**Play**

1. Nov: email Nathaniel Zollinger. Ask what the GCUL pilots showed about internal client ledger gaps.
2. Nov: email Yi Zhao on MiCAR client asset segregation reporting.
3. Dec: Formance Paris team books an in-person meeting in Zurich for January.
4. Jan to Feb: workshop on one entity (Germany, MiCAR). Self-hosted proof of concept.
5. Apr to May: close, then use the result to reach Deutsche Boerse digital assets.

**Confirm on first call:** current client ledger vendor, GCUL production plans, and number of client accounts per entity.

## Sources

- Contacts, emails, ledger stack, fit, and signals: Clay (Morton Street workspace), enrichment run Oct 6, 2026.
- [Formance AE postings, $100K to $300K ACV](https://startup.jobs/senior-account-executive-formance-8780947)
- [MoonPay acquires Iron, The Block](https://www.theblock.co/post/346135/moonpay-acquires-stablecoin-infrastructure-firm-iron-in-a-deal-worth-at-least-100-million)
- Company pages and press releases are linked in each brief.
