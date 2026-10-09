"use client";

import { AlertTriangle, ArrowRight, CircleCheck, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import type { ClientSim } from "@/components/store";
import { code, formatAmount as fmt, type Tx } from "@/lib/ledger";
import { confirmations, USD, type Request } from "@/lib/sim";
import { INTEGRATIONS } from "@/lib/clients";
import { cn } from "@/lib/utils";

/* ---------- account labels: ledger addresses in business language ---------- */

export type Label = { title: string; sub: string; external?: boolean };

export function labelFor(sim: ClientSim, account: string, providerName?: string): Label {
  const s = sim.s;
  if (account === "world") return { title: providerName ?? "External", sub: "outside the platform", external: true };
  const seg = account.split(":");
  const user = s.users.find((u) => account.startsWith(`users:${u.id}:`));
  if (user) return { title: user.name, sub: account.endsWith(":card:holds") ? "card holds (pending)" : "customer wallet" };
  if (seg[0] === "payroll" && seg[1] === "employees") {
    const emp = s.employers.find((e) => e.id === seg[2]);
    const person = emp?.employees.find((x) => x.id.replace("_", "-") === seg[3]);
    return { title: person?.name ?? seg[3], sub: `${emp?.name ?? seg[2]} employee · ${seg[4]?.toUpperCase()}` };
  }
  if (seg[0] === "payroll" && seg[1] === "employers") return { title: s.employers.find((e) => e.id === seg[2])?.name ?? seg[2], sub: "employer payroll funds" };
  const known: Record<string, string> = {
    "platform:fx:liquidity": "FX liquidity pool",
    "platform:treasury:operating": "Operating treasury",
    "payroll:treasury:usdc": "USDC payroll treasury",
    "payroll:fx:usd": "Payroll FX (USD side)",
    "payroll:revenue:fees": "Payroll fee revenue",
    "networks:visa:payable": "Visa settlement payable",
    "exchanges:kraken:fees": "Kraken trading fees",
  };
  if (known[account]) return { title: known[account], sub: "platform" };
  if (seg[0] === "exchanges") return { title: `Kraken · ${seg[2]?.toUpperCase()} balance`, sub: "exchange account" };
  if (account.includes(":in-flight")) return { title: `In flight · ${s.providers.find((p) => p.id === seg[2])?.name ?? seg[2]}`, sub: "awaiting rail confirmation" };
  if (seg[1] === "revenue") return { title: `Revenue · ${seg.slice(2).join(" ")}`, sub: "platform income" };
  if (seg[1] === "suspense") return { title: "Suspense", sub: `receivable from ${seg[2]}` };
  if (seg[1] === "expenses") return { title: `Expense · ${seg.slice(2).join(" ")}`, sub: "platform cost" };
  return { title: seg.slice(-2).join(" · "), sub: seg[0] };
}

/** Accounts that represent platform income (fees, spread, interchange). */
export const isRevenue = (account: string) => /:revenue(:|$)/.test(account);

/* ---------- the story of one request ---------- */

type Tone = "good" | "warn" | "bad" | "pending";
type Value = { title: string; detail: string };
export type Story = { tone: Tone; headline: string; brief: string; steps: string[]; value: Value[] };

/** Everything the ledger and the rails know about a request: its transactions, provider record, settlement, breaks. */
export function contextFor(sim: ClientSim, r: Request) {
  const s = sim.s;
  const txs = r.txIds.map((id) => s.ledger.txs[id]).filter(Boolean) as Tx[];
  const main = txs[0];
  const ref = main?.metadata.provider_ref ?? main?.metadata.auth_ref ?? (main?.reference?.startsWith("auth_") ? main.reference : undefined);
  const rec = ref ? s.records.find((x) => x.ref === ref) : undefined;
  const settle = ref ? s.ledger.txs.find((t) => t.reference === `${ref}:settled`) : undefined;
  const exc = ref ? s.exceptions.find((e) => e.ref === ref) : undefined;
  const all = settle && !txs.includes(settle) ? [...txs, settle] : txs;
  const journal = s.journals.find((j) => all.some((t) => j.txIds.includes(t.id)));
  return { txs, all, main, ref, rec, settle, exc, journal };
}

const name = (sim: ClientSim, account: string) => labelFor(sim, account).title;
const provider = (sim: ClientSim, id?: string) => sim.s.providers.find((p) => p.id === id)?.name ?? id ?? "the rail";

const ATOMIC: Value = { title: "Atomic", detail: "All legs committed together in one transaction. There is no half-finished state to clean up." };
const AUDIT: Value = { title: "Audit trail", detail: "Immutable, hash-chained, and tagged with metadata. Any auditor can replay it." };

export function storyFor(sim: ClientSim, r: Request): Story {
  const amt = r.amount !== undefined && r.asset ? fmt(r.amount, r.asset) : "";
  if (r.status === "pending") {
    return { tone: "pending", headline: `Submitting ${r.op.toLowerCase()}…`, brief: "Validating balances and writing to the ledger", steps: ["The request is checked against live balances before anything is written."], value: [] };
  }
  if (r.status === "rejected") {
    const codeErr = r.error?.split(":")[0] ?? "Rejected";
    if (codeErr === "INSUFFICIENT_FUND")
      return {
        tone: "bad",
        headline: `Blocked: ${r.customer} can't cover ${amt}`,
        brief: "Overdraft stopped at write time · nothing to unwind",
        steps: [`${r.customer} asked to move ${amt}.`, "The ledger checked the balance at commit time and refused the transaction.", "Nothing was written: every balance is exactly what it was a moment ago."],
        value: [
          { title: "No negative balances", detail: "Overdrafts are blocked by the ledger itself, not by app code that might race or be bypassed." },
          { title: "Nothing to reverse", detail: "Rejected means no partial postings, no support ticket and no manual clean-up." },
        ],
      };
    return { tone: "bad", headline: `Rejected: ${codeErr.replaceAll("_", " ").toLowerCase()}`, brief: "Rejected before any money moved", steps: [r.error ?? "The ledger refused the request.", "No postings were written."], value: [{ title: "Fail closed", detail: "Invalid requests never reach balances." }] };
  }

  const { txs, main, rec, settle, exc, journal } = contextFor(sim, r);
  if (!main) return { tone: "good", headline: r.op, brief: "Completed", steps: [], value: [] };
  const m = main.metadata;
  const type = m.type ?? "transaction";
  const legs = txs.reduce((a, t) => a + t.postings.length, 0);
  const steps: string[] = [];
  const value: Value[] = [];
  let tone: Tone = "good";
  let headline = r.op;
  let brief = "";

  const books = journal?.status === "posted" ? `Posted to ${INTEGRATIONS.find((i) => i.id === journal.system)?.name ?? "the GL"} as journal ${journal.externalId ?? journal.id}.` : null;

  switch (type) {
    case "deposit":
    case "payroll_funding": {
      const p = main.postings[0];
      const via = provider(sim, m.provider);
      const who = name(sim, p.destination);
      headline = `${fmt(p.amount, p.asset)} arrived from ${via} into ${who}`;
      steps.push(`${via} reported an incoming ${fmt(p.amount, p.asset)} (ref ${m.provider_ref?.slice(0, 14)}…).`);
      steps.push(`The ledger moved it from @world (outside the platform) into ${who}'s ${type === "payroll_funding" ? "payroll funds" : "wallet"}, so everything that enters the platform is accounted for.`);
      brief = m.replayed ? "Missed webhook replayed safely" : "Credited instantly · matched to the rail";
      value.push({ title: "Available instantly", detail: `${who} can spend the funds as soon as they post, and the balance is backed one-for-one by the ${via} record.` });
      if (m.replayed) value.push({ title: "Safe replay", detail: "A missed webhook was replayed with the same idempotency key. Running it again would be rejected." });
      if (exc?.type === "DUPLICATE_PREVENTED") {
        tone = "warn";
        headline = `Duplicate webhook blocked: ${who} credited exactly once`;
        steps.push(`${via} sent the same event again. The ledger rejected the replay on its reference key.`);
        brief = `Double credit of ${fmt(p.amount, p.asset)} prevented`;
        value.unshift({ title: `${fmt(p.amount, p.asset)} loss avoided`, detail: "Retried webhooks are routine. Idempotent references mean they can never mint money twice." });
      } else if (exc?.type === "AMOUNT_MISMATCH") {
        const diff = exc.expected - exc.observed;
        tone = exc.status === "OPEN" ? "warn" : "good";
        headline = `${via} settled ${fmt(diff, exc.asset)} short, caught on arrival`;
        steps.push(`Reconciliation compared the ledger (${fmt(exc.expected, exc.asset)}) with what ${via} settled (${fmt(exc.observed, exc.asset)}) and flagged a ${fmt(diff, exc.asset)} break.`);
        if (exc.status === "RESOLVED") steps.push(`Resolved with a new transaction #${exc.resolutionTxId}: ${exc.resolution}`);
        brief = exc.status === "OPEN" ? `${fmt(diff, exc.asset)} break flagged · awaiting resolution` : `${fmt(diff, exc.asset)} break caught and resolved`;
        value.unshift({ title: "Leak caught in seconds", detail: `A hidden ${fmt(diff, exc.asset)} provider fee showed up right away instead of at month-end close.` });
      } else if (rec) {
        steps.push(`Reconciliation matched the ledger entry to the ${via} record by reference and amount.`);
        value.push({ title: "Auto-reconciled", detail: "Nobody has to tick off bank statements. The match is proven per transaction." });
      }
      break;
    }
    case "p2p_transfer": {
      const p = main.postings[0];
      headline = `${m.from} paid ${m.to} ${fmt(p.amount, p.asset)} instantly`;
      steps.push(`${fmt(p.amount, p.asset)} moved from ${name(sim, p.source)}'s wallet to ${name(sim, p.destination)}'s wallet.`);
      steps.push("No bank rail involved: settlement is final as soon as the ledger commits.");
      brief = "Instant internal settlement · zero rail cost";
      value.push({ title: "Zero rail cost", detail: "Internal transfers never touch ACH or card networks, so there are no fees and no settlement delay." });
      value.push({ title: "Real-time balances", detail: "Both customers see the new balance immediately." });
      break;
    }
    case "fx_conversion": {
      const [net, fee, out] = main.postings;
      headline = `Converted ${fmt(net.amount + fee.amount, net.asset)} → ${fmt(out.amount, out.asset)} (${m.pair})`;
      steps.push(`${fmt(net.amount, net.asset)} went from the customer into the FX liquidity pool.`);
      steps.push(`${fmt(fee.amount, fee.asset)} spread (${(Number(m.spread) * 100).toFixed(2)}%) went to FX revenue.`);
      steps.push(`The pool paid out ${fmt(out.amount, out.asset)} at ${m.rate} ${code(out.asset)} per ${code(net.asset)}.`);
      brief = `Spread revenue ${fmt(fee.amount, fee.asset)} captured · 2 assets, 1 commit`;
      value.push({ title: "Revenue booked at source", detail: `The ${fmt(fee.amount, fee.asset)} spread is recognised in the same transaction as the trade, so it can't be lost in a spreadsheet.` });
      value.push({ ...ATOMIC, detail: "Both currencies move together. The customer is never debited without being credited." });
      break;
    }
    case "card_authorization": {
      const p = main.postings[0];
      headline = `${fmt(p.amount, p.asset)} card hold at ${m.merchant}`;
      steps.push(`Visa asked to authorise ${fmt(p.amount, p.asset)} at ${m.merchant}.`);
      steps.push(`The funds moved from ${name(sim, p.source)}'s available balance into card holds. Nothing has left the platform yet.`);
      brief = "Funds reserved · can't be double-spent";
      value.push({ title: "No double-spend", detail: "Held funds are carved out of the available balance, so the customer can't spend them twice before the merchant settles." });
      break;
    }
    case "card_settlement": {
      const [payable, ic] = main.postings;
      headline = `${m.merchant} settled: ${fmt(payable.amount + ic.amount, payable.asset)}`;
      steps.push(`The hold was released: ${fmt(payable.amount, payable.asset)} went to the Visa settlement payable.`);
      steps.push(`${fmt(ic.amount, ic.asset)} interchange (${Number(m.interchange_bps) / 100}%) went to platform revenue.`);
      brief = `Interchange ${fmt(ic.amount, ic.asset)} earned · payable booked`;
      value.push({ title: "Interchange recognised", detail: `${fmt(ic.amount, ic.asset)} of card revenue was split out automatically in the same commit.` });
      value.push({ title: "Network liability tracked", detail: "What you owe Visa sits in its own account, ready for the daily settlement file." });
      break;
    }
    case "card_void":
    case "card_refund":
      headline = `${type === "card_void" ? "Authorization voided" : "Refund"} · ${m.merchant}`;
      steps.push(type === "card_void" ? "The pending hold went back to the available balance." : "The merchant amount and interchange were returned to the customer in one transaction.");
      brief = type === "card_void" ? "Hold released" : "Refunded with interchange clawed back";
      value.push(ATOMIC);
      break;
    case "exchange_trade": {
      const vol = Number(m.vol_exec);
      const asset = main.postings.find((p) => p.asset !== main.postings[0].asset && p.asset.includes("/"))?.asset ?? main.postings[3]?.asset;
      const cost = Number(m.external_amount);
      const fee = Number(m.fee);
      headline = `${m.side === "buy" ? "Bought" : "Sold"} ${fmt(vol, asset)} at $${Number(m.price).toLocaleString()} on Kraken`;
      steps.push(`${m.customer} funded the order: ${fmt(cost + fee, USD)} → Kraken USD balance.`);
      steps.push(`${fmt(cost, USD)} went to market and ${fmt(fee, USD)} to Kraken fees (${m.fee_bps} bps).`);
      steps.push(`${fmt(vol, asset)} came back from market through Kraken into ${m.customer}'s wallet.`);
      brief = `${main.postings.length}-leg order · keyed to Kraken ${m.provider_ref?.slice(0, 6)}…`;
      value.push({ ...ATOMIC, detail: `${main.postings.length} legs across 2 assets post together, or none post. The customer is never charged without receiving ${code(asset)}.` });
      value.push({ title: "Exchange-ready recon", detail: "Keyed by Kraken order ID with vol_exec, cost and fee: the same fields the connector syncs, so partial fills get caught." });
      if (exc?.type === "AMOUNT_MISMATCH") {
        tone = exc.status === "OPEN" ? "warn" : "good";
        steps.push(`Kraken reported a partial fill (${fmt(exc.observed, exc.asset)} vs ${fmt(exc.expected, exc.asset)}) and reconciliation flagged it.`);
      }
      break;
    }
    case "payout": {
      const p = main.postings[0];
      const via = provider(sim, m.provider);
      const conf = rec ? confirmations(rec, sim.s.block) : null;
      headline = `${fmt(p.amount, p.asset)} payout to ${m.employer ? r.customer : m.destination?.slice(0, 10) + "…"} via ${via}`;
      steps.push(`${fmt(p.amount, p.asset)} left ${name(sim, p.source)} and moved into in-flight, so it's reserved and can't be spent while the rail works.`);
      if (settle) {
        steps.push(`${via} confirmed${conf ? ` (${conf.n}/${conf.of} confirmations)` : ""}. In-flight → @world in transaction #${settle.id}. The money has left the platform.`);
        brief = "Two-phase payout · confirmed by the rail";
      } else if (rec?.status === "dropped") {
        tone = exc?.status === "RESOLVED" ? "good" : "bad";
        steps.push(`${via} dropped the transfer. Reconciliation flagged it and the in-flight funds are returned by reverting the transaction.`);
        brief = "Rail dropped · funds recoverable from in-flight";
      } else {
        tone = "pending";
        steps.push(`Waiting for ${via}${conf ? `: ${conf.n}/${conf.of} confirmations` : ""}. When it confirms, a second transaction completes the payout.`);
        brief = `In flight · ${conf ? `${conf.n}/${conf.of} confirmations` : "awaiting rail"}`;
      }
      value.push({ title: "Money never in limbo", detail: "In-flight funds are always visible. If the rail fails they go back to the sender, and nothing silently disappears." });
      if (rec?.chain) value.push({ title: "On-chain proof", detail: "The ledger entry carries the transaction hash, so ledger, chain and books tie out." });
      break;
    }
    case "payroll_run": {
      headline = `${m.employer} payroll: ${m.employees} employees paid in one commit`;
      const fee = main.postings.find((p) => isRevenue(p.destination));
      steps.push(`${m.employees} net pays were posted from ${m.employer}'s funded balance${main.postings.some((p) => p.asset.startsWith("USDC")) ? ", with USDC payouts drawn from the treasury" : ""}.`);
      if (fee) steps.push(`${fmt(fee.amount, fee.asset)} service fee went to payroll revenue.`);
      brief = `${legs} postings · every employee or none`;
      value.push({ ...ATOMIC, detail: `${legs} postings in one transaction: every employee is paid or nobody is. A run can't fail halfway.` });
      value.push({ title: "Mixed-currency payroll", detail: "USD and USDC employees are paid in the same run, each line traceable to its payout." });
      break;
    }
    case "reconciliation_adjustment": {
      const p = main.postings[0];
      const how: Record<string, string> = { absorb: "absorbed as a processing-fee expense", suspense: "parked in suspense as a receivable", clawback: "corrected on the customer balance" };
      headline = `Break fixed: ${fmt(p.amount, p.asset)} ${how[m.resolution] ?? "adjusted"}`;
      steps.push(`${fmt(p.amount, p.asset)} moved from ${name(sim, p.source)} to ${name(sim, p.destination)}.`);
      steps.push("The original deposit was not edited. The fix is a new transaction that points to the exception.");
      brief = "Fixed with a new entry, never an edit";
      value.push({ title: "Fix without rewriting history", detail: "Corrections are new transactions, so the audit trail shows the error, the fix and who made it." });
      if (m.resolution === "absorb") value.push({ title: "Customer unaffected", detail: "The platform takes the cost and the customer's balance stays whole." });
      break;
    }
    case "fee":
      headline = `${m.label}: ${amt}`;
      steps.push(`${amt} moved from the customer wallet to fee revenue.`);
      brief = "Revenue recognised on-ledger";
      value.push({ title: "Revenue at source", detail: "Fees are booked as they happen, so there's no separate billing reconciliation." });
      break;
    default:
      headline = r.op;
      steps.push(`${legs} posting${legs === 1 ? "" : "s"} written.`);
      brief = `${legs} posting${legs === 1 ? "" : "s"} · atomic`;
  }

  if (books) steps.push(books);
  if (!value.some((v) => v.title === ATOMIC.title) && legs > 1) value.push({ ...ATOMIC, detail: `${legs} postings committed as one unit.` });
  value.push({ ...AUDIT, detail: `${r.ms !== undefined ? `Written in ${r.ms} ms. ` : ""}${AUDIT.detail}` });
  return { tone, headline, brief, steps, value: value.slice(0, 3) };
}

/* ---------- rendering ---------- */

const TONE: Record<Tone, string> = {
  good: "bg-emerald-50 text-emerald-800 border-emerald-200",
  warn: "bg-amber-50 text-amber-800 border-amber-200",
  bad: "bg-red-50 text-red-800 border-red-200",
  pending: "bg-sky-50 text-sky-800 border-sky-200",
};
const ICON: Record<Tone, React.ReactNode> = {
  good: <CircleCheck className="size-4 shrink-0" />,
  warn: <AlertTriangle className="size-4 shrink-0" />,
  bad: <ShieldCheck className="size-4 shrink-0" />,
  pending: <Loader2 className="size-4 shrink-0 animate-spin" />,
};

/** Plain-English account of one request: what happened to the money, and why it mattered. */
export function WhatHappened({ sim, r }: { sim: ClientSim; r: Request }) {
  const st = storyFor(sim, r);
  return (
    <div className="border-t">
      <div className={cn("flex items-center gap-2 border-b px-4 py-2.5 text-sm font-medium", TONE[st.tone])}>
        {ICON[st.tone]}
        <span className="min-w-0 flex-1">{st.headline}</span>
      </div>
      <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:divide-x">
        <div className="px-4 py-3">
          <div className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">How the money moved</div>
          <ol className="grid gap-2 text-sm">
            {st.steps.map((s, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-[10px] text-muted-foreground">{i + 1}</span>
                <span className="leading-5">{s}</span>
              </li>
            ))}
          </ol>
        </div>
        {st.value.length > 0 && (
          <div className="border-t px-4 py-3 md:border-t-0">
            <div className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Why it matters</div>
            <ul className="grid gap-2.5 text-sm">
              {st.value.map((v) => (
                <li key={v.title} className="flex gap-2.5">
                  <Sparkles className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  <span className="leading-5"><span className="font-medium">{v.title}.</span> <span className="text-muted-foreground">{v.detail}</span></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** One-line outcome for a live feed row. */
export function Brief({ sim, r }: { sim: ClientSim; r: Request }) {
  const st = storyFor(sim, r);
  if (!st.brief) return null;
  return (
    <div className={cn("mt-0.5 flex items-center gap-1 text-xs", st.tone === "bad" ? "text-red-700" : st.tone === "warn" ? "text-amber-700" : st.tone === "pending" ? "text-muted-foreground" : "text-emerald-700")}>
      <ArrowRight className="size-3 shrink-0" />
      <span className="truncate">{st.brief}</span>
    </div>
  );
}
