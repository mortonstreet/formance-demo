"use client";
import type { ClientSim } from "@/components/store";

import { useMemo, useState } from "react";
import { Schema } from "./schema";
import { TxDetail } from "@/components/tx-detail";
import { Search } from "lucide-react";
import { trialBalance } from "@/lib/ledger";
import { call } from "@/lib/sim";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Addr, Empty, Money, Section, TxTable, time } from "@/components/shared";
import { cn } from "@/lib/utils";

export function Ledger({ sim, filter, setFilter, go }: { sim: ClientSim; filter: string; setFilter: (f: string) => void; go: (v: string, f?: string) => void }) {
  const [detailTx, setDetailTx] = useState<number | null>(null);
  const { ledger } = sim.s;
  const tb = trialBalance(ledger);
  const q = filter.replace(/^@/, "");

  const txs = useMemo(
    () =>
      [...ledger.txs].reverse().filter((t) => {
        if (!q) return true;
        if (/^#\d+$/.test(q)) return t.id === Number(q.slice(1));
        return (
          t.postings.some((p) => p.source.includes(q) || p.destination.includes(q)) ||
          (t.reference ?? "").includes(q) ||
          Object.values(t.metadata).some((v) => v === q)
        );
      }),
    [ledger.txs.length, q] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const accounts = Object.entries(ledger.balances)
    .filter(([a]) => !q || a.includes(q))
    .sort(([a], [b]) => a.localeCompare(b));

  const revert = (id: number) =>
    sim.submit([{ op: `Revert #${id}`, rail: "Ledger", call: call("revertTx", id, { reason: "manual_revert" }) }]);

  return (
    <Tabs defaultValue={filter ? "transactions" : "schema"} className="gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <TabsList>
          <TabsTrigger value="schema">Schema</TabsTrigger>
          <TabsTrigger value="transactions">Transactions</TabsTrigger>
          <TabsTrigger value="accounts">Accounts</TabsTrigger>
          <TabsTrigger value="logs">Logs</TabsTrigger>
        </TabsList>
        <div className="relative">
          <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Account, reference, #tx or run id" className="h-8 w-64 pl-8 font-mono text-xs" />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Σ balances</span>
          {Object.entries(tb).map(([a, v]) => (
            <Badge key={a} variant="outline" className={cn("font-mono", v === 0 ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700")}>
              {a} {v === 0 ? "0" : v}
            </Badge>
          ))}
        </div>
      </div>

      <TabsContent value="schema">
        <Schema sim={sim} onOpenTx={setDetailTx} />
      </TabsContent>
      <TxDetail sim={sim} txId={detailTx} onClose={() => setDetailTx(null)} go={go} />

      <TabsContent value="transactions">
        <Section title="Transactions" action={<span className="text-xs text-muted-foreground">{txs.length}</span>}>
          <TxTable txs={txs} onRevert={revert} state={sim.s} onOpen={setDetailTx} />
        </Section>
      </TabsContent>

      <TabsContent value="accounts">
        <Section title="Accounts" action={<span className="text-xs text-muted-foreground">{accounts.length}</span>}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Address</TableHead>
                <TableHead>Asset</TableHead>
                <TableHead className="pr-4 text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {accounts.length === 0 && <Empty cols={3} text="No accounts" />}
              {accounts.flatMap(([a, bals]) =>
                Object.entries(bals).map(([asset, v], i) => (
                  <TableRow key={`${a}-${asset}`} className={cn(i > 0 && "border-t-0")}>
                    <TableCell className="pl-4">
                      {i === 0 && (
                        <button onClick={() => setFilter(a)} className="hover:underline">
                          <Addr a={a} />
                        </button>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{asset}</TableCell>
                    <TableCell className="pr-4 text-right"><Money v={v} asset={asset} /></TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Section>
      </TabsContent>

      <TabsContent value="logs">
        <Section title="Logs" action={<span className="text-xs text-muted-foreground">{ledger.logs.length}</span>}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16 pl-4">ID</TableHead>
                <TableHead>Time</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Target</TableHead>
                <TableHead className="pr-4">Hash</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...ledger.logs].reverse().slice(0, 200).map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="pl-4 font-mono text-xs">{l.id}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{time(l.date)}</TableCell>
                  <TableCell className="font-mono text-xs">{l.type}</TableCell>
                  <TableCell className="font-mono text-xs">{l.ref}</TableCell>
                  <TableCell className="pr-4 font-mono text-xs text-muted-foreground">{l.hash}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      </TabsContent>
    </Tabs>
  );
}
