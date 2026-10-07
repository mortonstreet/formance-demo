"use client";

import { useEffect, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { toMinor } from "@/lib/ledger";
import { call, USD, USDC } from "@/lib/sim";
import { ArrowRight, ExternalLink } from "lucide-react";
import type { ClientSim } from "@/components/store";
import { trialBalance } from "@/lib/ledger";
import { tieOut } from "@/lib/tieout";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Section, Status } from "@/components/shared";
import { cn } from "@/lib/utils";

const DOCS = "https://docs.formance.com";

// Formance cookbook recipes that match each target account's business model.
export const RECIPES: Record<string, [string, string][]> = {
  toku: [["Stablecoin on-ramp & off-ramp", "/examples/advanced/stablecoin-operations"], ["Omnibus account management", "/examples/advanced/omnibus"]],
  custodia: [["Stablecoin issuer", "/examples/advanced/stablecoin-issuer"], ["Omnibus account management", "/examples/advanced/omnibus"]],
  moonpay: [["Stablecoin on-ramp & off-ramp", "/examples/advanced/stablecoin-operations"]],
  rail: [["Stablecoin on-ramp & off-ramp", "/examples/advanced/stablecoin-operations"], ["Omnibus account management", "/examples/advanced/omnibus"]],
  m0: [["Stablecoin issuer", "/examples/advanced/stablecoin-issuer"]],
  koho: [["Neobank (FBO)", "/examples/advanced/neobank-fbo"], ["Card issuing & financial host", "/examples/advanced/issuing-financial-host"]],
  reap: [["Card issuing & financial host", "/examples/advanced/issuing-financial-host"], ["Stablecoin on-ramp & off-ramp", "/examples/advanced/stablecoin-operations"]],
  "crypto-finance": [["Crypto custody", "/examples/advanced/crypto-custody"]],
};

type Row = { module: string; capability: string; question: string; evidence: string; proven: boolean; view: string; filter?: string; docs: string; prove?: () => Promise<unknown> };

