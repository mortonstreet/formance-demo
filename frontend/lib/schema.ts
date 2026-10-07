// Ledger schema for a workspace, in the shape Formance Studio uses: a chart of accounts,
// parameterized Numscript transaction templates (one per business event), and saved queries.

import { balanceOf, code, formatAmount, type LedgerState, type Tx } from "./ledger";
import { acct, type SimState } from "./sim";

export type Role = "customer funds" | "pending" | "platform" | "revenue" | "expense" | "in transit" | "exchange" | "network" | "payroll" | "workflow" | "external";
export type AccountPattern = { pattern: string; role: Role; description: string; match: RegExp };

export type Template = {
  id: string; // matches tx metadata.type
  name: string;
  event: string;
  unhappy?: boolean;
  vars: [string, "account" | "monetary" | "string" | "portion"][];
  script: string;
  bind: (tx: Tx) => Record<string, string>;
};

export type QueryResult = { columns: string[]; rows: (string | number)[][]; note?: string };
export type Query = { id: string; name: string; question: string; audience: string; run: (s: SimState) => QueryResult };

const m = (asset: string, amount: number) => `[${asset} ${amount}]`;
const p = (tx: Tx, i: number) => tx.postings[i];

/* ---------------- chart of accounts ---------------- */

export function chartOfAccounts(s: SimState): AccountPattern[] {
  const ns = s.client.playbookId;
  const list: AccountPattern[] = [
    { pattern: "world", role: "external", description: "Money entering or leaving the platform (banks, PSPs, chains, markets)", match: /^world$/ },
    { pattern: "users:{customer}:wallet", role: "customer funds", description: "Available balance owed to each customer, per asset", match: /^users:[^:]+:wallet$/ },
    { pattern: "users:{customer}:card:holds", role: "pending", description: "Card authorizations reserved until settlement", match: /^users:[^:]+:card:holds$/ },
    { pattern: "platform:treasury:operating", role: "platform", description: "Platform-owned operating capital", match: /^platform:treasury:operating$/ },
    { pattern: "platform:fx:liquidity", role: "platform", description: "Multi-asset liquidity pool used for conversions", match: /^platform:fx:liquidity$/ },
    { pattern: "platform:revenue:{stream}", role: "revenue", description: "Fees, FX spread and interchange earned", match: /^platform:revenue:/ },
    { pattern: "platform:expenses:{category}", role: "expense", description: "Costs absorbed, e.g. processing fees from short settlements", match: /^platform:expenses:/ },
    { pattern: "platform:payouts:{rail}:in-flight", role: "in transit", description: "Payouts debited from customers, awaiting rail confirmation", match: /^platform:payouts:[^:]+:in-flight$/ },
    { pattern: "platform:suspense:{provider}", role: "platform", description: "Receivables opened by reconciliation breaks", match: /^platform:suspense:/ },
    { pattern: "networks:visa:payable", role: "network", description: "Settled card spend owed to the card network", match: /^networks:visa:payable$/ },
    { pattern: "exchanges:kraken:{asset}", role: "exchange", description: "Platform balance held at Kraken per asset (reconciled to BalanceEx)", match: /^exchanges:kraken:(?!fees)[^:]+$/ },
    { pattern: "exchanges:kraken:fees", role: "expense", description: "Trading fees charged by Kraken", match: /^exchanges:kraken:fees$/ },
    { pattern: "payroll:employers:{employer}:available", role: "payroll", description: "Employer funds received for payroll runs", match: /^payroll:employers:[^:]+:available$/ },
    { pattern: "payroll:employees:{employer}:{employee}:{asset}", role: "payroll", description: "Net pay owed to each employee until paid out", match: /^payroll:employees:/ },
    { pattern: "payroll:treasury:usdc", role: "payroll", description: "USDC inventory used to pay stablecoin salaries", match: /^payroll:treasury:usdc$/ },
    { pattern: "payroll:fx:usd · payroll:revenue:fees", role: "payroll", description: "Employer USD converted to USDC; payroll fees earned", match: /^payroll:(fx|revenue):/ },
  ];
  if (ns) list.push({ pattern: `${ns}:*`, role: "workflow", description: `Accounts created by the ${s.client.name} playbook (one namespace per business line)`, match: new RegExp(`^${ns}:`) });
  return list;
}

