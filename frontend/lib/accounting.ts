// Ledger → general-ledger bridge.
// The Formance ledger holds every fine-grained posting. Accounting systems want a summarized,
// balanced journal entry against a chart of accounts. This module maps ledger accounts to GL
// accounts and rolls a set of ledger transactions up into one balanced journal entry (in USD).

import { code, precision, type Tx } from "./ledger";

export type GLType = "Bank" | "Other Current Asset" | "Other Current Liability" | "Equity" | "Income" | "Expense";
export type GLAccount = { code: string; name: string; type: GLType };
export type JournalLine = GLAccount & { debit: number; credit: number }; // USD cents

export const USD_RATE: Record<string, number> = {
  USD: 1, USDC: 1, RLUSD: 1, PYUSDX: 1, AVIT: 1, EUR: 1.087, CHF: 1.13, MXN: 1 / 18.2, BTC: 65_540, ETH: 3_200,
};

const gl = (c: string, name: string, type: GLType): GLAccount => ({ code: c, name, type });

const FIAT_CASH: Record<string, GLAccount> = {
  USD: gl("1000", "Cash - Operating bank (USD)", "Bank"),
  EUR: gl("1010", "Cash - Operating bank (EUR)", "Bank"),
  MXN: gl("1020", "Cash - Local payout (MXN)", "Bank"),
  CHF: gl("1030", "Cash - Operating bank (CHF)", "Bank"),
};
const DIGITAL: Record<string, string> = { USDC: "1100", RLUSD: "1110", PYUSDX: "1120", AVIT: "1130", BTC: "1140", ETH: "1150" };

/** GL account representing money outside the ledger (@world) for a given asset. */
export function externalAccount(asset: string): GLAccount {
  const c = code(asset);
  return FIAT_CASH[c] ?? gl(DIGITAL[c] ?? "1190", `Digital assets - ${c} (custody wallet)`, "Other Current Asset");
}

type Rule = { test: (a: string) => boolean; account: GLAccount; expense?: boolean };

export const RULES: Rule[] = [
  { test: (a) => a.includes(":expenses:"), account: gl("6000", "Processing fees", "Expense"), expense: true },
  { test: (a) => a.endsWith(":revenue:interchange"), account: gl("4010", "Interchange revenue", "Income") },
  { test: (a) => a.endsWith(":revenue:fx"), account: gl("4020", "FX revenue", "Income") },
  { test: (a) => a.endsWith(":revenue:interest"), account: gl("4030", "Interest revenue", "Income") },
  { test: (a) => a.endsWith(":revenue:trading"), account: gl("4040", "Trading revenue", "Income") },
  { test: (a) => a.includes(":partners:") && a.endsWith(":revenue"), account: gl("2600", "Partner revenue share payable", "Other Current Liability") },
  { test: (a) => a.endsWith(":revenue") || a.includes(":revenue:"), account: gl("4000", "Fee revenue", "Income") },
  { test: (a) => a.includes(":card:holds") || a.endsWith(":holds"), account: gl("2010", "Card authorization holds", "Other Current Liability") },
  { test: (a) => a.includes(":employees:"), account: gl("2100", "Payroll payable - employees", "Other Current Liability") },
  { test: (a) => a.includes(":employers:"), account: gl("2020", "Employer payroll funds held", "Other Current Liability") },
  { test: (a) => a.includes(":omnibus"), account: gl("2030", "Unallocated receipts", "Other Current Liability") },
  { test: (a) => a.includes(":networks:"), account: gl("2200", "Card network payable", "Other Current Liability") },
  { test: (a) => a.includes(":in-flight"), account: gl("2300", "Payouts in transit", "Other Current Liability") },
  { test: (a) => a.includes(":suspense"), account: gl("2400", "Reconciliation suspense", "Other Current Liability") },
  { test: (a) => /:reserves?:/.test(a), account: gl("2500", "Token reserve obligations", "Other Current Liability") },
  { test: (a) => /^users:|:clients:|:holders:|:beneficiaries:|:programs:|:cardholders:|:users:|:custody:|:loans:/.test(a), account: gl("2000", "Customer funds held", "Other Current Liability") },
];
const TREASURY = gl("3000", "Treasury & liquidity", "Equity");
const ACCRUED = gl("2900", "Accrued expenses payable", "Other Current Liability");

export function classify(account: string): { account: GLAccount; expense: boolean } {
  const r = RULES.find((x) => x.test(account));
  return r ? { account: r.account, expense: Boolean(r.expense) } : { account: TREASURY, expense: false };
}

export function toUsdCents(minor: number, asset: string) {
  return Math.round((minor / 10 ** precision(asset)) * (USD_RATE[code(asset)] ?? 1) * 100);
}

/**
 * Roll ledger transactions into one balanced journal.
 * Every non-world ledger account is a credit-normal claim (customer liability, treasury, revenue);
 * @world is cash / custody in the asset's currency; money into an expense account is a debit to expense.
 */
export function buildJournal(txs: Tx[]): JournalLine[] {
  const net = new Map<string, { account: GLAccount; amt: number }>();
  const add = (a: GLAccount, debit: number) => {
    const k = a.code + a.name;
    const cur = net.get(k) ?? { account: a, amt: 0 };
    cur.amt += debit;
    net.set(k, cur);
  };
  for (const tx of txs) {
    for (const p of tx.postings) {
      const v = toUsdCents(p.amount, p.asset);
      if (!v) continue;
      if (p.source === "world") {
        add(externalAccount(p.asset), v);
        add(classify(p.destination).account, -v);
      } else if (p.destination === "world") {
        add(classify(p.source).account, v);
        add(externalAccount(p.asset), -v);
      } else if (classify(p.destination).expense) {
        add(classify(p.destination).account, v);
        add(ACCRUED, -v);
      } else {
        add(classify(p.source).account, v);
        add(classify(p.destination).account, -v);
      }
    }
  }
  return [...net.values()]
    .filter((x) => x.amt !== 0)
    .sort((a, b) => a.account.code.localeCompare(b.account.code))
    .map((x) => ({ ...x.account, debit: x.amt > 0 ? x.amt : 0, credit: x.amt < 0 ? -x.amt : 0 }));
}

export const usd = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

export type AccountingSystem = "quickbooks" | "xero" | "netsuite";

export type Journal = {
  id: string;
  at: string;
  source: string;
  txIds: number[];
  lines: JournalLine[];
  system?: AccountingSystem;
  mode?: "mock" | "live";
  status: "draft" | "pushing" | "posted" | "failed";
  externalId?: string;
  url?: string;
  error?: string;
};
