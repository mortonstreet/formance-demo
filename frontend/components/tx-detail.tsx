"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import type { ClientSim } from "@/components/store";
import { templateFor } from "@/lib/schema";
import { toApiRequest, toNumscript, type Tx } from "@/lib/ledger";
import type { Request } from "@/lib/sim";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MovementDetail, Pipeline, stagesFor } from "@/components/flow";
import { Status, time } from "@/components/shared";

function Code({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <button
        className="absolute top-2 right-2 rounded-[4px] border bg-background p-1 text-muted-foreground hover:text-foreground"
        onClick={async () => {
          await navigator.clipboard.writeText(text).catch(() => undefined);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }}
        title="Copy"
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
      <pre className="max-h-80 overflow-auto rounded-[8px] border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed">{text}</pre>
    </div>
  );
}

/** Synthetic request so a bare ledger transaction can be shown through the same pipeline. */
export function requestForTx(sim: ClientSim, tx: Tx): Request {
  const owner = sim.s.requests.find((r) => r.txIds.includes(tx.id));
  if (owner) return owner;
  return { id: `tx_${tx.id}`, at: tx.timestamp, customer: tx.metadata.customer ?? "system", op: (tx.metadata.type ?? "transaction").replaceAll("_", " "), status: "posted", txIds: [tx.id] };
}

/**
 * Zero-to-one view of one request: the business event, the template and its parameters,
 * the Numscript that executed, the postings and balance impact, and where it went next.
 */
export function TxDetail({ sim, requestId, txId, onClose, go }: { sim: ClientSim; requestId?: string | null; txId?: number | null; onClose: () => void; go: (v: string, f?: string) => void }) {
  const tx0 = txId !== undefined && txId !== null ? sim.s.ledger.txs[txId] : undefined;
  const r = requestId ? sim.s.requests.find((x) => x.id === requestId) : tx0 ? requestForTx(sim, tx0) : undefined;
  const open = Boolean(r);
  const info = r ? stagesFor(sim, r) : null;
  const txs = info ? info.txIds.map((id) => sim.s.ledger.txs[id]).filter(Boolean) : [];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[1100px]">
        {r && info && (
          <>
            <DialogHeader>
              <DialogTitle className="text-h2">{r.op}</DialogTitle>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Status s={r.status} />
                <span>{r.customer}</span>
                <span>·</span>
                <span className="font-mono">{r.id}</span>
                <span>·</span>
                <span className="font-mono">{time(r.at)}</span>
                {r.ms !== undefined && <span className="font-mono">· {r.ms} ms</span>}
                {r.error && <span className="font-mono text-red-600">· {r.error}</span>}
              </div>
            </DialogHeader>

            <div className="overflow-hidden rounded-[8px] border">
              <Pipeline sim={sim} r={r} movements={false} go={(v, f) => { onClose(); go(v, f); }} />
            </div>

            {txs.length > 0 && (
              <Tabs defaultValue="template" className="gap-3">
                <TabsList>
                  <TabsTrigger value="template">1 · Template</TabsTrigger>
                  <TabsTrigger value="executed">2 · Executed</TabsTrigger>
                  <TabsTrigger value="api">3 · API call</TabsTrigger>
                  <TabsTrigger value="metadata">4 · Metadata</TabsTrigger>
                </TabsList>
                <TabsContent value="template" className="grid gap-3">
                  {txs.map((tx) => {
                    const t = templateFor(tx);
                    if (!t) return <div key={tx.id} className="text-sm text-muted-foreground">#{tx.id}: compensating transaction (revert), mirrors #{tx.metadata["com.formance.spec/state/reverts"] ?? "?"}</div>;
                    const vars = t.bind(tx);
                    return (
                      <div key={tx.id} className="grid gap-3 lg:grid-cols-[1fr_320px]">
                        <div>
                          <div className="mb-1.5 flex items-center gap-2 text-sm">
                            <span className="font-medium">{t.name}</span>
                            {t.unhappy && <span className="rounded-[4px] border border-amber-200 bg-amber-50 px-1.5 text-[11px] text-amber-700">unhappy path</span>}
                            <span className="text-xs text-muted-foreground">#{tx.id} · {t.event}</span>
                          </div>
                          <Code text={t.script} />
                        </div>
                        <div>
                          <div className="mb-1.5 text-xs text-muted-foreground">Parameters for this execution</div>
                          <div className="divide-y rounded-[8px] border text-xs">
                            {Object.entries(vars).map(([k, v]) => (
                              <div key={k} className="grid grid-cols-[110px_1fr] gap-2 px-3 py-2">
                                <span className="font-mono text-muted-foreground">${k}</span>
                                <span className="font-mono break-all">{v || "—"}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </TabsContent>
                <TabsContent value="executed" className="grid gap-3">
                  {txs.map((tx) => (
                    <div key={tx.id}>
                      <div className="mb-1.5 text-xs text-muted-foreground">#{tx.id} · resolved Numscript (all values bound)</div>
                      <Code text={toNumscript(tx.postings)} />
                    </div>
                  ))}
                </TabsContent>
                <TabsContent value="api" className="grid gap-3">
                  {txs.map((tx) => (
                    <Code key={tx.id} text={toApiRequest(sim.s.ledger.name, tx)} />
                  ))}
                </TabsContent>
                <TabsContent value="metadata" className="grid gap-3">
                  {txs.map((tx) => (
                    <Code key={tx.id} text={JSON.stringify({ id: tx.id, reference: tx.reference, timestamp: tx.timestamp, metadata: tx.metadata, formance_id: tx.remoteId }, null, 2)} />
                  ))}
                </TabsContent>
              </Tabs>
            )}

            {info.txIds.length > 0 && (
              <div className="overflow-hidden rounded-[8px] border">
                <MovementDetail sim={sim} txIds={info.txIds} go={(v, f) => { onClose(); go(v, f); }} />
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
