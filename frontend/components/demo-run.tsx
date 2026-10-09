"use client";

import { useEffect, useRef, useState } from "react";
import { Crosshair, Loader2, Maximize2, Play, RotateCcw, Sparkles, Square } from "lucide-react";
import { pinRequest } from "@/components/flow";
import { TxDetail } from "@/components/tx-detail";
import { Status } from "@/components/shared";
import type { ClientSim } from "@/components/store";
import { toMinor, trialBalance, verifyChain } from "@/lib/ledger";
import { call, USD, USDC, type Request } from "@/lib/sim";
import { toUsdCents, usd } from "@/lib/accounting";
import { INTEGRATIONS } from "@/lib/clients";
import { Brief, contextFor, isRevenue } from "@/components/narrative";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Step = { label: string; run: () => Promise<unknown> };

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One scripted end-to-end run that exercises every module, paced so it can be followed live. */
function script(sim: ClientSim): Step[] {
  const s = () => sim.s;
  const a = s().users[0];
  const b = s().users[1] ?? a;
  const emp = s().employers[0];
  const req = (label: string, customerId: string, amount: number, asset: string, rail: string, c: ReturnType<typeof call>): Step => ({
    label,
    run: () => sim.submit([{ customerId, op: label, amount: toMinor(amount, asset), asset, rail, call: c }]),
  });
  const steps: Step[] = [
    req(`${a.name} wires $25,000`, a.id, 25_000, USD, "Partner Bank · ACH", call("deposit", a.id, "ach", USD, 25_000)),
    req(`${b.name} deposits 10,000 USDC`, b.id, 10_000, USDC, "Base Sepolia", call("deposit", b.id, "base-sepolia", USDC, 10_000)),
    req(`Transfer $1,200 → ${b.name}`, a.id, 1_200, USD, "Ledger", call("send", a.id, b.id, USD, 1_200)),
    req("Convert $2,000 → USDC", a.id, 2_000, USD, "Ledger", call("convert", a.id, USD, USDC, 2_000)),
    req("Card authorization · AWS", a.id, 480, USD, "Visa", call("authorize", a.id, "AWS", 480)),
    {
      label: "Settle card · AWS",
      run: async () => {
        const h = s().holds.find((x) => x.userId === a.id && x.status === "AUTHORIZED");
        if (h) await sim.submit([{ customerId: a.id, op: "Settle · AWS", amount: h.amount, asset: USD, rail: "Visa", call: call("settle", h.id) }]);
      },
    },
    req("Buy BTC · Kraken", a.id, 3_000, USD, "Kraken Pro", call("trade", a.id, "BTC", "buy", 3_000)),
    req("USDC withdrawal on-chain", b.id, 2_500, USDC, "Base Sepolia", call("withdraw", b.id, "base-sepolia", USDC, 2_500, "0x8f2c41d5e9a0b3c7f6e1d24a9b8c0e3f5a7d2a91")),
    req("Fee larger than balance", b.id, 1_000_000, USD, "Ledger", call("chargeFee", b.id, 1_000_000, "Overdraft test")),
    req("Deposit (webhook retried)", a.id, 2_500, USD, "Stripe", call("deposit", a.id, "stripe", USD, 2_500, "dup")),
    req("Deposit (settled short)", a.id, 10_000, USD, "Stripe", call("deposit", a.id, "stripe", USD, 10_000, "skim")),
    {
      label: "Resolve break",
      run: async () => {
        const e = s().exceptions.find((x) => x.status === "OPEN" && x.type === "AMOUNT_MISMATCH");
        if (e) await sim.submit([{ customerId: a.id, op: `Resolve ${e.id} · processing fee`, amount: e.expected - e.observed, asset: e.asset, rail: e.providerName, call: call("resolve", e.id, "absorb") }]);
      },
    },
  ];
  if (emp) steps.push({ label: `Payroll run · ${emp.name}`, run: () => sim.runPayroll(emp.id, new Date().toISOString().slice(0, 7)) });
  steps.push({ label: "Post to books", run: async () => { await pause(6_000); await sim.journalCreate(true); } });
  return steps;
}

type RunStep = { label: string; ids: string[]; state: "queued" | "running" | "done" };
const key = (tenant: string) => `formance-lab:run:${tenant}`;

function loadRun(tenant: string): RunStep[] {
  try {
    return JSON.parse(localStorage.getItem(key(tenant)) ?? "[]");
  } catch {
    return [];
  }
}

