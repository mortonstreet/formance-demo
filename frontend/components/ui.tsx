"use client";

import { formatAmount, type Posting, type Tx } from "@/lib/ledger";

export function Amount({ v, asset, compact }: { v: number; asset: string; compact?: boolean }) {
  return <span className={`amt ${v < 0 ? "neg" : ""}`}>{formatAmount(v, asset, { compact })}</span>;
}

export function Acct({ a, onClick }: { a: string; onClick?: () => void }) {
  const parts = a.split(":");
  return (
    <span className={`acct ${a === "world" ? "world" : ""} ${onClick ? "link" : ""}`} onClick={onClick} title={`@${a}`}>
      @
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && <i>:</i>}
          {p}
        </span>
      ))}
    </span>
  );
}

export function PostingRow({ p, onAccount }: { p: Posting; onAccount?: (a: string) => void }) {
  return (
    <div className="posting">
      <Acct a={p.source} onClick={onAccount && (() => onAccount(p.source))} />
      <span className="arrow">→</span>
      <Acct a={p.destination} onClick={onAccount && (() => onAccount(p.destination))} />
      <Amount v={p.amount} asset={p.asset} />
    </div>
  );
}

export function TxCard({ tx, highlight, onAccount }: { tx: Tx; highlight?: boolean; onAccount?: (a: string) => void }) {
  return (
    <div className={`txcard ${highlight ? "flash" : ""} ${tx.reverted ? "reverted" : ""}`}>
      <div className="txcard-head">
        <span className="txid">#{tx.id}</span>
        <span className="txtype">{(tx.metadata.type ?? "transaction").replaceAll("_", " ")}</span>
        {tx.reverted && <span className="tag red">reverted by #{tx.revertedBy}</span>}
        {tx.metadata["com.formance.spec/state/reverts"] && <span className="tag">reverts #{tx.metadata["com.formance.spec/state/reverts"]}</span>}
        {tx.remoteId && <span className="tag green">formance id {tx.remoteId}</span>}
      </div>
      {tx.postings.map((p, i) => (
        <PostingRow key={i} p={p} onAccount={onAccount} />
      ))}
    </div>
  );
}

export function Stat({ label, value, tone, sub }: { label: string; value: React.ReactNode; tone?: "good" | "bad" | "warn"; sub?: string }) {
  return (
    <div className={`stat ${tone ?? ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export function timeAgo(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  return new Date(iso).toLocaleTimeString();
}