export function patternStats(l: LedgerState, pat: AccountPattern) {
  const accounts = Object.keys(l.balances).filter((a) => pat.match.test(a));
  const totals = new Map<string, number>();
  for (const a of accounts) for (const [asset, v] of Object.entries(l.balances[a])) totals.set(asset, (totals.get(asset) ?? 0) + v);
  return { count: accounts.length, totals: [...totals].filter(([, v]) => v !== 0) };
}

/* ---------------- transaction templates ---------------- */

export const TEMPLATES: Template[] = [
  {
    id: "deposit",
    name: "Deposit",
    event: "Funds arrive from a bank, PSP or chain",
    vars: [["customer", "account"], ["amount", "monetary"], ["provider_ref", "string"]],
    script: `vars {
  account $customer
  monetary $amount
  string $provider_ref
}

send $amount (
  source = @world
  destination = $customer
)

set_tx_meta("provider_ref", $provider_ref)`,
    bind: (t) => ({ customer: `@${p(t, 0).destination}`, amount: m(p(t, 0).asset, p(t, 0).amount), provider_ref: t.metadata.provider_ref ?? "" }),
  },
  {
    id: "p2p_transfer",
    name: "Transfer between customers",
    event: "Customer sends money to another customer",
    vars: [["sender", "account"], ["recipient", "account"], ["amount", "monetary"]],
    script: `vars {
  account $sender
  account $recipient
  monetary $amount
}

send $amount (
  source = $sender
  destination = $recipient
)`,
    bind: (t) => ({ sender: `@${p(t, 0).source}`, recipient: `@${p(t, 0).destination}`, amount: m(p(t, 0).asset, p(t, 0).amount) }),
  },
  {
    id: "fx_conversion",
    name: "Currency conversion",
    event: "Customer converts between assets at a quoted rate",
    vars: [["customer", "account"], ["sell", "monetary"], ["spread", "monetary"], ["buy", "monetary"]],
    script: `vars {
  account $customer
  monetary $sell
  monetary $spread
  monetary $buy
}

send $sell (
  source = $customer
  destination = @platform:fx:liquidity
)
send $spread (
  source = $customer
  destination = @platform:revenue:fx
)
send $buy (
  source = @platform:fx:liquidity
  destination = $customer
)`,
    bind: (t) => ({ customer: `@${p(t, 0).source}`, sell: m(p(t, 0).asset, p(t, 0).amount), spread: m(p(t, 1).asset, p(t, 1).amount), buy: m(p(t, 2).asset, p(t, 2).amount) }),
  },
  {
    id: "card_authorization",
    name: "Card authorization",
    event: "Card swipe reserves funds (available → pending)",
    vars: [["wallet", "account"], ["holds", "account"], ["amount", "monetary"], ["auth_id", "string"]],
    script: `vars {
  account $wallet
  account $holds
  monetary $amount
  string $auth_id
}

send $amount (
  source = $wallet
  destination = $holds
)

set_tx_meta("provider_ref", $auth_id)`,
    bind: (t) => ({ wallet: `@${p(t, 0).source}`, holds: `@${p(t, 0).destination}`, amount: m(p(t, 0).asset, p(t, 0).amount), auth_id: t.reference ?? "" }),
  },
  {
    id: "card_settlement",
    name: "Card settlement",
    event: "Network clears the authorization; interchange recognised",
    vars: [["holds", "account"], ["amount", "monetary"], ["interchange", "portion"]],
    script: `vars {
  account $holds
  monetary $amount
  portion $interchange
}

send $amount (
  source = $holds
  destination = {
    $interchange to @platform:revenue:interchange
    remaining to @networks:visa:payable
  }
)`,
    bind: (t) => ({ holds: `@${p(t, 0).source}`, amount: m(p(t, 0).asset, t.postings.reduce((a, x) => a + x.amount, 0)), interchange: `${Number(t.metadata.interchange_bps ?? 150) / 100}%` }),
  },
  {
    id: "card_void",
    name: "Card authorization void",
    event: "Authorization cancelled; hold released",
    unhappy: true,
    vars: [["holds", "account"], ["wallet", "account"], ["amount", "monetary"]],
    script: `vars {
  account $holds
  account $wallet
  monetary $amount
}

send $amount (
  source = $holds
  destination = $wallet
)`,
    bind: (t) => ({ holds: `@${p(t, 0).source}`, wallet: `@${p(t, 0).destination}`, amount: m(p(t, 0).asset, p(t, 0).amount) }),
  },
  {
    id: "card_refund",
    name: "Card refund",
    event: "Merchant refunds a settled purchase; interchange clawed back",
    unhappy: true,
    vars: [["wallet", "account"], ["net", "monetary"], ["interchange", "monetary"]],
    script: `vars {
  account $wallet
  monetary $net
  monetary $interchange
}

send $net (
  source = @networks:visa:payable
  destination = $wallet
)
send $interchange (
  source = @platform:revenue:interchange
  destination = $wallet
)`,
    bind: (t) => ({ wallet: `@${p(t, 0).destination}`, net: m(p(t, 0).asset, p(t, 0).amount), interchange: m(p(t, 1).asset, p(t, 1).amount) }),
  },
  {
    id: "payout",
    name: "Payout initiated",
    event: "Withdrawal debited and held in flight on the rail",
    vars: [["customer", "account"], ["in_flight", "account"], ["amount", "monetary"], ["destination", "string"]],
    script: `vars {
  account $customer
  account $in_flight
  monetary $amount
  string $destination
}

send $amount (
  source = $customer
  destination = $in_flight
)

set_tx_meta("destination", $destination)`,
    bind: (t) => ({ customer: `@${p(t, 0).source}`, in_flight: `@${p(t, 0).destination}`, amount: m(p(t, 0).asset, p(t, 0).amount), destination: t.metadata.destination ?? "" }),
  },
  {
    id: "payout_settled",
    name: "Payout settled",
    event: "Rail confirms; funds leave the platform",
    vars: [["in_flight", "account"], ["amount", "monetary"], ["tx_hash", "string"]],
    script: `vars {
  account $in_flight
  monetary $amount
  string $tx_hash
}

send $amount (
  source = $in_flight
  destination = @world
)

set_tx_meta("tx_hash", $tx_hash)`,
    bind: (t) => ({ in_flight: `@${p(t, 0).source}`, amount: m(p(t, 0).asset, p(t, 0).amount), tx_hash: t.metadata.tx_hash ?? "" }),
  },
  {
    id: "exchange_trade",
    name: "Exchange order (Kraken)",
    event: "Spot order: funding, market leg, fee, asset delivery",
    vars: [["customer", "account"], ["cost", "monetary"], ["fee", "monetary"], ["volume", "monetary"], ["order_id", "string"]],
    script: `vars {
  account $customer
  monetary $cost
  monetary $fee
  monetary $volume
  string $order_id
}

// buy side shown; sell mirrors the legs
send $cost + $fee (
  source = $customer
  destination = @exchanges:kraken:usd
)
send $cost (
  source = @exchanges:kraken:usd
  destination = @world
)
send $fee (
  source = @exchanges:kraken:usd
  destination = @exchanges:kraken:fees
)
send $volume (
  source = @world
  destination = @exchanges:kraken:btc
)
send $volume (
  source = @exchanges:kraken:btc
  destination = $customer
)

set_tx_meta("provider_ref", $order_id)`,
    bind: (t) => {
      const usd = t.postings.filter((x) => code(x.asset) === "USD");
      const crypto = t.postings.find((x) => code(x.asset) !== "USD");
      return {
        customer: `@${t.metadata.side === "sell" ? p(t, 0).source : p(t, 0).source}`,
        cost: m("USD/2", Number(t.metadata.external_amount ?? usd[1]?.amount ?? 0)),
        fee: m("USD/2", Number(t.metadata.fee ?? 0)),
        volume: crypto ? m(crypto.asset, crypto.amount) : "",
        order_id: t.reference ?? "",
      };
    },
  },
  {
    id: "fee",
    name: "Account fee",
    event: "Platform charges a customer fee",
    vars: [["customer", "account"], ["amount", "monetary"]],
    script: `vars {
  account $customer
  monetary $amount
}

send $amount (
  source = $customer
  destination = @platform:revenue:fees
)`,
    bind: (t) => ({ customer: `@${p(t, 0).source}`, amount: m(p(t, 0).asset, p(t, 0).amount) }),
  },
  {
    id: "payroll_funding",
    name: "Payroll funding",
    event: "Employer funds a payroll run",
    vars: [["employer", "account"], ["amount", "monetary"]],
    script: `vars {
  account $employer
  monetary $amount
}

send $amount (
  source = @world
  destination = $employer
)`,
    bind: (t) => ({ employer: `@${p(t, 0).destination}`, amount: m(p(t, 0).asset, p(t, 0).amount) }),
  },
  {
    id: "payroll_run",
    name: "Payroll run",
    event: "Fee, USD → USDC and every employee's net pay, atomically",
    vars: [["employer", "account"], ["fee", "monetary"], ["usdc_payroll", "monetary"]],
    script: `vars {
  account $employer
  monetary $fee
  monetary $usdc_payroll
}

send $fee (
  source = $employer
  destination = @payroll:revenue:fees
)
send $usdc_payroll (
  source = $employer
  destination = @payroll:fx:usd
)
// one send per employee, generated from the payroll file:
// send [USDC/6 <net>] ( source = @payroll:treasury:usdc
//                       destination = @payroll:employees:<employer>:<id>:usdc )`,
    bind: (t) => ({ employer: `@${p(t, 0).source}`, fee: m(p(t, 0).asset, p(t, 0).amount), usdc_payroll: p(t, 1) ? m(p(t, 1).asset, p(t, 1).amount) : "", employees: String(t.metadata.employees ?? "") }),
  },
  {
    id: "reconciliation_adjustment",
    name: "Reconciliation adjustment",
    event: "Break resolved with a correcting transaction",
    unhappy: true,
    vars: [["source", "account"], ["destination", "account"], ["difference", "monetary"], ["exception", "string"]],
    script: `vars {
  account $source
  account $destination
  monetary $difference
  string $exception
}

send $difference (
  source = $source
  destination = $destination
)

set_tx_meta("exception", $exception)`,
    bind: (t) => ({ source: `@${p(t, 0).source}`, destination: `@${p(t, 0).destination}`, difference: m(p(t, 0).asset, p(t, 0).amount), exception: t.metadata.exception ?? "" }),
  },
];

