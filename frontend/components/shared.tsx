"use client";

import { Fragment, useState } from "react";
import { ChevronRight, Loader2 } from "lucide-react";
import { code, formatAmount, toNumscript, type Posting, type Tx } from "@/lib/ledger";
import { confirmations, type Request, type SimState } from "@/lib/sim";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export function Money({ v, asset, className }: { v: number; asset: string; className?: string }) {
  return (
    <span className={cn("font-mono tabular-nums whitespace-nowrap", v < 0 && "text-amber-600", className)}>
      {formatAmount(v, asset)}
    </span>
  );
}

export function Addr({ a, className }: { a: string; className?: string }) {
  return (
    <span className={cn("font-mono text-xs whitespace-nowrap", a === "world" ? "text-amber-600" : "text-foreground/80", className)}>
      @{a}
    </span>
  );
}

export function Initials({ name }: { name: string }) {
  return (
    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-medium text-muted-foreground">
      {name.split(" ").map((x) => x[0]).join("").slice(0, 2)}
    </span>
  );
}

const TONE: Record<string, string> = {
  posted: "bg-emerald-50 text-emerald-700 border-emerald-200",
  settled: "bg-emerald-50 text-emerald-700 border-emerald-200",
  confirmed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  succeeded: "bg-emerald-50 text-emerald-700 border-emerald-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  done: "bg-emerald-50 text-emerald-700 border-emerald-200",
  pass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  authorized: "bg-amber-50 text-amber-700 border-amber-200",
  prevented: "bg-amber-50 text-amber-700 border-amber-200",
  rejected: "bg-red-50 text-red-700 border-red-200",
  failed: "bg-red-50 text-red-700 border-red-200",
  open: "bg-red-50 text-red-700 border-red-200",
  dropped: "bg-red-50 text-red-700 border-red-200",
  fail: "bg-red-50 text-red-700 border-red-200",
  live: "bg-emerald-50 text-emerald-700 border-emerald-200",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  sandbox: "bg-sky-50 text-sky-700 border-sky-200",
  paying: "bg-sky-50 text-sky-700 border-sky-200",
  pushing: "bg-sky-50 text-sky-700 border-sky-200",
  running: "bg-amber-50 text-amber-700 border-amber-200",
  draft: "bg-muted text-muted-foreground",
  "in sync": "bg-emerald-50 text-emerald-700 border-emerald-200",
  unposted: "bg-amber-50 text-amber-700 border-amber-200",
  voided: "bg-muted text-muted-foreground",
  refunded: "bg-muted text-muted-foreground",
  reverted: "bg-muted text-muted-foreground",
};

export function Status({ s, loading }: { s: string; loading?: boolean }) {
  const k = s.toLowerCase();
  return (
    <Badge variant="outline" className={cn("gap-1 font-medium capitalize", TONE[k])}>
      {loading && <Loader2 className="size-3 animate-spin" />}
      {k}
    </Badge>
  );
}

export function Section({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("gap-0 py-0", className)}>
      <CardHeader className="flex h-14 flex-row items-center justify-between border-b px-4 py-0 [.border-b]:pb-0">
        <CardTitle className="text-base font-semibold tracking-[-0.01em]">{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent className="p-0">{children}</CardContent>
    </Card>
  );
}

export function Empty({ cols, text }: { cols: number; text: string }) {
  return (
    <TableRow>
      <TableCell colSpan={cols} className="h-16 text-center text-muted-foreground">{text}</TableCell>
    </TableRow>
  );
}

