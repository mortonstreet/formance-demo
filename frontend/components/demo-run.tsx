"use client";

import { useEffect, useRef, useState } from "react";
import { Crosshair, Loader2, Maximize2, Play, RotateCcw, Square } from "lucide-react";
import { pinRequest } from "@/components/flow";
import { TxDetail } from "@/components/tx-detail";
import { Status } from "@/components/shared";
import type { ClientSim } from "@/components/store";
import { toMinor } from "@/lib/ledger";
import { call, USD, USDC } from "@/lib/sim";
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
                <span className="min-w-0 flex-1 truncate" title={st.label}>{st.label}</span>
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
      <TxDetail sim={sim} requestId={detail} onClose={() => setDetail(null)} go={go} />
    </div>
  );
}