export function DemoRun({ sim, onReset, go }: { sim: ClientSim; onReset: () => Promise<void>; go: (v: string, f?: string) => void }) {
  const [steps, setSteps] = useState<RunStep[]>([]);
  const [running, setRunning] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const stop = useRef(false);

  useEffect(() => setSteps(loadRun(sim.tenantId)), [sim.tenantId]);
  const save = (next: RunStep[]) => {
    setSteps(next);
    try {
      localStorage.setItem(key(sim.tenantId), JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  async function run() {
    stop.current = false;
    setRunning(true);
    pinRequest(null);
    const plan = script(sim);
    let state: RunStep[] = plan.map((p) => ({ label: p.label, ids: [], state: "queued" }));
    save(state);
    for (let i = 0; i < plan.length; i++) {
      if (stop.current) break;
      const before = new Set(sim.s.requests.map((r) => r.id));
      state = state.map((x, j) => (j === i ? { ...x, state: "running" } : x));
      save(state);
      await plan[i].run().catch(() => undefined);
      const ids = sim.s.requests.filter((r) => !before.has(r.id) && r.id.startsWith("req_")).map((r) => r.id).reverse();
      state = state.map((x, j) => (j === i ? { ...x, ids, state: "done" } : x));
      save(state);
      await pause(1_400);
    }
    setRunning(false);
  }

  async function reset() {
    stop.current = true;
    setResetting(true);
    pinRequest(null);
    save([]);
    await onReset();
    setResetting(false);
  }

  const reqs = new Map(sim.s.requests.map((r) => [r.id, r]));
  const statusOf = (st: RunStep) => {
    if (st.state !== "done") return st.state;
    const rs = st.ids.map((id) => reqs.get(id)).filter(Boolean);
    if (!rs.length) return "done";
    if (rs.some((r) => r!.status === "rejected")) return "rejected";
    return "posted";
  };
  const doneCount = steps.filter((x) => x.state === "done").length;

  return (
    <div className="overflow-hidden rounded-[8px] border bg-card">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <Button onClick={run} disabled={running || resetting || sim.s.users.length === 0}>
          {running ? <Loader2 className="animate-spin" /> : <Play />} Run end-to-end
        </Button>
        {running ? (
          <Button variant="ghost" onClick={() => (stop.current = true)}>
            <Square /> Stop
          </Button>
        ) : (
          <Button variant="outline" onClick={reset} disabled={resetting}>
            {resetting ? <Loader2 className="animate-spin" /> : <RotateCcw />} Reset
          </Button>
        )}
        <div className="ml-auto flex min-w-0 items-center gap-3 text-sm">
          {steps.length > 0 ? (
            <>
              <span className="font-mono text-xs text-muted-foreground">{doneCount}/{steps.length}</span>
              <div className="hidden h-1.5 w-40 overflow-hidden rounded-full bg-muted sm:block">
                <div className={cn("h-full rounded-full bg-primary transition-all")} style={{ width: `${(doneCount / steps.length) * 100}%` }} />
              </div>
            </>
          ) : (
            <span className="text-muted-foreground">{sim.s.requests.length === 0 ? "Clean workspace" : `${sim.s.requests.length} requests in this workspace`}</span>
          )}
        </div>
      </div>
      {steps.length > 0 && (
        <ol className="grid border-t sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((st, i) => {
            const status = statusOf(st);
            const first = st.ids[0];
            return (
              <li key={i} className={cn("flex items-center gap-2 border-b px-4 py-2 text-sm sm:border-r", st.state === "queued" && "opacity-45", st.state === "running" && "bg-amber-50/60")}>
                <span className="w-5 shrink-0 font-mono text-xs text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate" title={st.label}>{st.label}</div>
                  {st.state === "done" && first && reqs.get(first) && <Brief sim={sim} r={reqs.get(first)!} />}
                </div>
                {st.state === "running" ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-amber-600" />
                ) : st.state === "done" ? (
                  <>
                    <Status s={status} />
                    {first && (
                      <>
                        <button title="Show in flow" className="text-muted-foreground hover:text-foreground" onClick={() => pinRequest(first)}>
                          <Crosshair className="size-3.5" />
                        </button>
                        <button title="Full detail" className="text-muted-foreground hover:text-foreground" onClick={() => setDetail(first)}>
                          <Maximize2 className="size-3.5" />
                        </button>
                      </>
                    )}
                  </>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {!running && steps.length > 0 && doneCount === steps.length && <RunRecap sim={sim} steps={steps} />}
      <TxDetail sim={sim} requestId={detail} onClose={() => setDetail(null)} go={go} />
    </div>
  );
}

/* ---------- post-run recap: what the run delivered, in numbers and in business terms ---------- */

function RunRecap({ sim, steps }: { sim: ClientSim; steps: RunStep[] }) {
  const s = sim.s;
  const byId = new Map(s.requests.map((r) => [r.id, r]));
  const reqs = steps.flatMap((st) => st.ids.map((id) => byId.get(id))).filter(Boolean) as Request[];
  if (!reqs.length) return null;
  const posted = reqs.filter((r) => r.status === "posted");
  const blocked = reqs.filter((r) => r.status === "rejected");
  const ctx = posted.map((r) => contextFor(sim, r));
  const txs = Array.from(new Map(ctx.flatMap((c) => c.all).map((t) => [t.id, t])).values());
  const refs = new Set(ctx.map((c) => c.ref).filter(Boolean));
  const postings = txs.reduce((a, t) => a + t.postings.length, 0);
  const multi = txs.filter((t) => t.postings.length > 1);
  const maxLegs = Math.max(0, ...txs.map((t) => t.postings.length));
  const assets = new Set(txs.flatMap((t) => t.postings.map((p) => p.asset)));
  const moved = posted.reduce((a, r) => a + (r.amount && r.asset ? toUsdCents(r.amount, r.asset) : 0), 0);
  const revenue = txs.reduce((a, t) => a + t.postings.reduce((b, p) => b + (isRevenue(p.destination) ? toUsdCents(p.amount, p.asset) : 0) - (isRevenue(p.source) ? toUsdCents(p.amount, p.asset) : 0), 0), 0);
  const exc = s.exceptions.filter((e) => refs.has(e.ref));
  const dupes = exc.filter((e) => e.type === "DUPLICATE_PREVENTED");
  const breaks = exc.filter((e) => e.type !== "DUPLICATE_PREVENTED");
  const fixed = breaks.filter((e) => e.status === "RESOLVED");
  const saved = dupes.reduce((a, e) => a + toUsdCents(e.expected, e.asset), 0);
  const leak = breaks.reduce((a, e) => a + toUsdCents(Math.abs(e.expected - e.observed), e.asset), 0);
  const balanced = Object.values(trialBalance(s.ledger)).every((v) => v === 0);
  const intact = verifyChain(s.ledger);
  const journals = s.journals.filter((j) => j.status === "posted" && j.txIds.some((id) => txs.some((t) => t.id === id)));
  const gl = journals[0] ? INTEGRATIONS.find((i) => i.id === journals[0].system)?.name ?? "the GL" : null;
  const avg = posted.length ? Math.round(posted.reduce((a, r) => a + (r.ms ?? 0), 0) / posted.length) : 0;
  const recon = sim.reconStats();
  const inflight = ctx.filter((c) => c.main?.metadata.type === "payout" && !c.settle).length;

  const tiles: [string, string, string?][] = [
    ["Money moved", usd(moved), `${assets.size} assets`],
    ["Ledger transactions", String(txs.length), `${postings} postings`],
    ["Revenue captured", usd(revenue), "fees · spread · interchange"],
    ["Losses prevented", usd(saved + leak), `${dupes.length + breaks.length + blocked.length} incidents`],
    ["Avg write latency", `${avg} ms`, `${posted.length} requests`],
    ["Trial balance", balanced ? "Σ = 0" : "Unbalanced", intact ? "hash chain intact" : "chain broken"],
  ];
  const points = [
    `${posted.length} business events turned into ${txs.length} ledger transactions and ${postings} postings across ${assets.size} assets (${[...assets].map((a) => a.split("/")[0]).join(", ")}). Every one is traceable from request to rail to books.`,
    multi.length > 0 && `${multi.length} multi-leg transactions, up to ${maxLegs} legs each (FX, card settlement, Kraken order, payroll), committed atomically. Not one partial state was possible.`,
    revenue > 0 && `${usd(revenue)} of platform revenue was recognised at the moment each event happened. There's no month-end billing reconciliation.`,
    blocked.length > 0 && `${blocked.length} unsafe request${blocked.length > 1 ? "s were" : " was"} refused at write time (e.g. an overdraft). No negative balances and nothing to unwind.`,
    dupes.length > 0 && `${dupes.length} retried webhook${dupes.length > 1 ? "s" : ""} blocked by idempotency, avoiding ${usd(saved)} in double credits.`,
    breaks.length > 0 && `${breaks.length} provider break${breaks.length > 1 ? "s" : ""} (${usd(leak)}) caught the second ${breaks.length > 1 ? "they" : "it"} happened, ${fixed.length} resolved with new correcting transactions. History was never edited.`,
    `Reconciliation: ${recon.matched}/${recon.total} provider records matched automatically${inflight ? `, ${inflight} payout${inflight > 1 ? "s" : ""} still awaiting rail confirmation` : ""}.`,
    gl ? `${journals.length} journal${journals.length > 1 ? "s" : ""} posted to ${gl}. The books match the ledger without manual entry.` : "Connect an accounting system to push these as journals with no manual entry.",
    balanced && "The trial balance sums to zero for every asset: money was moved, never created or lost.",
  ].filter(Boolean) as string[];

  return (
    <div className="border-t bg-emerald-50/40">
      <div className="flex items-center gap-2 px-4 pt-3 text-sm font-semibold">
        <Sparkles className="size-4 text-emerald-600" /> What this run delivered
      </div>
      <div className="grid grid-cols-2 gap-px px-4 pt-3 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map(([k, v, sub]) => (
          <div key={k} className="rounded-[6px] border bg-card px-3 py-2">
            <div className="text-xs text-muted-foreground">{k}</div>
            <div className={cn("font-mono text-base font-semibold tabular-nums", k === "Trial balance" && (balanced ? "text-emerald-700" : "text-red-600"))}>{v}</div>
            {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
          </div>
        ))}
      </div>
      <ul className="grid gap-1.5 px-4 py-3 text-sm">
        {points.map((p, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-emerald-600" />
            <span className="leading-5">{p}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
