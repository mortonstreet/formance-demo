"use client";

import { useState } from "react";

const ROLES = [
  { role: "Ledger / double-entry engineers", builds: "accounts model, postings, balances, idempotency", n: 2, cost: 230 },
  { role: "Payments integration engineers", builds: "provider adapters, webhooks, retries", n: 2, cost: 210 },
  { role: "Reconciliation & finance systems", builds: "matching, exceptions, GL export", n: 1, cost: 200 },
  { role: "SRE / infrastructure", builds: "Postgres at scale, HA, backups, audit logs", n: 1, cost: 220 },
  { role: "Payments operations analysts", builds: "manual breaks, spreadsheets, suspense", n: 2, cost: 110 },
];

export function BuildVsBuy() {
  const [rows, setRows] = useState(ROLES);
  const [platform, setPlatform] = useState(100);
  const [months, setMonths] = useState(12);
  const build = rows.reduce((s, r) => s + r.n * r.cost, 0);
  const engineers = rows.filter((r) => !r.role.includes("analyst")).reduce((s, r) => s + r.n, 0);
  const max = Math.max(build, platform);

  return (
    <div className="bvb">
      <div className="panel">
        <div className="panel-head"><span>Build it yourself · annual team cost</span><span className="muted">illustrative, editable</span></div>
        <div className="role-table">
          {rows.map((r, i) => (
            <div className="role" key={r.role}>
              <div>
                <strong>{r.role}</strong>
                <small>{r.builds}</small>
              </div>
              <label>
                <input type="range" min={0} max={6} value={r.n} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, n: Number(e.target.value) } : x)))} />
                <span>{r.n} FTE</span>
              </label>
              <label>
                <input type="number" value={r.cost} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, cost: Number(e.target.value) || 0 } : x)))} />
                <span>$K loaded</span>
              </label>
              <b>${(r.n * r.cost).toLocaleString()}K</b>
            </div>
          ))}
        </div>
        <div className="bvb-inputs">
          <label>Time to first production ledger<input type="range" min={3} max={24} value={months} onChange={(e) => setMonths(Number(e.target.value))} /><span>{months} months</span></label>
          <label>Platform budget (illustrative)<input type="number" value={platform} onChange={(e) => setPlatform(Number(e.target.value) || 0)} /><span>$K / yr</span></label>
        </div>
      </div>

      <div className="panel bvb-result">
        <div className="bars">
          <div className="bar-row">
            <span>Internal build</span>
            <div className="bar"><i style={{ width: `${(build / max) * 100}%` }} /></div>
            <strong>${(build / 1000).toFixed(2)}M</strong>
          </div>
          <div className="bar-row formance">
            <span>Formance</span>
            <div className="bar"><i style={{ width: `${(platform / max) * 100}%` }} /></div>
            <strong>${platform}K</strong>
          </div>
        </div>
        <div className="bvb-kpis">
          <div><span>Engineers redeployed to product</span><strong>{engineers}</strong></div>
          <div><span>Build cost before first transaction</span><strong>${((build * months) / 12 / 1000).toFixed(2)}M</strong></div>
          <div><span>Time to first ledger write</span><strong>days, not {months} months</strong></div>
        </div>
        <p className="disclaimer">
          Internal build figures are an illustrative model you can edit live with a prospect. The platform figure is a placeholder budget, not Formance list pricing.
        </p>
      </div>
    </div>
  );
}

export function Architecture() {
  return (
    <div className="arch">
      <div className="arch-compare">
        <div className="panel">
          <div className="panel-head"><span>Without Formance</span><span className="muted">what fintechs end up building</span></div>
          <div className="diagram">
            <div className="node app">Your product</div>
            <div className="fan">
              {["Ledger DB", "Payment adapters", "Wallet logic", "Recon scripts"].map((x) => <div key={x} className="node diy">{x}</div>)}
            </div>
            <div className="tangle">
              {["Stripe", "Bank", "Wise", "Chain"].map((x) => <div key={x} className="node ext">{x}</div>)}
            </div>
            <div className="node diy">Ops team + spreadsheets</div>
            <div className="node diy">Finance / GL</div>
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><span>With Formance</span><span className="muted">one financial layer</span></div>
          <div className="diagram">
            <div className="node app">Your product</div>
            <div className="node formance">
              <strong>Formance</strong>
              <div className="modules">
                {["Ledger", "Payments", "Reconciliation", "Flows", "Wallets"].map((m) => <span key={m}>{m}</span>)}
              </div>
            </div>
            <div className="tangle">
              {["Stripe", "Bank", "Wise", "Chain"].map((x) => <div key={x} className="node ext">{x}</div>)}
            </div>
            <div className="node good">Engineers build the actual product</div>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><span>What is real in this demo</span></div>
        <table className="truth">
          <thead><tr><th>Layer</th><th>Formance module</th><th>In this demo</th></tr></thead>
          <tbody>
            <tr><td>Financial state</td><td>Ledger</td><td><b className="real">Real ledger semantics.</b> Double-entry, overdraft checks, atomic multi-posting, idempotent references, reverts, hash-chained log. Mirrors to a live Formance stack when <code>FORMANCE_*</code> env vars are set.</td></tr>
            <tr><td>External money movement</td><td>Payments (connectors)</td><td><b className="sim">Simulated.</b> Stripe, ACH, Wise, Adyen, Visa and testnet chains emit provider records with realistic references.</td></tr>
            <tr><td>Blockchain settlement</td><td>Payments / Wallets</td><td><b className="sim">Simulated testnet.</b> Base Sepolia / Solana Devnet blocks, tx hashes and confirmations. No real chain calls.</td></tr>
            <tr><td>Matching & breaks</td><td>Reconciliation</td><td><b className="real">Real logic.</b> Ledger vs provider, matched by reference. Detects mismatch, missing and dropped transfers, and resolves them with new transactions.</td></tr>
            <tr><td>Multi-step orchestration</td><td>Flows</td><td><b className="sim">Modelled.</b> Two-phase payouts (in-flight → settled) and step-by-step playbooks.</td></tr>
          </tbody>
        </table>
      </div>

      <div className="panel positioning">
        <h3>Formance is the financial infrastructure layer between your application and the systems that actually move money.</h3>
        <p>
          The demo path: create a wallet → deposit → move it → split it → settle it → reconcile it → break it deliberately → find the exception → fix it with an auditable transaction.
        </p>
      </div>
    </div>
  );
}
