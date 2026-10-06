"use client";

import { useState } from "react";
import { trialBalance, verifyChain } from "@/lib/ledger";
import { useLab } from "./store";
import { Wallets } from "./wallets";
import { LedgerView } from "./ledger-view";
import { Recon } from "./recon";
import { Scenarios } from "./scenarios";
import { BuildVsBuy, Architecture } from "./story";

const TABS = [
  { id: "wallets", label: "Wallets" },
  { id: "ledger", label: "Ledger" },
  { id: "recon", label: "Reconciliation" },
  { id: "scenarios", label: "P1 playbooks" },
  { id: "bvb", label: "Build vs buy" },
  { id: "arch", label: "Architecture" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function Lab() {
  const { sim, remote, reset } = useLab();
  const [tab, setTab] = useState<TabId>("wallets");
  const [filter, setFilter] = useState("");
  const [resetting, setResetting] = useState(false);

  if (!sim) {
    return (
      <main className="boot">
        <div className="spinner" />
        <p>Funding treasury, opening wallets, posting first transactions…</p>
      </main>
    );
  }

  const { ledger, remote: r } = sim.s;
  const tb = trialBalance(ledger);
  const balanced = Object.values(tb).every((v) => v === 0);
  const stats = sim.reconStats();
  const head = ledger.logs[ledger.logs.length - 1]?.hash;
  const openLedger = (f: string) => {
    setFilter(f);
    setTab("ledger");
  };

  async function doReset(mode: "local" | "formance") {
    setResetting(true);
    await reset(mode);
    setFilter("");
    setResetting(false);
  }

  return (
    <main>
      <header className="topbar">
        <div className="brand">
          <div className="logo">◆</div>
          <div>
            <div className="eyebrow">Formance · Financial Infrastructure Lab</div>
            <h1>What would it take to become a fintech?</h1>
            <p className="sub">
              Every button below writes real double-entry transactions. Money moves between wallets, providers, a testnet and treasury, and the ledger proves where every cent is.
            </p>
          </div>
        </div>
        <div className="engine">
          <div className={`mode ${r.enabled ? "remote" : ""}`}>
            <span className="dot" />
            {r.enabled ? (
              <span>Formance stack <b>{remote.stack}</b> · ledger <code>{r.ledger}</code></span>
            ) : (
              <span>Built-in engine · Formance Ledger v2 semantics</span>
            )}
          </div>
          <div className="engine-actions">
            {remote.configured && !r.enabled && <button className="btn tiny" disabled={resetting} onClick={() => doReset("formance")}>Connect live Formance</button>}
            {r.enabled && <button className="btn tiny ghost" disabled={resetting} onClick={() => doReset("local")}>Use built-in engine</button>}
            <button className="btn tiny ghost" disabled={resetting} onClick={() => doReset(r.enabled ? "formance" : "local")}>{resetting ? "Resetting…" : "Reset demo"}</button>
          </div>
        </div>
      </header>

      <section className="kpis">
        <div className="kpi"><span>Transactions</span><strong>{ledger.txs.length}</strong></div>
        <div className="kpi"><span>Accounts</span><strong>{Object.keys(ledger.balances).length}</strong></div>
        <div className="kpi"><span>Assets</span><strong>{Object.keys(tb).length}</strong></div>
        <div className={`kpi ${balanced ? "good" : "bad"}`}><span>Trial balance</span><strong>{balanced ? "Σ = 0 ✓" : "UNBALANCED"}</strong></div>
        <div className={`kpi ${stats.open ? "bad" : "good"}`}><span>Reconciliation</span><strong>{stats.matched}/{stats.total} matched</strong></div>
        <div className={`kpi ${verifyChain(ledger) ? "" : "bad"}`}><span>Log head</span><strong className="mono">{head?.slice(0, 12)}…</strong></div>
      </section>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
            {t.label}
            {t.id === "recon" && stats.open > 0 && <span className="count">{stats.open}</span>}
          </button>
        ))}
      </nav>

      {tab === "wallets" && <Wallets sim={sim} onOpenLedger={openLedger} />}
      {tab === "ledger" && <LedgerView sim={sim} filter={filter} setFilter={setFilter} />}
      {tab === "recon" && <Recon sim={sim} />}
      {tab === "scenarios" && <Scenarios sim={sim} onOpenLedger={openLedger} />}
      {tab === "bvb" && <BuildVsBuy />}
      {tab === "arch" && <Architecture />}

      <footer>
        <span>Product ledger ≠ ERP general ledger</span>
        <span>•</span>
        <span>Transactions are immutable and atomic</span>
        <span>•</span>
        <span>Providers and testnet are simulated; no real funds</span>
      </footer>
    </main>
  );
}
