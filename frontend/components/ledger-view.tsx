"use client";

import { useMemo, useState } from "react";
import { toApiRequest, toNumscript, trialBalance, type Tx } from "@/lib/ledger";
import type { Sim } from "@/lib/sim";
import { Acct, Amount, PostingRow, timeAgo } from "./ui";

export function LedgerView({ sim, filter, setFilter }: { sim: Sim; filter: string; setFilter: (f: string) => void }) {
  const { ledger } = sim.s;
  const [open, setOpen] = useState<number | null>(ledger.txs.length - 1);
  const [tab, setTab] = useState<"postings" | "numscript" | "api" | "metadata">("postings");

  const accounts = useMemo(() => {
    const rows = Object.entries(ledger.balances)
      .filter(([a]) => !filter || a.startsWith(filter) || a === filter)
      .sort(([a], [b]) => (a === "world" ? -1 : b === "world" ? 1 : a.localeCompare(b)));
    return rows;
  }, [ledger.balances, ledger.txs.length, filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const txs = [...ledger.txs]
    .reverse()
    .filter((t) => !filter || t.postings.some((p) => p.source.startsWith(filter) || p.destination.startsWith(filter)));
  const tb = trialBalance(ledger);
  const prefixes = Array.from(new Set(Object.keys(ledger.balances).map((a) => a.split(":")[0]))).sort();

  return (
    <div className="ledger">
      <div className="ledger-top">
        <div className="panel trial">
          <div className="panel-head"><span>Trial balance · Σ of every account per asset</span>{Object.values(tb).every((v) => v === 0) ? <span className="ok-pill">balanced</span> : <span className="bad-pill">unbalanced</span>}</div>
          <div className="tb-grid">
            {Object.entries(tb).map(([asset, v]) => (
              <div key={asset} className={v === 0 ? "ok" : "bad"}>
                <span>{asset}</span>
                <strong>{v === 0 ? "0 ✓" : v}</strong>
              </div>
            ))}
          </div>
          <p className="aside-note">
            @world is the only account allowed to go negative. Its balance is exactly the money that has entered the system from outside, so every asset nets to zero.
          </p>
        </div>
        <div className="panel chain">
          <div className="panel-head"><span>Hash-chained log</span><span className="muted">{ledger.logs.length} entries</span></div>
          <div className="loglist">
            {ledger.logs.slice(-6).reverse().map((l) => (
              <div key={l.id} className="logrow">
                <span className="logid">{l.id}</span>
                <span className="logtype">{l.type}</span>
                <span className="logref">{l.ref}</span>
                <code>{l.hash.slice(0, 16)}…</code>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="filters">
        <button className={`chip ${filter === "" ? "on" : ""}`} onClick={() => setFilter("")}>all</button>
        {prefixes.map((p) => (
          <button key={p} className={`chip ${filter === p ? "on" : ""}`} onClick={() => setFilter(p)}>{p}:</button>
        ))}
        {filter && !prefixes.includes(filter) && <span className="chip on">@{filter} <i onClick={() => setFilter("")}>×</i></span>}
      </div>

      <div className="ledger-grid">
        <div className="panel">
          <div className="panel-head"><span>Accounts</span><span className="muted">{accounts.length}</span></div>
          <div className="acct-list">
            {accounts.map(([a, bals]) => (
              <div key={a} className={`acct-row ${filter === a ? "on" : ""}`} onClick={() => setFilter(a)}>
                <Acct a={a} />
                <div className="acct-bals">
                  {Object.entries(bals).filter(([, v]) => v !== 0).map(([asset, v]) => <Amount key={asset} v={v} asset={asset} compact />)}
                  {Object.values(bals).every((v) => v === 0) && <span className="muted">0</span>}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head"><span>Transactions · immutable, newest first</span><span className="muted">{txs.length}</span></div>
          <div className="tx-table">
            {txs.map((tx) => (
              <TxRow
                key={tx.id}
                tx={tx}
                open={open === tx.id}
                toggle={() => setOpen(open === tx.id ? null : tx.id)}
                tab={tab}
                setTab={setTab}
                ledgerName={ledger.name}
                onAccount={setFilter}
                onRevert={() => sim.act("Revert", () => sim.revertTx(tx.id, { reason: "manual_revert_from_console" }))}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function TxRow(props: {
  tx: Tx;
  open: boolean;
  toggle: () => void;
  tab: "postings" | "numscript" | "api" | "metadata";
  setTab: (t: "postings" | "numscript" | "api" | "metadata") => void;
  ledgerName: string;
  onAccount: (a: string) => void;
  onRevert: () => void;
}) {
  const { tx, open, tab } = props;
  const assets = Array.from(new Set(tx.postings.map((p) => p.asset)));
  return (
    <div className={`txrow ${open ? "open" : ""} ${tx.reverted ? "reverted" : ""}`}>
      <div className="txrow-head" onClick={props.toggle}>
        <span className="txid">#{tx.id}</span>
        <span className="txtype">{(tx.metadata.type ?? "tx").replaceAll("_", " ")}</span>
        <span className="muted">{tx.postings.length} posting{tx.postings.length > 1 ? "s" : ""} · {assets.map((a) => a.split("/")[0]).join(", ")}</span>
        {tx.reverted && <span className="tag red">reverted</span>}
        {tx.metadata["com.formance.spec/state/reverts"] && <span className="tag">reverts #{tx.metadata["com.formance.spec/state/reverts"]}</span>}
        {tx.remoteId && <span className="tag green">formance #{tx.remoteId}</span>}
        <span className="spacer" />
        <span className="muted">{timeAgo(tx.timestamp)}</span>
      </div>
      {open && (
        <div className="txrow-body">
          <div className="subtabs">
            {(["postings", "numscript", "api", "metadata"] as const).map((t) => (
              <button key={t} className={tab === t ? "on" : ""} onClick={() => props.setTab(t)}>
                {t === "api" ? "API request" : t}
              </button>
            ))}
            <span className="spacer" />
            {!tx.reverted && !tx.metadata["com.formance.spec/state/reverts"] && (
              <button className="btn tiny ghost" onClick={props.onRevert} title="Creates a new mirrored transaction; the original is never edited">Revert</button>
            )}
          </div>
          {tab === "postings" && tx.postings.map((p, i) => <PostingRow key={i} p={p} onAccount={props.onAccount} />)}
          {tab === "numscript" && <pre>{toNumscript(tx.postings)}</pre>}
          {tab === "api" && <pre>{toApiRequest(props.ledgerName, tx)}</pre>}
          {tab === "metadata" && (
            <pre>{JSON.stringify({ id: tx.id, reference: tx.reference, timestamp: tx.timestamp, metadata: tx.metadata, remoteId: tx.remoteId }, null, 2)}</pre>
          )}
        </div>
      )}
    </div>
  );
}
