// P1 account playbooks. Each is a sequence of real ledger transactions that must pass the
// same overdraft / atomicity rules as Formance. Flows are hypotheses from the account brief,
// not claims about the companies' actual internal systems.

import { toMinor, type LedgerState, balanceOf, formatAmount } from "./ledger";
import type { ScenarioStep } from "./sim";

const USD = "USD/2";
const USDC = "USDC/6";
const CHF = "CHF/2";
const BTC = "BTC/8";
const MXN = "MXN/2";
const RLUSD = "RLUSD/6";
const AVIT = "AVIT/2";
const PYUSDX = "PYUSDX/6";

export type Invariant = { label: string; ok: boolean; detail: string };

export type Playbook = {
  id: string;
  name: string;
  category: string;
  tier: number;
  acv: string;
  trigger: string;
  problem: string;
  pain: string;
  flow: string[];
  defaultAmount: number;
  amountLabel: string;
  steps: (amount: number, ns: string) => ScenarioStep[];
  invariants?: (l: LedgerState, ns: string) => Invariant[];
};

const p = (source: string, destination: string, amount: number, asset: string) => ({ source, destination, amount, asset });
const pct = (n: number, r: number) => Math.round(n * r);

export const PLAYBOOKS: Playbook[] = [
  {
    id: "toku",
    name: "Toku",
    category: "Stablecoin payroll",
    tier: 1,
    acv: "$60K–$120K",
    trigger: "Stablecoin payroll API + Rippling integration",
    problem: "Fiat funding, stablecoin payout and local-currency reporting must reconcile per payroll run.",
    pain: "One payroll run touches a bank, an FX desk, a USDC treasury and N employee wallets. If any leg fails the run must not half-execute.",
    flow: ["Employer bank", "Toku omnibus", "Ledger", "USDC treasury", "Employee wallets"],
    defaultAmount: 142_500,
    amountLabel: "Payroll run (USD)",
    steps: (amt, ns) => {
      const a = toMinor(amt, USD);
      const fee = pct(a, 0.005);
      const net = a - fee;
      const usdc = net * 10 ** 4; // USD/2 -> USDC/6 at 1:1
      const share = Math.floor(usdc / 3);
      return [
        { title: "Employer wires payroll funding", detail: "Bank wire lands in Toku's omnibus account", postings: [p("world", `${ns}:banks:omnibus`, a, USD)], external: { provider: "Employer bank (wire)", kind: "wire-in", asset: USD, amount: a } },
        { title: "Attribute funds to employer sub-ledger", detail: "Omnibus cash becomes employer-specific funds", postings: [p(`${ns}:banks:omnibus`, `${ns}:employers:linear:available`, a, USD)] },
        { title: "Treasury holds USDC liquidity", detail: "USDC minted via issuer into Toku treasury", postings: [p("world", `${ns}:treasury:usdc`, usdc, USDC)], external: { provider: "USDC issuer", kind: "mint", asset: USDC, amount: usdc } },
        {
          title: "Atomic payroll run: USD → USDC × 3 employees + fee",
          detail: "6 postings, 2 assets. Either every employee is paid or nobody is.",
          postings: [
            p(`${ns}:employers:linear:available`, `${ns}:fx:usd`, net, USD),
            p(`${ns}:employers:linear:available`, `${ns}:revenue:fees`, fee, USD),
            p(`${ns}:treasury:usdc`, `${ns}:employees:001:usdc`, share, USDC),
            p(`${ns}:treasury:usdc`, `${ns}:employees:002:usdc`, share, USDC),
            p(`${ns}:treasury:usdc`, `${ns}:employees:003:usdc`, usdc - 2 * share, USDC),
          ],
        },
        { title: "Employees withdraw on-chain", detail: "Employee 001 pulls USDC to a self-custody wallet", postings: [p(`${ns}:employees:001:usdc`, "world", share, USDC)], external: { provider: "Base (on-chain)", kind: "transfer-out", asset: USDC, amount: share } },
      ];
    },
    invariants: (l, ns) => {
      const left = balanceOf(l, `${ns}:employers:linear:available`, USD);
      return [{ label: "Employer funds fully disbursed", ok: left === 0, detail: `remaining ${formatAmount(left, USD)}` }];
    },
  },
  {
    id: "custodia",
    name: "Custodia Bank",
    category: "Stablecoin bank",
    tier: 2,
    acv: "$120K–$250K",
    trigger: "Avit stablecoin and tokenized deposits",
    problem: "Every token issued must tie to a reserved dollar across bank core, contracts and custody.",
    pain: "Proof-of-reserves is a continuous invariant, not a monthly spreadsheet.",
    flow: ["Bank core", "Reserve", "Ledger", "Hazel Network", "Token holders"],
    defaultAmount: 1_000_000,
    amountLabel: "Reserve deposit (USD)",
    steps: (amt, ns) => {
      const a = toMinor(amt, USD);
      const redeem = pct(a, 0.25);
      return [
        { title: "Customer deposits USD into reserve", detail: "Dollars land at the bank core", postings: [p("world", `${ns}:reserve:cash`, a, USD)], external: { provider: "Bank core", kind: "deposit", asset: USD, amount: a } },
        {
          title: "Mint Avit 1:1 against earmarked reserve",
          detail: "Issuance and reserve earmark happen in one atomic transaction",
          postings: [p(`${ns}:reserve:cash`, `${ns}:reserve:avit-backing`, a, USD), p("world", `${ns}:holders:anchorage-digital:avit`, a, AVIT)],
          external: { provider: "Hazel Network", kind: "mint", asset: AVIT, amount: a },
        },
        {
          title: "Redeem 25%: burn tokens, release reserve",
          detail: "Burn and wire-out are atomic: supply and backing never drift",
          postings: [p(`${ns}:holders:anchorage-digital:avit`, "world", redeem, AVIT), p(`${ns}:reserve:avit-backing`, "world", redeem, USD)],
          external: { provider: "Bank core", kind: "wire-out", asset: USD, amount: redeem },
        },
      ];
    },
    invariants: (l, ns) => {
      const backing = balanceOf(l, `${ns}:reserve:avit-backing`, USD);
      const supply = -balanceOf(l, "world", AVIT);
      return [{ label: "Reserve backing = Avit supply", ok: backing === supply, detail: `${formatAmount(backing, USD)} backing vs ${formatAmount(supply, AVIT)} outstanding` }];
    },
  },
  {
    id: "moonpay",
    name: "MoonPay Enterprise",
    category: "Enterprise stablecoin payments",
    tier: 2,
    acv: "$120K–$250K",
    trigger: "Iron rebranded into MoonPay Enterprise",
    problem: "Acquired rails need one client-level financial state across onramp, swap and payout.",
    pain: "At $1B monthly flow, a 0.01% unresolved break rate is $100K/month in suspense.",
    flow: ["Enterprise client", "Onramp", "Ledger", "Swap", "Payout"],
    defaultAmount: 25_000,
    amountLabel: "Onramp (USD)",
    steps: (amt, ns) => {
      const a = toMinor(amt, USD);
      const fee = pct(a, 0.01);
      const out = (a - fee) * 10 ** 4;
      return [
        { title: "Liquidity pool funded", detail: "Stablecoin inventory available for swaps", postings: [p("world", `${ns}:liquidity:usdc`, out * 2, USDC)] },
        { title: "Client onramps USD", detail: "ACH pull from the enterprise client", postings: [p("world", `${ns}:clients:shopify:usd`, a, USD)], external: { provider: "Onramp bank (ACH)", kind: "pay-in", asset: USD, amount: a } },
        {
          title: "Swap USD → USDC with 1% fee",
          detail: "Same client, two assets, one atomic state change",
          postings: [p(`${ns}:clients:shopify:usd`, `${ns}:fx:usd`, a - fee, USD), p(`${ns}:clients:shopify:usd`, `${ns}:revenue:fees`, fee, USD), p(`${ns}:liquidity:usdc`, `${ns}:clients:shopify:usdc`, out, USDC)],
        },
        { title: "Payout to beneficiary wallet", detail: "USDC leaves via the acquired payout rail", postings: [p(`${ns}:clients:shopify:usdc`, "world", out, USDC)], external: { provider: "Payout rail (Polygon)", kind: "payout", asset: USDC, amount: out } },
      ];
    },
  },
  {
    id: "rail",
    name: "Rail",
    category: "Fiat + stablecoin infrastructure",
    tier: 2,
    acv: "$120K–$250K",
    trigger: "RLUSD tokenization + stablecoin payouts",
    problem: "Client balances and settlement need to reconcile across banks, issuers and chains.",
    pain: "At $500M monthly flow, a 0.01% break rate is $50K/month in suspense.",
    flow: ["Client", "Bank", "Ledger", "RLUSD", "MXN payout"],
    defaultAmount: 50_000,
    amountLabel: "Client funding (USD)",
    steps: (amt, ns) => {
      const a = toMinor(amt, USD);
      const fee = pct(a, 0.004);
      const rl = (a - fee) * 10 ** 4;
      const mxn = Math.round(((a - fee) / 100) * 18.2 * 100);
      return [
        { title: "MXN liquidity at local partner", detail: "Pre-funded local payout account", postings: [p("world", `${ns}:liquidity:mxn`, mxn * 2, MXN), p("world", `${ns}:liquidity:rlusd`, rl * 2, RLUSD)] },
        { title: "Client funds in USD", detail: "Fedwire into Rail's client account", postings: [p("world", `${ns}:clients:flexport:usd`, a, USD)], external: { provider: "US bank (Fedwire)", kind: "wire-in", asset: USD, amount: a } },
        { title: "Convert USD → RLUSD", detail: "Tokenize into Ripple USD", postings: [p(`${ns}:clients:flexport:usd`, `${ns}:fx:usd`, a - fee, USD), p(`${ns}:clients:flexport:usd`, `${ns}:revenue:fx`, fee, USD), p(`${ns}:liquidity:rlusd`, `${ns}:clients:flexport:rlusd`, rl, RLUSD)] },
        { title: "RLUSD → MXN for beneficiary", detail: "Cross-asset leg settled atomically", postings: [p(`${ns}:clients:flexport:rlusd`, `${ns}:fx:rlusd`, rl, RLUSD), p(`${ns}:liquidity:mxn`, `${ns}:beneficiaries:grupo-bimbo:mxn`, mxn, MXN)] },
        { title: "Local payout via SPEI", detail: "Pesos leave to the supplier's Mexican bank", postings: [p(`${ns}:beneficiaries:grupo-bimbo:mxn`, "world", mxn, MXN)], external: { provider: "SPEI (Mexico)", kind: "payout", asset: MXN, amount: mxn } },
      ];
    },
  },
  {
    id: "m0",
    name: "M0",
    category: "Stablecoin infrastructure",
    tier: 2,
    acv: "$120K–$250K",
    trigger: "PYUSDx launch with PayPal",
    problem: "Mint, reserve, yield and revenue-share attribution need a traceable off-chain record.",
    pain: "Per-coin yield splits across partners become an audit problem without deterministic rules.",
    flow: ["T-bill reserve", "M0 protocol", "Ledger", "Partner", "Revenue share"],
    defaultAmount: 1_000_000,
    amountLabel: "Mint (USD reserve)",
    steps: (amt, ns) => {
      const a = toMinor(amt, USD);
      const tokens = a * 10 ** 4;
      const y = pct(a, 0.045 / 12);
      const partner = pct(y, 0.7);
      return [
        { title: "Reserve deposited in T-bills", detail: "Custodian confirms eligible collateral", postings: [p("world", `${ns}:reserves:tbills`, a, USD)], external: { provider: "Reserve custodian", kind: "deposit", asset: USD, amount: a } },
        { title: "Mint PYUSDx to partner", detail: "Branded stablecoin minted against the reserve", postings: [p("world", `${ns}:partners:paypal:pyusdx`, tokens, PYUSDX)], external: { provider: "M0 protocol", kind: "mint", asset: PYUSDX, amount: tokens } },
        { title: "Monthly yield accrues (4.5% APY)", detail: "Custodian yield report", postings: [p("world", `${ns}:yield:accrued`, y, USD)], external: { provider: "Reserve custodian", kind: "yield", asset: USD, amount: y } },
        { title: "Deterministic 70/30 revenue split", detail: "Partner share and protocol share in one transaction", postings: [p(`${ns}:yield:accrued`, `${ns}:partners:paypal:revenue`, partner, USD), p(`${ns}:yield:accrued`, `${ns}:protocol:revenue`, y - partner, USD)] },
      ];
    },
    invariants: (l, ns) => {
      const reserve = balanceOf(l, `${ns}:reserves:tbills`, USD) * 10 ** 4;
      const supply = -balanceOf(l, "world", PYUSDX);
      return [
        { label: "Reserve ≥ PYUSDx supply", ok: reserve >= supply, detail: `${formatAmount(reserve / 10 ** 4, USD)} reserve vs ${formatAmount(supply, PYUSDX)} supply` },
        { label: "Yield fully distributed", ok: balanceOf(l, `${ns}:yield:accrued`, USD) === 0, detail: "accrued yield account is empty" },
      ];
    },
  },
  {
    id: "koho",
    name: "KOHO",
    category: "Neobank",
    tier: 2,
    acv: "$120K–$250K",
    trigger: "Payments ops + treasurer hires",
    problem: "Card, savings, credit and lending flows need product-level balances and partner reconciliation.",
    pain: "Every product launch adds another set of balances finance has to tie out to the partner institution.",
    flow: ["Payroll deposit", "Spending", "Ledger", "Card network", "Credit line"],
    defaultAmount: 2_400,
    amountLabel: "Direct deposit (USD)",
    steps: (amt, ns) => {
      const a = toMinor(amt, USD);
      const auth = toMinor(86.4, USD);
      const ic = pct(auth, 0.015);
      const repay = toMinor(300, USD);
      return [
        { title: "Payroll direct deposit", detail: "Partner institution credits the user", postings: [p("world", `${ns}:users:maya:spending`, a, USD)], external: { provider: "Partner institution", kind: "direct-deposit", asset: USD, amount: a } },
        { title: "Card authorization $86.40", detail: "Available → pending", postings: [p(`${ns}:users:maya:spending`, `${ns}:users:maya:holds`, auth, USD)], external: { provider: "Visa", kind: "authorization", asset: USD, amount: auth } },
        { title: "Card settlement + interchange", detail: "Hold clears to network payable; interchange recognised", postings: [p(`${ns}:users:maya:holds`, `${ns}:networks:visa:payable`, auth - ic, USD), p(`${ns}:users:maya:holds`, `${ns}:revenue:interchange`, ic, USD)] },
        { title: "Credit-builder repayment split", detail: "One payment → principal, interest and fees", postings: [p(`${ns}:users:maya:spending`, `${ns}:loans:maya:principal-repaid`, pct(repay, 0.8), USD), p(`${ns}:users:maya:spending`, `${ns}:revenue:interest`, pct(repay, 0.15), USD), p(`${ns}:users:maya:spending`, `${ns}:revenue:fees`, repay - pct(repay, 0.8) - pct(repay, 0.15), USD)] },
      ];
    },
  },
  {
    id: "reap",
    name: "Reap",
    category: "Stablecoin card issuing",
    tier: 3,
    acv: "$250K–$500K",
    trigger: "Payward acquisition + Visa stablecoin card programs",
    problem: "Card authorization, stablecoin funding and local settlement touch multiple balances.",
    pain: "A card swipe in USD has to draw down a USDC program balance in real time.",
    flow: ["USDC funding", "Program", "Ledger", "Card auth", "Visa settlement"],
    defaultAmount: 2_500,
    amountLabel: "Program funding (USDC)",
    steps: (amt, ns) => {
      const a = toMinor(amt, USDC);
      const spend = toMinor(480, USD);
      return [
        { title: "USD settlement liquidity", detail: "Pre-funded account for Visa settlement", postings: [p("world", `${ns}:liquidity:usd`, toMinor(100_000, USD), USD)] },
        { title: "Corporate client funds program in USDC", detail: "On-chain deposit to the card program", postings: [p("world", `${ns}:programs:canva:usdc`, a, USDC)], external: { provider: "Ethereum (on-chain)", kind: "deposit", asset: USDC, amount: a } },
        { title: "Card auth $480: USDC drawn, USD hold placed", detail: "Cross-asset authorization in one transaction", postings: [p(`${ns}:programs:canva:usdc`, `${ns}:fx:usdc`, spend * 10 ** 4, USDC), p(`${ns}:liquidity:usd`, `${ns}:cardholders:anchorage-digital-007:holds`, spend, USD)], external: { provider: "Visa", kind: "authorization", asset: USD, amount: spend } },
        { title: "Visa clearing", detail: "Hold becomes network payable", postings: [p(`${ns}:cardholders:anchorage-digital-007:holds`, `${ns}:networks:visa:payable`, spend, USD)] },
        { title: "Net settlement wire to Visa", detail: "Payable leaves the books", postings: [p(`${ns}:networks:visa:payable`, "world", spend, USD)], external: { provider: "Visa settlement", kind: "wire-out", asset: USD, amount: spend } },
      ];
    },
  },
  {
    id: "crypto-finance",
    name: "Crypto Finance",
    category: "Institutional crypto",
    tier: 3,
    acv: "$250K–$500K",
    trigger: "Universal Ledger payment pilots",
    problem: "Client positions need to reconcile across custody, settlement and fiat accounts.",
    pain: "Regulators expect client-asset segregation to be provable at any moment.",
    flow: ["Client CHF", "Trading", "Ledger", "Custody", "Cold storage"],
    defaultAmount: 750_000,
    amountLabel: "Client funding (CHF)",
    steps: (amt, ns) => {
      const a = toMinor(amt, CHF);
      const fee = pct(a, 0.002);
      const btcPrice = 58_000; // CHF per BTC, illustrative
      const btc = Math.round(((a - fee) / 100 / btcPrice) * 1e8);
      return [
        { title: "Desk BTC inventory", detail: "House inventory available to fill client orders", postings: [p("world", `${ns}:house:inventory:btc`, btc * 2, BTC)] },
        { title: "Client wires CHF", detail: "SIC payment into the client's fiat account", postings: [p("world", `${ns}:clients:sygnum-bank:chf`, a, CHF)], external: { provider: "SIC (Swiss bank)", kind: "wire-in", asset: CHF, amount: a } },
        { title: "Buy BTC: CHF ↔ BTC delivery vs payment", detail: "Both legs + fee in one atomic transaction", postings: [p(`${ns}:clients:sygnum-bank:chf`, `${ns}:house:chf`, a - fee, CHF), p(`${ns}:clients:sygnum-bank:chf`, `${ns}:revenue:trading`, fee, CHF), p(`${ns}:house:inventory:btc`, `${ns}:clients:sygnum-bank:btc`, btc, BTC)] },
        { title: "Segregate to client cold custody", detail: "Client BTC moved to a segregated custody account", postings: [p(`${ns}:clients:sygnum-bank:btc`, `${ns}:custody:cold:sygnum-bank`, btc, BTC)], external: { provider: "Custodian", kind: "custody-transfer", asset: BTC, amount: btc } },
      ];
    },
    invariants: (l, ns) => [
      { label: "Client fiat fully deployed", ok: balanceOf(l, `${ns}:clients:sygnum-bank:chf`, CHF) === 0, detail: "no residual CHF in client account" },
      { label: "Client BTC segregated", ok: balanceOf(l, `${ns}:clients:sygnum-bank:btc`, BTC) === 0, detail: `${formatAmount(balanceOf(l, `${ns}:custody:cold:sygnum-bank`, BTC), BTC)} in cold custody` },
    ],
  },
];
