"use client";

import { useState } from "react";
import { PLAYBOOKS, type Invariant } from "@/lib/scenarios";
import { LedgerError, type Tx } from "@/lib/ledger";
import type { Sim, ScenarioStep } from "@/lib/sim";
import { PostingRow } from "./ui";

type StepState = { step: ScenarioStep; status: "pending" | "running" | "done" | "failed"; tx?: Tx; error?: string };

export function Scenarios({ sim, onOpenLedger }: { sim: Sim; onOpenLedger: (prefix: string) => void }) {
  const [id, setId] = useState(PLAYBOOKS[0].id);
  const pb = PLAYBOOKS.find((p) => p.id === id)!;
  const [amount, setAmount] = useState(String(pb.defaultAmount));
  const [mismatch, setMismatch] = useState(false);
  const [steps, setSteps] = useState<StepState[]>([]);
  const [invariants, setInvariants] = useState<Invariant[]>([]);
  const [running, setRunning] = useState(false);

  function pick(next: string) {
    const p = PLAYBOOKS.find((x) => x.id === next)!;
    setId(next);
    setAmount(String(p.defaultAmount));
    setSteps([]);
    setInvariants([]);
  }

  async function run() {
    const n = Number(amount);
    if (!(n > 0)) return;
    setRunning(true);
    setInvariants([]);
    const built = pb.steps(n, pb.id);
    const state: StepState[] = built.map((step) => ({ step, status: "pending" }));
    setSteps([...state]);
    const runId = Math.random().toString(36).slice(2, 8);
    const lastExternal = built.map((s, i) => (s.external ? i : -1)).filter((i) => i >= 0).pop();

    for (let i = 0; i < built.length; i++) {
      state[i].status = "running";
      setSteps([...state]);
      await new Promise((r) => setTimeout(r, 450));
      try {
        state[i].tx = await sim.runScenarioStep(built[i], { runId, index: i, accountId: pb.id, mismatch: mismatch && i === lastExternal });
        state[i].status = "done";
      } catch (e) {
        state[i].status = "failed";
        state[i].error = e instanceof LedgerError ? `${e.code}: ${e.message}` : String(e);
        setSteps([...state]);
        sim.log("error", `${pb.name} scenario halted at step ${i + 1}`, state[i].error);
        sim.emit();
        break;
      }
      setSteps([...state]);
    }
    if (state.every((s) => s.status === "done")) {
      sim.log("ok", `${pb.name} playbook executed`, `${built.length} ledger transactions committed under @${pb.id}:`);
      setInvariants(pb.invariants?.(sim.s.ledger, pb.id) ?? []);
    }
    sim.emit();
    setRunning(false);
  }

  return (
    <div className="scenarios">
      <aside className="panel accounts">
        <div className="panel-head"><span>P1 accounts</span><span className="muted">{PLAYBOOKS.length}</span></div>
        {PLAYBOOKS.map((a) => (
          <button key={a.id} className={`account ${a.id === id ? "selected" : ""}`} onClick={() => pick(a.id)} disabled={running}>
            <div className="account-title"><strong>{a.name}</strong><span>T{a.tier}</span></div>
            <div className="account-meta">{a.category}</div>
            <div className="account-trigger">{a.trigger}</div>
          </button>
        ))}
      </aside>

      <section className="panel scenario-main">
        <div className="main-head">
          <div>
            <div className="eyebrow">Playbook · {pb.category}</div>
            <h2>{pb.name}</h2>
            <p>{pb.problem}</p>
            <p className="pain">{pb.pain}</p>
          </div>
          <div className="acv">{pb.acv}<small>est. ACV (brief)</small></div>
        </div>

        <div className="flow">
          {pb.flow.map((node, i) => (
            <div className="flow-node-wrap" key={node}>
              <div className={`flow-node ${node === "Ledger" ? "ledger" : ""}`}>
                <span>{node === "Ledger" ? "FORMANCE" : i === 0 ? "SOURCE" : "RAIL"}</span>
                <strong>{node}</strong>
              </div>
              {i < pb.flow.length - 1 && <div className="flow-arrow">→</div>}
            </div>
          ))}
        </div>

        <div className="controls">
          <label className="amount-input">
            {pb.amountLabel}
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" disabled={running} />
          </label>
          <label className="toggle">
            <input type="checkbox" checked={mismatch} onChange={(e) => setMismatch(e.target.checked)} disabled={running} />
            <span>Inject provider mismatch on the final external leg</span>
          </label>
          <span className="spacer" />
          {steps.length > 0 && !running && <button className="btn ghost" onClick={() => onOpenLedger(pb.id)}>View @{pb.id}: in ledger</button>}
          <button className="btn primary" onClick={run} disabled={running}>{running ? "Executing…" : "Run money flow →"}</button>
        </div>

        {steps.length === 0 && (
          <div className="empty">
            <div className="empty-icon">◎</div>
            <h3>Ready to execute</h3>
            <p>Each step is a real ledger transaction subject to the same balance checks and atomicity as Formance. External legs also emit provider records into reconciliation.</p>
          </div>
        )}

        <ol className="steps">
          {steps.map((s, i) => (
            <li key={i} className={`step ${s.status}`}>
              <div className="step-head">
                <span className="step-n">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <strong>{s.step.title}</strong>
                  <small>{s.step.detail}</small>
                </div>
                {s.step.external && <span className="tag">{s.step.external.provider}</span>}
                {s.tx && <span className="tag green">tx #{s.tx.id}</span>}
              </div>
              {s.status !== "pending" && s.step.postings.map((p, j) => <PostingRow key={j} p={p} />)}
              {s.error && <div className="step-error">{s.error}</div>}
            </li>
          ))}
        </ol>

        {invariants.length > 0 && (
          <div className="invariants">
            {invariants.map((inv) => (
              <div key={inv.label} className={inv.ok ? "ok" : "bad"}>
                <strong>{inv.ok ? "✓" : "✗"} {inv.label}</strong>
                <small>{inv.detail}</small>
              </div>
            ))}
          </div>
        )}
        {mismatch && steps.length > 0 && !running && (
          <p className="form-note">A provider mismatch was injected. Open the Reconciliation tab to investigate it.</p>
        )}
        <p className="disclaimer">Flows, volumes and ACVs are simulation hypotheses from the P1 account brief, not claims about these companies’ internal systems.</p>
      </section>
    </div>
  );
}