export function Modules({ sim, go, readOnly }: { sim: ClientSim; go: (v: string, filter?: string) => void; readOnly: boolean }) {
  const [running, setRunning] = useState<string | null>(null);
  const s = sim.s;

  const txs = s.ledger.txs;
  const tb = trialBalance(s.ledger);
  const assets = Object.keys(tb);
  const balanced = Object.values(tb).every((v) => v === 0);
  const multi = txs.filter((t) => t.postings.length > 1);
  const maxLegs = Math.max(0, ...txs.map((t) => t.postings.length));
  const multiAsset = txs.filter((t) => new Set(t.postings.map((p) => p.asset)).size > 1).length;
  const overdrafts = s.requests.filter((r) => r.status === "rejected" && r.error?.startsWith("INSUFFICIENT_FUND")).length;
  const dupes = s.exceptions.filter((e) => e.type === "DUPLICATE_PREVENTED").length;
  const referenced = txs.filter((t) => t.reference).length;
  const reverted = txs.filter((t) => t.reverted).length;
  const hashed = txs.filter((t) => t.metadata.tx_hash || t.reference?.startsWith("0x")).length;
  const stats = sim.reconStats();
  const resolved = s.exceptions.filter((e) => e.status === "RESOLVED").length;
  const ties = tieOut(s).filter((r) => r.record.chain);
  const tied = ties.filter((r) => r.status === "matched").length;
  const posted = s.journals.filter((j) => j.status === "posted");
  const runs = s.payrollRuns.filter((r) => r.status === "completed").length;
  const accounts = Object.keys(s.ledger.balances).length;
  const orders = s.records.filter((r) => r.order).length;
  const partials = s.records.filter((r) => r.order && r.order.volumeExec !== r.order.volume).length;

  const u = s.users[0];
  const emp = s.employers[0];
  const P = {
    overdraft: () => sim.submit([{ customerId: u.id, op: "Fee larger than balance", amount: toMinor(10_000_000, USD), asset: USD, rail: "Ledger", call: call("chargeFee", u.id, 10_000_000, "Overdraft test") }]),
    dupe: () => sim.submit([{ customerId: u.id, op: "Deposit (webhook retried)", amount: toMinor(2_500, USD), asset: USD, rail: "Stripe", call: call("deposit", u.id, "stripe", USD, 2_500, "dup") }]),
    chain: () => sim.submit([{ customerId: u.id, op: "USDC deposit", amount: toMinor(1_250, USDC), asset: USDC, rail: "Base Sepolia", call: call("deposit", u.id, "base-sepolia", USDC, 1_250) }]),
    payroll: () => (emp ? sim.runPayroll(emp.id, new Date().toISOString().slice(0, 7)) : Promise.resolve()),
    journal: () => sim.journalCreate(true),
    trade: () => sim.submit([{ customerId: u.id, op: "Buy BTC · Kraken", amount: toMinor(2_500, USD), asset: USD, rail: "Kraken Pro", call: call("trade", u.id, "BTC", "buy", 2_500) }]),
    recon: async () => {
      await sim.submit([{ customerId: u.id, op: "Deposit (settled short)", amount: toMinor(10_000, USD), asset: USD, rail: "Stripe", call: call("deposit", u.id, "stripe", USD, 10_000, "skim") }]);
      const e = sim.s.exceptions.find((x) => x.status === "OPEN" && x.type === "AMOUNT_MISMATCH");
      if (e) await sim.submit([{ customerId: u.id, op: `Resolve ${e.id} · processing fee`, amount: e.expected - e.observed, asset: e.asset, rail: e.providerName, call: call("resolve", e.id, "absorb") }]);
    },
  };

  const rows: Row[] = [
    { module: "Ledger", capability: "Double-entry, multi-asset", question: "Can money appear or vanish?", evidence: `${txs.length} transactions across ${assets.length} assets, Σ ${balanced ? "= 0" : "≠ 0"}`, proven: balanced && txs.length > 0, view: "overview", docs: "/modules/ledger/core-concepts/double-entry" },
    { module: "Ledger", capability: "Chart of accounts on demand", question: "Do new products need schema migrations?", evidence: `${accounts} accounts, created on first posting, ${s.users.length} customers`, proven: accounts > 0, view: "ledger", docs: "/v3.2/modules/ledger/core-concepts/chart-of-accounts" },
    { module: "Ledger", capability: "Atomic multi-leg transactions", question: "Can a payroll run half-execute?", evidence: `${multi.length} multi-leg transactions, up to ${maxLegs} postings, ${multiAsset} cross-asset`, proven: multi.length > 0, view: "ledger", docs: "/v3.2/modules/ledger/core-concepts/transactions", prove: P.payroll },
    { module: "Ledger", capability: "Overdraft protection", question: "Can a customer spend money they don't have?", evidence: overdrafts ? `${overdrafts} request${overdrafts === 1 ? "" : "s"} rejected with INSUFFICIENT_FUND` : "No rejection yet. Try a fee larger than a balance", proven: overdrafts > 0, view: "customers", docs: "/modules/numscript/reference/overdraft", prove: P.overdraft },
    { module: "Ledger", capability: "Idempotency & references", question: "Does a retried webhook double-credit?", evidence: `${referenced} transactions keyed by reference, ${dupes} duplicate${dupes === 1 ? "" : "s"} blocked`, proven: dupes > 0, view: "reconciliation", docs: "/v3.2/modules/ledger/working-with/idempotency", prove: P.dupe },
    { module: "Ledger", capability: "Immutable history & reverts", question: "Can anyone quietly edit the books?", evidence: `${s.ledger.logs.length} hash-chained log entries, ${reverted} reverted by compensating transactions`, proven: s.ledger.logs.length > 0, view: "ledger", docs: "/v3.2/modules/ledger/working-with/reverting-transactions" },
    { module: "Ledger", capability: "Metadata", question: "Can every entry be traced to its source?", evidence: `${hashed} transactions carry a chain hash or on-chain reference`, proven: hashed > 0, view: "ledger", filter: "base-sepolia", docs: "/modules/numscript/reference/metadata", prove: P.chain },
    { module: "Payments", capability: "Connectors & exchanges", question: "What does adding a provider or exchange cost?", evidence: `${s.providers.filter((p) => p.enabled).length} rails active, ${s.records.length} provider records${orders ? `, ${orders} Kraken orders as atomic multi-leg transactions${partials ? ` (${partials} partial fill${partials === 1 ? "" : "s"} caught)` : ""}` : ""}`, proven: s.records.length > 0 && orders > 0, view: "orders", docs: "/modules/payments/connectors", prove: P.trade },
    { module: "Reconciliation", capability: "Ledger vs provider matching", question: "Who finds the $150 before finance does?", evidence: `${stats.matched}/${stats.total} matched, ${stats.open} open, ${resolved} resolved with new transactions`, proven: stats.total > 0, view: "reconciliation", docs: "/v3.2/modules/reconciliation", prove: P.recon },
    { module: "Reconciliation", capability: "Ledger ↔ chain ↔ GL tie-out", question: "Does on-chain match internal balances and the books?", evidence: `${tied}/${ties.length} on-chain movements tied out${ties.some((r) => r.record.chain?.live) ? " against Base Sepolia" : " (simulated chain)"}`, proven: tied > 0, view: "tieout", docs: "/examples/advanced/stablecoin-operations", prove: P.payroll },
    { module: "Flows", capability: "Multi-step orchestration", question: "Can a payroll run be retried safely end to end?", evidence: `${runs} payroll run${runs === 1 ? "" : "s"} completed (fund → atomic run → payouts → settle)`, proven: runs > 0, view: "payroll", docs: "/modules/flows", prove: P.payroll },
    { module: "Export", capability: "Journal entries to the GL", question: "How does this reach NetSuite or QuickBooks?", evidence: `${posted.length} balanced journal entr${posted.length === 1 ? "y" : "ies"} posted${sim.connected("accounting") ? ` to ${sim.connected("accounting")!.def.name}` : ""}`, proven: posted.length > 0, view: "accounting", docs: "/manage/events/streaming", prove: P.journal },
  ];

  async function proveAll() {
    const seen = new Set<unknown>();
    for (const r of rows) {
      if (r.proven || !r.prove || seen.has(r.prove)) continue;
      seen.add(r.prove);
      setRunning(r.capability);
      await r.prove().catch(() => undefined);
    }
    // post anything new (payroll settlements, fixes) so the tie-out closes in the books
    setRunning("Journal entries to the GL");
    await new Promise((res) => setTimeout(res, 9000));
    await P.journal().catch(() => undefined);
    setRunning(null);
  }

  const proven = rows.filter((r) => r.proven).length;

  return (
    <Section
      title="Formance modules"
      action={
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-muted-foreground">{proven}/{rows.length} shown live</span>
          {!readOnly && (
            <Button size="sm" onClick={proveAll} disabled={running !== null || !u}>
              {running ? <Loader2 className="animate-spin" /> : <Play />} {running ? "Running" : "Prove it live"}
            </Button>
          )}
        </div>
      }
    >
      <div className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-4">
        {rows.map((r) => (
          <div key={r.capability} className="flex flex-col gap-1.5 bg-card px-4 py-3">
            <div className="flex items-center gap-2">
              {running === r.capability ? <Loader2 className="size-3 shrink-0 animate-spin text-amber-600" /> : <span className={cn("size-2 shrink-0 rounded-full", r.proven ? "bg-emerald-500" : "bg-neutral-300")} />}
              <span className="truncate text-sm font-medium">{r.capability}</span>
            </div>
            <div className="line-clamp-2 min-h-8 font-mono text-[11px] leading-4 text-muted-foreground">{r.evidence}</div>
            <div className="flex items-center gap-3 text-xs">
              <button className="inline-flex items-center gap-1 hover:underline" onClick={() => go(r.view, r.filter)}>
                Open <ArrowRight className="size-3" />
              </button>
              <a href={DOCS + r.docs} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-muted-foreground hover:underline">
                Docs <ExternalLink className="size-3" />
              </a>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
