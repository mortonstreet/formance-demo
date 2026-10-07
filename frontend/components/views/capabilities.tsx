"use client";

import { useEffect, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { toMinor } from "@/lib/ledger";
import { call, USD, USDC } from "@/lib/sim";
import { ArrowRight, ExternalLink } from "lucide-react";
import type { ClientSim } from "@/components/store";
import type { View } from "@/components/app-shell";
import { trialBalance } from "@/lib/ledger";
import { tieOut } from "@/lib/tieout";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Section, Status } from "@/components/shared";
import { cn } from "@/lib/utils";

const DOCS = "https://docs.formance.com";

// Formance cookbook recipes that match each target account's business model.
const RECIPES: Record<string, [string, string][]> = {
  toku: [["Stablecoin on-ramp & off-ramp", "/examples/advanced/stablecoin-operations"], ["Omnibus account management", "/examples/advanced/omnibus"]],
  custodia: [["Stablecoin issuer", "/examples/advanced/stablecoin-issuer"], ["Omnibus account management", "/examples/advanced/omnibus"]],
  moonpay: [["Stablecoin on-ramp & off-ramp", "/examples/advanced/stablecoin-operations"]],
  rail: [["Stablecoin on-ramp & off-ramp", "/examples/advanced/stablecoin-operations"], ["Omnibus account management", "/examples/advanced/omnibus"]],
  m0: [["Stablecoin issuer", "/examples/advanced/stablecoin-issuer"]],
  koho: [["Neobank (FBO)", "/examples/advanced/neobank-fbo"], ["Card issuing & financial host", "/examples/advanced/issuing-financial-host"]],
  reap: [["Card issuing & financial host", "/examples/advanced/issuing-financial-host"], ["Stablecoin on-ramp & off-ramp", "/examples/advanced/stablecoin-operations"]],
  "crypto-finance": [["Crypto custody", "/examples/advanced/crypto-custody"]],
};

type Row = { module: string; capability: string; question: string; evidence: string; proven: boolean; view: View; filter?: string; docs: string; prove?: () => Promise<unknown> };

