"use client";

import { Fragment, useState } from "react";
import { ChevronRight, ExternalLink, Loader2, Send } from "lucide-react";
import { buildJournal, usd, type JournalLine } from "@/lib/accounting";
import { INTEGRATIONS } from "@/lib/clients";
import type { Sim } from "@/lib/sim";
import type { View } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Empty, Section, Status, time } from "@/components/shared";
import { cn } from "@/lib/utils";

export function LinesTable({ lines }: { lines: JournalLine[] }) {
  const dr = lines.reduce((a, l) => a + l.debit, 0);
  const cr = lines.reduce((a, l) => a + l.credit, 0);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Account</TableHead>
          <TableHead>Type</TableHead>
          <TableHead className="text-right">Debit</TableHead>
          <TableHead className="pr-4 text-right">Credit</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.length === 0 && <Empty cols={4} text="Nothing to post" />}
        {lines.map((l) => (
          <TableRow key={l.code + l.name}>
            <TableCell className="pl-4"><span className="font-mono text-xs text-muted-foreground">{l.code}</span> {l.name}</TableCell>
            <TableCell className="text-muted-foreground">{l.type}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{l.debit ? usd(l.debit) : ""}</TableCell>
            <TableCell className="pr-4 text-right font-mono tabular-nums">{l.credit ? usd(l.credit) : ""}</TableCell>
          </TableRow>
        ))}
        {lines.length > 0 && (
          <TableRow className="font-medium hover:bg-transparent">
            <TableCell className="pl-4">Total</TableCell>
            <TableCell className={cn("text-xs", dr === cr ? "text-emerald-700" : "text-red-600")}>{dr === cr ? "Balanced" : "Unbalanced"}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{usd(dr)}</TableCell>
            <TableCell className="pr-4 text-right font-mono tabular-nums">{usd(cr)}</TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

export function Accounting({ sim, go }: { sim: Sim; go: (v: View, filter?: string) => void }) {
  const { journals, ledger } = sim.s;
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const target = sim.connected("accounting");
  const unposted = sim.unpostedTxIds();
  const preview = buildJournal(unposted.map((id) => ledger.txs[id]));

  // GL reconciliation: what the ledger implies per GL account vs what has been posted.
  const implied = buildJournal(ledger.txs);
  const posted = new Map<string, number>();
  for (const j of journals) if (j.status === "posted") for (const l of j.lines) posted.set(l.code + l.name, (posted.get(l.code + l.name) ?? 0) + l.debit - l.credit);

  async function createAndPush() {
    setCreating(true);
    const j = sim.createJournal(unposted, `Ledger sync · ${unposted.length} transactions`);
    if (target) await sim.pushJournal(j.id);
    setCreating(false);
  }

  const system = (id?: string) => INTEGRATIONS.find((i) => i.id === id)?.name ?? "—";

  return (
    <Tabs defaultValue="journals" className="gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <TabsList>
          <TabsTrigger value="journals">Journal entries</TabsTrigger>
          <TabsTrigger value="unposted">Unposted ({unposted.length})</TabsTrigger>
          <TabsTrigger value="coa">Chart of accounts</TabsTrigger>
        </TabsList>
        <span className="ml-auto text-sm text-muted-foreground">
          {target ? (
            <>Destination: <span className="font-medium text-foreground">{target.def.name}</span> · {target.conn.account} <Status s={target.conn.status === "live" ? "live" : "sandbox"} /></>
          ) : (
            <Button size="sm" variant="outline" onClick={() => go("integrations")}>Connect accounting system</Button>
          )}
        </span>
      </div>

      <TabsContent value="journals">
        <Section title="Journal entries" action={<span className="text-xs text-muted-foreground">{journals.length}</span>}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8 pl-4" />
                <TableHead>Entry</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Source</TableHead>
                <TableHead className="text-right">Ledger txs</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Destination</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pr-4">External ID</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {journals.length === 0 && <Empty cols={9} text="No journal entries" />}
              {journals.map((j) => {
                const isOpen = open === j.id;
                const total = j.lines.reduce((a, l) => a + l.debit, 0);
                return (
                  <Fragment key={j.id}>
                    <TableRow className="cursor-pointer" onClick={() => setOpen(isOpen ? null : j.id)}>
                      <TableCell className="pl-4"><ChevronRight className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} /></TableCell>
                      <TableCell className="font-mono text-xs">{j.id}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{time(j.at)}</TableCell>
                      <TableCell>{j.source}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{j.txIds.length}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{usd(total)}</TableCell>
                      <TableCell className="text-muted-foreground">{j.system ? `${system(j.system)}${j.mode === "mock" ? " (sandbox)" : ""}` : "—"}</TableCell>
                      <TableCell><Status s={j.status} loading={j.status === "pushing"} /></TableCell>
                      <TableCell className="pr-4" onClick={(e) => e.stopPropagation()}>
                        {j.status === "posted" ? (
                          j.url ? (
                            <a href={j.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs hover:underline">{j.externalId} <ExternalLink className="size-3" /></a>
                          ) : (
                            <span className="font-mono text-xs">{j.externalId}</span>
                          )
                        ) : j.status === "pushing" ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <Button size="xs" variant="outline" disabled={!target} onClick={() => sim.pushJournal(j.id)}><Send /> Push</Button>
                        )}
                      </TableCell>
                    </TableRow>
                    {isOpen && (
                      <TableRow className="bg-muted/30 hover:bg-muted/30">
                        <TableCell colSpan={9} className="border-y p-0">
                          <LinesTable lines={j.lines} />
                          <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-xs text-muted-foreground">
                            Ledger transactions
                            {j.txIds.slice(0, 30).map((id) => (
                              <button key={id} className="font-mono text-foreground hover:underline" onClick={() => go("ledger", ledger.txs[id]?.reference ?? "")}>#{id}</button>
                            ))}
                            {j.txIds.length > 30 && <span>+{j.txIds.length - 30}</span>}
                            {j.error && <span className="text-red-600">{j.error}</span>}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </Section>
      </TabsContent>

      <TabsContent value="unposted">
        <Section
          title="Journal preview"
          action={
            <Button size="sm" disabled={!unposted.length || creating} onClick={createAndPush}>
              {creating ? <Loader2 className="animate-spin" /> : <Send />} {target ? `Post to ${target.def.name}` : "Create draft"}
            </Button>
          }
        >
          <LinesTable lines={preview} />
        </Section>
      </TabsContent>

      <TabsContent value="coa">
        <Section title="Chart of accounts" action={<span className="text-xs text-muted-foreground">Ledger-implied vs posted</span>}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Code</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Ledger balance</TableHead>
                <TableHead className="text-right">Posted to GL</TableHead>
                <TableHead className="pr-4 text-right">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {implied.map((l) => {
                const bal = l.debit - l.credit;
                const p = posted.get(l.code + l.name) ?? 0;
                const fmt = (v: number) => (v < 0 ? `${usd(-v)} Cr` : `${usd(v)} Dr`);
                return (
                  <TableRow key={l.code + l.name}>
                    <TableCell className="pl-4 font-mono text-xs">{l.code}</TableCell>
                    <TableCell>{l.name}</TableCell>
                    <TableCell className="text-muted-foreground">{l.type}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{fmt(bal)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{fmt(p)}</TableCell>
                    <TableCell className="pr-4 text-right"><Status s={bal === p ? "in sync" : "unposted"} /></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Section>
      </TabsContent>
    </Tabs>
  );
}
