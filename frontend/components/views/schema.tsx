"use client";

import { Fragment, useState } from "react";
import { ChevronRight, Play } from "lucide-react";
import type { ClientSim } from "@/components/store";
import { chartOfAccounts, patternStats, QUERIES, TEMPLATES, type QueryResult } from "@/lib/schema";
import { formatAmount } from "@/lib/ledger";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Section } from "@/components/shared";
import { cn } from "@/lib/utils";

const ROLE_TONE: Record<string, string> = {
  "customer funds": "bg-sky-50 text-sky-700 border-sky-200",
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  platform: "bg-muted text-foreground",
  revenue: "bg-emerald-50 text-emerald-700 border-emerald-200",
  expense: "bg-red-50 text-red-700 border-red-200",
  "in transit": "bg-amber-50 text-amber-700 border-amber-200",
  exchange: "bg-violet-50 text-violet-700 border-violet-200",
  network: "bg-muted text-foreground",
  payroll: "bg-sky-50 text-sky-700 border-sky-200",
  workflow: "bg-muted text-foreground",
  external: "bg-amber-50 text-amber-800 border-amber-200",
};

/** Formance-Studio-style schema: chart of accounts, transaction templates, queries; all live. */
export function Schema({ sim, onOpenTx }: { sim: ClientSim; onOpenTx: (txId: number) => void }) {
  const s = sim.s;
  const [openTpl, setOpenTpl] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, QueryResult>>({});
  const coa = chartOfAccounts(s);
  const uses = (id: string) => s.ledger.txs.filter((t) => t.metadata.type === id);

  return (
    <div className="flex flex-col gap-4">
      <Section title="Chart of accounts" action={<span className="text-xs text-muted-foreground">{coa.length} account patterns · accounts are created on first use</span>}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Pattern</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Holds</TableHead>
              <TableHead className="text-right">Accounts</TableHead>
              <TableHead className="pr-4 text-right">Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {coa.map((pat) => {
              const st = patternStats(s.ledger, pat);
              return (
                <TableRow key={pat.pattern} className={cn(st.count === 0 && "opacity-50")}>
                  <TableCell className="pl-4 font-mono text-xs">@{pat.pattern}</TableCell>
                  <TableCell><span className={cn("rounded-[16px] border px-2 py-0.5 text-[11px]", ROLE_TONE[pat.role])}>{pat.role}</span></TableCell>
                  <TableCell className="min-w-[300px] whitespace-normal text-muted-foreground">{pat.description}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{st.count}</TableCell>
                  <TableCell className="max-w-[320px] pr-4 text-right font-mono text-xs whitespace-normal tabular-nums">
                    {st.totals.length ? st.totals.map(([a, v]) => formatAmount(v, a)).join(" · ") : "—"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Section>

      <Section title="Transaction templates" action={<span className="text-xs text-muted-foreground">{TEMPLATES.length} parameterized Numscript programs · one per business event</span>}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8 pl-4" />
              <TableHead>Template</TableHead>
              <TableHead>Business event</TableHead>
              <TableHead>Parameters</TableHead>
              <TableHead className="pr-4 text-right">Executions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {TEMPLATES.map((t) => {
              const used = uses(t.id);
              const isOpen = openTpl === t.id;
              return (
                <Fragment key={t.id}>
                  <TableRow className="cursor-pointer" onClick={() => setOpenTpl(isOpen ? null : t.id)}>
                    <TableCell className="pl-4"><ChevronRight className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} /></TableCell>
                    <TableCell>
                      <span className="font-medium">{t.name}</span>
                      {t.unhappy && <span className="ml-2 rounded-[4px] border border-amber-200 bg-amber-50 px-1.5 text-[11px] text-amber-700">unhappy path</span>}
                    </TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">{t.event}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{t.vars.map(([n]) => `$${n}`).join(" ")}</TableCell>
                    <TableCell className="pr-4 text-right font-mono tabular-nums">{used.length}</TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell colSpan={5} className="border-y p-0">
                        <div className="grid gap-4 p-4 lg:grid-cols-[1fr_300px]">
                          <pre className="max-h-80 overflow-auto rounded-[8px] border bg-background p-3 font-mono text-[11px] leading-relaxed">{t.script}</pre>
                          <div className="text-xs">
                            <div className="mb-1.5 text-muted-foreground">Recent executions</div>
                            {used.length === 0 && <div className="text-muted-foreground">Not executed yet in this workspace</div>}
                            <div className="grid gap-1">
                              {used.slice(-8).reverse().map((tx) => (
                                <button key={tx.id} onClick={() => onOpenTx(tx.id)} className="flex items-center justify-between rounded-[6px] border bg-background px-2 py-1.5 text-left hover:bg-muted">
                                  <span className="font-mono">#{tx.id}</span>
                                  <span className="truncate px-2 text-muted-foreground">{tx.metadata.customer ?? tx.metadata.merchant ?? tx.metadata.employer ?? ""}</span>
                                  <span className="font-mono">{formatAmount(tx.postings[0].amount, tx.postings[0].asset)}</span>
                                </button>
                              ))}
                            </div>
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
      </Section>

      <Section title="Queries" action={<span className="text-xs text-muted-foreground">Saved questions finance and ops ask the ledger every day</span>}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Query</TableHead>
              <TableHead>Question</TableHead>
              <TableHead>For</TableHead>
              <TableHead className="pr-4 text-right">Run</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {QUERIES.map((q) => {
              const res = results[q.id];
              return (
                <Fragment key={q.id}>
                  <TableRow>
                    <TableCell className="pl-4 font-medium">{q.name}</TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">{q.question}</TableCell>
                    <TableCell className="text-muted-foreground">{q.audience}</TableCell>
                    <TableCell className="pr-4 text-right">
                      <Button size="xs" variant="outline" onClick={() => setResults((r) => ({ ...r, [q.id]: q.run(sim.s) }))}>
                        <Play /> Run
                      </Button>
                    </TableCell>
                  </TableRow>
                  {res && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell colSpan={4} className="border-y p-0">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              {res.columns.map((c, i) => <TableHead key={c} className={cn(i === 0 ? "pl-4" : "text-right", i === res.columns.length - 1 && "pr-4")}>{c}</TableHead>)}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {res.rows.map((row, i) => (
                              <TableRow key={i}>
                                {row.map((v, j) => <TableCell key={j} className={cn("font-mono text-xs", j === 0 ? "pl-4" : "text-right", j === row.length - 1 && "pr-4")}>{v}</TableCell>)}
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                        {res.note && <div className="px-4 py-2 text-xs text-muted-foreground">{res.note}</div>}
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}