export function Capabilities({ sim, go, storeKind, readOnly }: { sim: ClientSim; go: (v: View, filter?: string) => void; storeKind: "supabase" | "memory"; readOnly: boolean }) {
  const [running, setRunning] = useState<string | null>(null);
  const s = sim.s;
  const [chain, setChain] = useState<{ token?: string | null; funded?: boolean; address?: string; explorer?: { address: string } } | null>(null);
  const [formance, setFormance] = useState<{ configured: boolean; connector: boolean } | null>(null);
  useEffect(() => {
    fetch("/api/chain").then((r) => r.json()).then(setChain).catch(() => undefined);
    fetch("/api/formance").then((r) => r.json()).then(setFormance).catch(() => undefined);
  }, []);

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
  const live = Boolean(chain?.token);

  const u = s.users[0];
  const emp = s.employers[0];
  const P = {
    overdraft: () => sim.submit([{ customerId: u.id, op: "Fee larger than balance", amount: toMinor(10_000_000, USD), asset: USD, rail: "Ledger", call: call("chargeFee", u.id, 10_000_000, "Overdraft test") }]),
    dupe: () => sim.submit([{ customerId: u.id, op: "Deposit (webhook retried)", amount: toMinor(2_500, USD), asset: USD, rail: "Stripe", call: call("deposit", u.id, "stripe", USD, 2_500, "dup") }]),
    chain: () => sim.submit([{ customerId: u.id, op: "USDC deposit", amount: toMinor(1_250, USDC), asset: USDC, rail: "Base Sepolia", call: call("deposit", u.id, "base-sepolia", USDC, 1_250) }]),
    payroll: () => (emp ? sim.runPayroll(emp.id, new Date().toISOString().slice(0, 7)) : Promise.resolve()),
    journal: () => sim.journalCreate(true),
    recon: async () => {
      await sim.submit([{ customerId: u.id, op: "Deposit (settled short)", amount: toMinor(10_000, USD), asset: USD, rail: "Stripe", call: call("deposit", u.id, "stripe", USD, 10_000, "skim") }]);
      const e = sim.s.exceptions.find((x) => x.status === "OPEN" && x.type === "AMOUNT_MISMATCH");
      if (e) await sim.submit([{ customerId: u.id, op: `Resolve ${e.id} · processing fee`, amount: e.expected - e.observed, asset: e.asset, rail: e.providerName, call: call("resolve", e.id, "absorb") }]);
    },
  };

  const rows: Row[] = [
    { module: "Ledger", capability: "Double-entry, multi-asset", question: "Can money appear or vanish?", evidence: `${txs.length} transactions across ${assets.length} assets, Σ ${balanced ? "= 0" : "≠ 0"}`, proven: balanced && txs.length > 0, view: "overview", docs: "/modules/ledger/core-concepts/double-entry" },
    { module: "Ledger", capability: "Chart of accounts on demand", question: "Do new products need schema migrations?", evidence: `${accounts} accounts, created on first posting, ${s.users.length} customers`, proven: accounts > 0, view: "ledger", docs: "/modules/ledger/modeling/chart-of-accounts" },
    { module: "Ledger", capability: "Atomic multi-leg transactions", question: "Can a payroll run half-execute?", evidence: `${multi.length} multi-leg transactions, up to ${maxLegs} postings, ${multiAsset} cross-asset`, proven: multi.length > 0, view: "ledger", docs: "/modules/ledger/transactions/numscript", prove: P.payroll },
    { module: "Ledger", capability: "Overdraft protection", question: "Can a customer spend money they don't have?", evidence: overdrafts ? `${overdrafts} request${overdrafts === 1 ? "" : "s"} rejected with INSUFFICIENT_FUND` : "No rejection yet. Try a fee larger than a balance", proven: overdrafts > 0, view: "customers", docs: "/modules/ledger/transactions/numscript", prove: P.overdraft },
    { module: "Ledger", capability: "Idempotency & references", question: "Does a retried webhook double-credit?", evidence: `${referenced} transactions keyed by reference, ${dupes} duplicate${dupes === 1 ? "" : "s"} blocked`, proven: dupes > 0, view: "reconciliation", docs: "/modules/ledger/transactions/idempotency-and-references", prove: P.dupe },
    { module: "Ledger", capability: "Immutable history & reverts", question: "Can anyone quietly edit the books?", evidence: `${s.ledger.logs.length} hash-chained log entries, ${reverted} reverted by compensating transactions`, proven: s.ledger.logs.length > 0, view: "ledger", docs: "/modules/ledger/transactions/revert" },
    { module: "Ledger", capability: "Metadata", question: "Can every entry be traced to its source?", evidence: `${hashed} transactions carry a chain hash or on-chain reference`, proven: hashed > 0, view: "ledger", filter: "base-sepolia", docs: "/modules/ledger/modeling/metadata", prove: P.chain },
    { module: "Payments", capability: "Connectors, one payments model", question: "What does adding a provider cost?", evidence: `${s.providers.filter((p) => p.enabled).length} rails active, ${s.records.length} provider records${formance?.connector ? ", Generic connector endpoint live" : ""}`, proven: s.records.length > 0, view: "integrations", docs: "/modules/payments/connectors/generic/getting-started" },
    { module: "Reconciliation", capability: "Ledger vs provider matching", question: "Who finds the $150 before finance does?", evidence: `${stats.matched}/${stats.total} matched, ${stats.open} open, ${resolved} resolved with new transactions`, proven: stats.total > 0, view: "reconciliation", docs: "/getting-started/modules-fit-together", prove: P.recon },
    { module: "Reconciliation", capability: "Ledger ↔ chain ↔ GL tie-out", question: "Does on-chain match internal balances and the books?", evidence: `${tied}/${ties.length} on-chain movements tied out${live ? " against Base Sepolia" : " (simulated chain)"}`, proven: tied > 0, view: "tieout", docs: "/examples/advanced/stablecoin-operations", prove: P.payroll },
    { module: "Flows", capability: "Multi-step orchestration", question: "Can a payroll run be retried safely end to end?", evidence: `${runs} payroll run${runs === 1 ? "" : "s"} completed (fund → atomic run → payouts → settle)`, proven: runs > 0, view: "payroll", docs: "/getting-started/modules-fit-together", prove: P.payroll },
    { module: "Export", capability: "Journal entries to the GL", question: "How does this reach NetSuite or QuickBooks?", evidence: `${posted.length} balanced journal entr${posted.length === 1 ? "y" : "ies"} posted${sim.connected("accounting") ? ` to ${sim.connected("accounting")!.def.name}` : ""}`, proven: posted.length > 0, view: "accounting", docs: "/modules/ledger/querying/read-ledger-data", prove: P.journal },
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

  const recipes = RECIPES[s.client.playbookId ?? ""] ?? [];
  const proven = rows.filter((r) => r.proven).length;

  const runtime: [string, string, string, string][] = [
    ["App", "Hosted", "Vercel · formance-demo.vercel.app", "live"],
    ["State", storeKind === "supabase" ? "Persisted" : "In memory", storeKind === "supabase" ? "Supabase Postgres · per-workspace" : "Server memory", storeKind === "supabase" ? "live" : "pending"],
    ["Ledger", s.remote.enabled ? "Formance stack" : "Built-in engine", s.remote.enabled ? `ledger ${s.remote.ledger}` : formance?.configured ? "Formance stack available in engine menu" : "Formance Ledger v2 semantics · connect a stack for real Formance IDs", s.remote.enabled ? "live" : "sandbox"],
    ["Chain", live ? "Base Sepolia" : "Simulated", live ? `token ${chain?.token?.slice(0, 10)}…` : chain?.funded ? "Wallet funded, deploy token in Integrations" : `Fund ${chain?.address?.slice(0, 10) ?? "wallet"}… with Base Sepolia ETH`, live ? "live" : "pending"],
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Section title={`What ${s.client.name} would get from Formance`} action={<span className="font-mono text-xs text-muted-foreground">{proven}/{rows.length} shown live</span>}>
          <div className="grid gap-3 px-4 py-4 sm:grid-cols-3">
            {[
              ["One source of truth", `Every balance for ${s.users.length} customers and ${assets.length} assets in one double-entry ledger.`],
              ["Breaks caught, not discovered", `${stats.matched} of ${stats.total} external movements matched automatically, with exceptions resolved by auditable transactions.`],
              ["Chain to books", `On-chain transfers tie to ledger entries and land in the GL as balanced journals with the hash attached.`],
            ].map(([t, d]) => (
              <div key={t} className="rounded-[8px] border p-3">
                <div className="text-sm font-semibold">{t}</div>
                <div className="mt-1 text-xs leading-4 text-muted-foreground">{d}</div>
              </div>
            ))}
          </div>
          {recipes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 text-xs">
              <span className="text-muted-foreground">Formance recipe for {s.client.segment.toLowerCase()}:</span>
              {recipes.map(([name, path]) => (
                <a key={path} href={DOCS + path} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 hover:bg-muted">
                  {name} <ExternalLink className="size-3" />
                </a>
              ))}
            </div>
          )}
        </Section>
        <Section title="Running on">
          <Table>
            <TableBody>
              {runtime.map(([k, mode, detail, st]) => (
                <TableRow key={k}>
                  <TableCell className="pl-4 text-muted-foreground">{k}</TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="text-sm">{mode}</div>
                    <div className="text-xs text-muted-foreground">{detail}</div>
                  </TableCell>
                  <TableCell className="pr-4 text-right"><Status s={st} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      </div>

      <Section
        title="Capabilities, proven in this workspace"
        action={
          !readOnly && (
            <Button size="sm" onClick={proveAll} disabled={running !== null || !u}>
              {running ? <Loader2 className="animate-spin" /> : <Play />} {running ? "Running" : "Prove it live"}
            </Button>
          )
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Module</TableHead>
              <TableHead>Capability</TableHead>
              <TableHead>Buyer question</TableHead>
              <TableHead>Live evidence</TableHead>
              <TableHead className="pr-4 text-right">Show</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.capability}>
                <TableCell className="pl-4 text-muted-foreground">{r.module}</TableCell>
                <TableCell>
                  <a href={DOCS + r.docs} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium hover:underline">
                    {r.capability} <ExternalLink className="size-3 text-muted-foreground" />
                  </a>
                </TableCell>
                <TableCell className="whitespace-normal text-muted-foreground">{r.question}</TableCell>
                <TableCell className="whitespace-normal">
                  <span className="inline-flex items-center gap-2">
                    {running === r.capability ? <Loader2 className="size-3 shrink-0 animate-spin text-amber-600" /> : <span className={cn("size-2 shrink-0 rounded-full", r.proven ? "bg-emerald-500" : "bg-neutral-300")} />}
                    <span className="font-mono text-xs">{r.evidence}</span>
                  </span>
                </TableCell>
                <TableCell className="pr-4 text-right">
                  <Button size="xs" variant="ghost" onClick={() => go(r.view, r.filter)}>
                    Open <ArrowRight />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}