export function templateFor(tx: Tx): Template | undefined {
  if (tx.metadata["com.formance.spec/state/reverts"]) return undefined;
  return TEMPLATES.find((t) => t.id === tx.metadata.type);
}

/* ---------------- queries ---------------- */

const sumAccounts = (s: SimState, re: RegExp) => {
  const out = new Map<string, number>();
  for (const [a, b] of Object.entries(s.ledger.balances)) if (re.test(a)) for (const [asset, v] of Object.entries(b)) out.set(asset, (out.get(asset) ?? 0) + v);
  return out;
};

export const QUERIES: Query[] = [
  {
    id: "liabilities",
    name: "Customer liabilities",
    question: "What do we owe all customers right now, per asset?",
    audience: "Finance",
    run: (s) => {
      const avail = sumAccounts(s, /^users:[^:]+:wallet$/);
      const held = sumAccounts(s, /^users:[^:]+:card:holds$/);
      const assets = Array.from(new Set([...avail.keys(), ...held.keys()]));
      return { columns: ["Asset", "Available", "Pending holds", "Total owed"], rows: assets.map((a) => [code(a), formatAmount(avail.get(a) ?? 0, a), formatAmount(held.get(a) ?? 0, a), formatAmount((avail.get(a) ?? 0) + (held.get(a) ?? 0), a)]) };
    },
  },
  {
    id: "omnibus",
    name: "Omnibus / FBO check",
    question: "Do customer balances plus platform funds equal what came in from outside?",
    audience: "Treasury",
    run: (s) => {
      const world = s.ledger.balances.world ?? {};
      return {
        columns: ["Asset", "Held internally", "Net inflow from outside", "Difference"],
        rows: Object.keys(world).map((a) => {
          let internal = 0;
          for (const [acc, b] of Object.entries(s.ledger.balances)) if (acc !== "world") internal += b[a] ?? 0;
          const inflow = -(world[a] ?? 0);
          return [code(a), formatAmount(internal, a), formatAmount(inflow, a), formatAmount(internal - inflow, a)];
        }),
        note: "Difference is always zero in a double-entry ledger; compare 'Held internally' to the bank statement.",
      };
    },
  },
  {
    id: "stale_holds",
    name: "Card holds older than 2 days",
    question: "Which authorizations are still pending and need chasing?",
    audience: "Payments ops",
    run: (s) => {
      const now = Date.now();
      const rows = s.holds
        .filter((h) => h.status === "AUTHORIZED")
        .map((h) => {
          const tx = s.ledger.txs[h.txIds[0]];
          const age = tx ? (now - new Date(tx.timestamp).getTime()) / 3_600_000 : 0;
          return [h.id, s.users.find((u) => u.id === h.userId)?.name ?? h.userId, h.merchant, formatAmount(h.amount, "USD/2"), `${age.toFixed(1)} h`, age > 48 ? "stale" : "ok"];
        });
      return { columns: ["Authorization", "Customer", "Merchant", "Amount", "Age", "Status"], rows, note: rows.length ? undefined : "No open authorizations." };
    },
  },
  {
    id: "in_flight",
    name: "Payouts in flight",
    question: "How much has left customer balances but not yet settled on the rail?",
    audience: "Treasury",
    run: (s) => {
      const rows = Object.entries(s.ledger.balances)
        .filter(([a]) => a.includes(":in-flight"))
        .flatMap(([a, b]) => Object.entries(b).filter(([, v]) => v !== 0).map(([asset, v]) => [a.split(":")[2], code(asset), formatAmount(v, asset), String(s.records.filter((r) => r.status === "pending" && r.kind === "payout" && r.providerId === a.split(":")[2]).length)]));
      return { columns: ["Rail", "Asset", "In flight", "Pending transfers"], rows, note: rows.length ? undefined : "Nothing in flight." };
    },
  },
  {
    id: "breaks",
    name: "Open reconciliation breaks",
    question: "What doesn't match between the ledger and providers?",
    audience: "Payments ops",
    run: (s) => ({
      columns: ["Exception", "Type", "Provider", "Ledger", "Provider says", "Difference"],
      rows: s.exceptions.filter((e) => e.status === "OPEN").map((e) => [e.id, e.type.replaceAll("_", " ").toLowerCase(), e.providerName, formatAmount(e.expected, e.asset), formatAmount(e.observed, e.asset), formatAmount(Math.abs(e.expected - e.observed), e.asset)]),
      note: s.exceptions.some((e) => e.status === "OPEN") ? undefined : "No open breaks.",
    }),
  },
  {
    id: "revenue",
    name: "Revenue by stream",
    question: "What has the platform earned, and from where?",
    audience: "Finance",
    run: (s) => ({
      columns: ["Account", "Asset", "Earned"],
      rows: Object.entries(s.ledger.balances)
        .filter(([a]) => /:revenue(:|$)/.test(a))
        .flatMap(([a, b]) => Object.entries(b).filter(([, v]) => v !== 0).map(([asset, v]) => [`@${a}`, code(asset), formatAmount(v, asset)])),
    }),
  },
];

export const accountRole = (account: string, s: SimState): Role | undefined => chartOfAccounts(s).find((pat) => pat.match.test(account))?.role;
export { acct, balanceOf };