export function time(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function short(ref?: string) {
  if (!ref) return "—";
  return ref.length > 18 ? `${ref.slice(0, 10)}…${ref.slice(-4)}` : ref;
}

export function RequestsTable({ requests, limit = 50, selectedId, onSelect, describe }: { requests: Request[]; limit?: number; selectedId?: string; onSelect?: (id: string) => void; describe?: (r: Request) => React.ReactNode }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-28 pl-4">Request</TableHead>
          <TableHead className="w-24">Time</TableHead>
          <TableHead>Customer</TableHead>
          <TableHead>Operation</TableHead>
          <TableHead>Rail</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead className="w-28">Status</TableHead>
          <TableHead>Ledger tx</TableHead>
          <TableHead className="pr-4 text-right">Latency</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {requests.length === 0 && <Empty cols={9} text="No requests" />}
        {requests.slice(0, limit).map((r) => (
          <TableRow
            key={r.id}
            data-state={selectedId === r.id ? "selected" : undefined}
            onClick={onSelect ? () => onSelect(r.id) : undefined}
            className={cn(r.status === "pending" && "bg-amber-50/40", onSelect && "cursor-pointer")}
          >
            <TableCell className="pl-4 font-mono text-xs text-muted-foreground">{r.id}</TableCell>
            <TableCell className="font-mono text-xs text-muted-foreground">{time(r.at)}</TableCell>
            <TableCell>{r.customer}</TableCell>
            <TableCell className={cn(describe && "max-w-80")}>
              {r.op}
              {describe?.(r)}
            </TableCell>
            <TableCell className="text-muted-foreground">{r.rail ?? "—"}</TableCell>
            <TableCell className="text-right">{r.amount !== undefined && r.asset ? <Money v={r.amount} asset={r.asset} /> : "—"}</TableCell>
            <TableCell>
              <Status s={r.status} loading={r.status === "pending"} />
            </TableCell>
            <TableCell className="max-w-72 truncate font-mono text-xs" title={r.error}>
              {r.status === "rejected" ? <span className="text-red-600">{r.error?.split(":")[0]}</span> : r.txIds.length ? r.txIds.map((id) => `#${id}`).join(", ") : "—"}
            </TableCell>
            <TableCell className="pr-4 text-right font-mono text-xs text-muted-foreground">{r.ms !== undefined ? `${r.ms} ms` : "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function PostingsTable({ postings }: { postings: Posting[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Source</TableHead>
          <TableHead>Destination</TableHead>
          <TableHead>Asset</TableHead>
          <TableHead className="text-right">Amount</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {postings.map((p, i) => (
          <TableRow key={i}>
            <TableCell><Addr a={p.source} /></TableCell>
            <TableCell><Addr a={p.destination} /></TableCell>
            <TableCell className="font-mono text-xs">{p.asset}</TableCell>
            <TableCell className="text-right"><Money v={p.amount} asset={p.asset} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function TxTable({ txs, onRevert, compact, state, onOpen }: { txs: Tx[]; onRevert?: (id: number) => void; compact?: boolean; state?: SimState; onOpen?: (id: number) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const cols = compact ? 6 : 8;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8 pl-4" />
          <TableHead className="w-16">ID</TableHead>
          {!compact && <TableHead className="w-24">Time</TableHead>}
          <TableHead>Type</TableHead>
          <TableHead>Postings</TableHead>
          <TableHead>Assets</TableHead>
          {!compact && <TableHead>Reference</TableHead>}
          <TableHead className="pr-4 text-right">State</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {txs.length === 0 && <Empty cols={cols} text="No transactions" />}
        {txs.map((tx) => {
          const isOpen = open === tx.id;
          const reverts = tx.metadata["com.formance.spec/state/reverts"];
          return (
            <Fragment key={tx.id}>
              <TableRow className="cursor-pointer" onClick={() => setOpen(isOpen ? null : tx.id)}>
                <TableCell className="pl-4">
                  <ChevronRight className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
                </TableCell>
                <TableCell className="font-mono text-xs">#{tx.id}</TableCell>
                {!compact && <TableCell className="font-mono text-xs text-muted-foreground">{time(tx.timestamp)}</TableCell>}
                <TableCell>{(tx.metadata.type ?? "transaction").replaceAll("_", " ")}</TableCell>
                <TableCell className="max-w-96 truncate">
                  {tx.postings.length === 1 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Addr a={tx.postings[0].source} /> <span className="text-muted-foreground">→</span> <Addr a={tx.postings[0].destination} />
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{tx.postings.length} postings</span>
                  )}
                </TableCell>
                <TableCell className="font-mono text-xs">{Array.from(new Set(tx.postings.map((p) => code(p.asset)))).join(", ")}</TableCell>
                {!compact && <TableCell className="font-mono text-xs text-muted-foreground">{short(tx.reference)}</TableCell>}
                <TableCell className="pr-4 text-right">
                  {tx.reverted ? <Status s="reverted" /> : reverts ? <span className="text-xs text-muted-foreground">reverts #{reverts}</span> : <Status s="posted" />}
                </TableCell>
              </TableRow>
              {isOpen && (
                <TableRow className="bg-muted/30 hover:bg-muted/30">
                  <TableCell colSpan={cols} className="p-0">
                    <div className="grid gap-0 border-y md:grid-cols-[1fr_440px]">
                      <div className="md:border-r">
                        <PostingsTable postings={tx.postings} />
                      </div>
                      <div className="space-y-3 p-3">
                        {state && <Trace tx={tx} s={state} />}
                        <div className="grid grid-cols-[90px_1fr] gap-x-2 gap-y-1 text-xs">
                          {Object.entries(tx.metadata).map(([k, v]) => (
                            <Fragment key={k}>
                              <span className="truncate text-muted-foreground">{k.replace("com.formance.spec/state/", "")}</span>
                              {k === "tx_hash" && tx.metadata.network === "base-sepolia" ? (
                                <a href={`https://sepolia.basescan.org/tx/${v}`} target="_blank" rel="noreferrer" className="truncate font-mono text-sky-700 hover:underline">{v}</a>
                              ) : (
                                <span className="truncate font-mono">{v}</span>
                              )}
                            </Fragment>
                          ))}
                          {tx.remoteId && (
                            <>
                              <span className="text-muted-foreground">formance id</span>
                              <span className="font-mono">{tx.remoteId}</span>
                            </>
                          )}
                        </div>
                        <details>
                          <summary className="cursor-pointer text-xs text-muted-foreground">Numscript</summary>
                          <pre className="mt-2 max-h-48 overflow-auto rounded-md border bg-background p-2 font-mono text-[11px] leading-relaxed">{toNumscript(tx.postings)}</pre>
                        </details>
                        {onOpen && (
                          <button className="mr-4 text-xs font-medium hover:underline" onClick={() => onOpen(tx.id)}>
                            Full detail →
                          </button>
                        )}
                        {onRevert && !tx.reverted && !reverts && (
                          <button className="text-xs font-medium text-red-600 hover:underline" onClick={() => onRevert(tx.id)}>
                            Revert transaction
                          </button>
                        )}
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** Where a ledger transaction came from and where it went: request → ledger → rail/chain → GL. */
function Trace({ tx, s }: { tx: Tx; s: SimState }) {
  const req = s.requests.find((r) => r.txIds.includes(tx.id));
  const ref = tx.metadata.provider_ref ?? tx.reference?.replace(/:settled$/, "");
  const rec = ref ? s.records.find((r) => r.ref === ref) : undefined;
  const conf = rec ? confirmations(rec, s.block) : null;
  const exc = ref ? s.exceptions.find((e) => e.ref === ref) : undefined;
  const j = s.journals.find((x) => x.txIds.includes(tx.id));
  const steps: [string, React.ReactNode, string][] = [
    ["Request", req ? `${req.op} · ${req.ms ?? 0} ms` : "System / workflow", req ? "posted" : "done"],
    ["Ledger", `#${tx.id}${tx.remoteId ? ` · Formance ${tx.remoteId}` : ""}`, tx.reverted ? "reverted" : "posted"],
    [
      rec?.chain ? "Chain" : "Rail",
      rec ? (
        <span className="inline-flex items-center gap-1.5">
          {rec.providerName} · <ChainRef r={rec} />
          {conf ? <span className="text-muted-foreground">{conf.n}/{conf.of}</span> : null}
        </span>
      ) : (
        "Internal, no external leg"
      ),
      rec ? rec.status : "done",
    ],
    ["Reconciliation", exc ? `${exc.type.replaceAll("_", " ").toLowerCase()}` : rec ? "Matched by reference" : "n/a", exc ? exc.status.toLowerCase() : rec ? "settled" : "done"],
    ["General ledger", j ? `${j.id}${j.externalId ? ` · ${j.externalId}` : ""}` : "Not yet posted", j ? j.status : "draft"],
  ];
  return (
    <ol className="grid gap-1.5 rounded-[8px] border bg-background p-2.5">
      {steps.map(([label, detail, st], i) => (
        <li key={label} className="grid grid-cols-[14px_96px_1fr_auto] items-center gap-2 text-xs">
          <span className={cn("size-2 rounded-full", ["open", "rejected", "dropped", "failed"].includes(st) ? "bg-red-500" : st === "pending" || st === "draft" ? "bg-amber-400" : "bg-emerald-500")} />
          <span className="text-muted-foreground">{i + 1}. {label}</span>
          <span className="truncate">{detail}</span>
          <Status s={st} loading={st === "pending"} />
        </li>
      ))}
    </ol>
  );
}

/** A rail/chain reference: a Basescan link when the transfer is really on-chain, otherwise marked as simulated. */
export function ChainRef({ r }: { r: { ref: string; chain?: { live?: boolean; url?: string } } }) {
  if (r.chain?.url)
    return (
      <a href={r.chain.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-sky-700 hover:underline" title="View on Basescan">
        {short(r.ref)} ↗
      </a>
    );
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
      {short(r.ref)}
      {r.chain && (
        <span className="rounded-[4px] border border-dashed px-1 font-sans text-[10px] uppercase tracking-wide" title="Simulated hash: not on a public network. Fund the testnet wallet in Integrations to go on-chain.">
          sim
        </span>
      )}
    </span>
  );
}
