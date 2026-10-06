"use client";

import { useState } from "react";
import { formatAmount } from "@/lib/ledger";
import { Sim, USD, USDC, short, type ReconException } from "@/lib/sim";
import { Acct, Amount, Stat, TxCard, timeAgo } from "./ui";

const FAILURES = [
  {
    id: "skim",
    title: "Provider settles short",
    body: "Stripe reports a $10,000 pay-in but settles $9,850, with the fee buried in the payout.",
    run: (sim: Sim, u: string) => sim.deposit(u, "stripe", USD, 10_000, "skim"),
  },
  {
    id: "lost",
    title: "Webhook never arrives",
    body: "The bank moves $5,000 but the event is lost, so the customer's money exists but the ledger has no record.",
    run: (sim: Sim, u: string) => sim.deposit(u, "ach", USD, 5_000, "lost"),
  },
  {
    id: "dup",
    title: "Webhook delivered twice",
    body: "Stripe retries a $2,500 event. Without idempotency the customer gets credited twice.",
    run: (sim: Sim, u: string) => sim.deposit(u, "stripe", USD, 2_500, "dup"),
  },
  {
    id: "drop",
    title: "Testnet transfer dropped",
    body: "A 1,000 USDC withdrawal to Base Sepolia is debited, then the chain never confirms it.",
    run: (sim: Sim, u: string) => sim.withdraw(u, "base-sepolia", USDC, 1_000, "0x3b9e0c5a7f1d2e4b6a8c9d0e1f2a3b4c5d6e7f80", "drop"),
  },
] as const;

const TYPE_LABEL: Record<ReconException["type"], string> = {
  AMOUNT_MISMATCH: "Amount mismatch",
  MISSING_IN_LEDGER: "Missing in ledger",
  MISSING_AT_PROVIDER: "Missing at provider",
  DUPLICATE_PREVENTED: "Duplicate prevented",
};

export function Recon({ sim }: { sim: Sim }) {
  const { exceptions, providers, records, users } = sim.s;
  const [sel, setSel] = useState<string | null>(exceptions[0]?.id ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const stats = sim.reconStats();
  const exc = exceptions.find((e) => e.id === sel);
  const target = users[0]?.id;

  async function inject(f: (typeof FAILURES)[number]) {
    if (!target) return;
    setBusy(f.id);
    await sim.act(f.title, () => f.run(sim, target));
    // the drop only becomes visible after a few blocks; select the newest exception when it lands
    setSel(sim.s.exceptions[0]?.id ?? null);
    setBusy(null);
  }

  return (
    <div className="recon">
      <div className="panel failure">
        <div className="panel-head">
          <span>Simulate operational failure</span>
          <span className="muted">injected against {users[0]?.name}</span>
        </div>
        <div className="failure-grid">
          {FAILURES.map((f) => (
            <button key={f.id} className="failure-card" disabled={busy !== null} onClick={() => inject(f)}>
              <strong>{busy === f.id ? "Injecting…" : f.title}</strong>
              <p>{f.body}</p>
              <span>Break it →</span>
            </button>
          ))}
        </div>
      </div>

      <div className="stats">
        <Stat label="Provider records" value={stats.total} />
        <Stat label="Matched to ledger" value={`${stats.matched}/${stats.total}`} tone={stats.matched === stats.total ? "good" : undefined} />
        <Stat label="Open exceptions" value={stats.open} tone={stats.open ? "bad" : "good"} />
        <Stat label="Double-credits prevented" value={stats.prevented} tone={stats.prevented ? "warn" : undefined} />
      </div>

      <div className="panel connectors">
        <div className="panel-head"><span>Connectors · one payments model, many providers</span><span className="muted">{providers.filter((p) => p.enabled).length} active</span></div>
        <div className="connector-grid">
          {providers.map((p) => {
            const n = records.filter((r) => r.providerId === p.id).length;
            const open = exceptions.filter((e) => e.providerId === p.id && e.status === "OPEN").length;
            return (
              <div key={p.id} className={`connector ${p.enabled ? "" : "off"}`}>
                <div>
                  <strong>{p.name}</strong>
                  <small>{p.blurb} · {p.assets.map((a) => a.split("/")[0]).join(", ")}</small>
                </div>
                {p.enabled ? (
                  <span className={`cstat ${open ? "bad" : ""}`}>{n} records{open ? ` · ${open} open` : ""}</span>
                ) : (
                  <button className="btn tiny" onClick={() => sim.enableProvider(p.id)}>+ Add</button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="recon-grid">
        <div className="panel">
          <div className="panel-head"><span>Exceptions</span><span className="muted">{exceptions.length}</span></div>
          {exceptions.length === 0 && <div className="empty-row">Ledger and every provider agree. Break something above.</div>}
          {exceptions.map((e) => (
            <button key={e.id} className={`exc ${e.status.toLowerCase()} ${sel === e.id ? "selected" : ""}`} onClick={() => setSel(e.id)}>
              <span className={`badge ${e.status.toLowerCase()}`}>{e.status}</span>
              <span>
                <strong>{TYPE_LABEL[e.type]}</strong>
                <small>{e.providerName} · <code>{short(e.ref)}</code> · {timeAgo(e.detectedAt)}</small>
              </span>
              <Amount v={Math.abs(e.expected - e.observed)} asset={e.asset} />
            </button>
          ))}
        </div>

        <div className="panel investigate">
          {!exc && <div className="empty-row">Select an exception to investigate.</div>}
          {exc && <Investigate sim={sim} e={exc} />}
        </div>
      </div>
    </div>
  );
}

function Investigate({ sim, e }: { sim: Sim; e: ReconException }) {
  const rec = sim.s.records.find((r) => r.ref === e.ref);
  const tx = e.ledgerTxId !== undefined ? sim.s.ledger.txs[e.ledgerTxId] : undefined;
  const fix = e.resolutionTxId !== undefined ? sim.s.ledger.txs[e.resolutionTxId] : undefined;
  const diff = e.expected - e.observed;
  const isDeposit = tx?.metadata.type === "deposit";
  const resolve = (how: Parameters<Sim["resolve"]>[1]) => sim.act("Resolution", () => sim.resolve(e.id, how));

  return (
    <div className="inv">
      <div className="inv-head">
        <div>
          <div className="eyebrow">{e.id}</div>
          <h3>{TYPE_LABEL[e.type]}</h3>
        </div>
        <span className={`badge ${e.status.toLowerCase()}`}>{e.status}</span>
      </div>

      <div className="inv-compare">
        <div>
          <span>Ledger expected</span>
          <strong>{formatAmount(e.expected, e.asset)}</strong>
          <small>what we believe</small>
        </div>
        <div>
          <span>{e.providerName} observed</span>
          <strong>{formatAmount(e.observed, e.asset)}</strong>
          <small>what the provider says</small>
        </div>
        <div className={diff ? "bad" : ""}>
          <span>Difference</span>
          <strong>{formatAmount(Math.abs(diff), e.asset)}</strong>
          <small>{e.status === "PREVENTED" ? "never happened" : "needs a decision"}</small>
        </div>
      </div>

      <dl className="kv">
        <dt>Provider</dt><dd>{e.providerName}</dd>
        <dt>Reference</dt><dd><code>{e.ref}</code></dd>
        {e.account && (<><dt>Account</dt><dd><Acct a={e.account} /></dd></>)}
        {rec && (<><dt>Provider status</dt><dd>{rec.status} · {rec.kind}</dd></>)}
        {rec?.chain && (<><dt>Chain</dt><dd>{rec.chain.network} · block {rec.chain.block.toLocaleString()}</dd></>)}
      </dl>

      {tx && (
        <>
          <div className="mini-title">Ledger transaction</div>
          <TxCard tx={tx} />
        </>
      )}

      {e.status === "OPEN" && (
        <div className="resolve">
          <div className="mini-title">Resolve with a new, auditable transaction</div>
          {e.type === "AMOUNT_MISMATCH" && (
            <>
              <button className="btn" onClick={() => resolve("suspense")}>Open receivable in suspense</button>
              {isDeposit && <button className="btn ghost" onClick={() => resolve("absorb")}>Absorb as processing fee</button>}
              {isDeposit && <button className="btn ghost" onClick={() => resolve("clawback")}>Correct customer balance</button>}
            </>
          )}
          {e.type === "MISSING_IN_LEDGER" && <button className="btn" onClick={() => resolve("replay")}>Replay webhook (idempotent)</button>}
          {e.type === "MISSING_AT_PROVIDER" && e.ledgerTxId !== undefined && <button className="btn" onClick={() => resolve("revert")}>Revert ledger transaction</button>}
          <p className="form-note">History is never edited. Every fix is a new transaction carrying the exception ID in its metadata, so an auditor can trace exactly why every balance changed.</p>
        </div>
      )}

      {e.resolution && (
        <div className="resolution">
          <div className="mini-title">{e.status === "PREVENTED" ? "What the ledger did" : "Resolution"}</div>
          <p>{e.resolution}</p>
          {fix && <TxCard tx={fix} />}
        </div>
      )}
    </div>
  );
}
