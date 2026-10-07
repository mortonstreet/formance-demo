"use client";
import type { ClientSim } from "@/components/store";

import { Fragment, useState } from "react";
import { ChevronRight, ExternalLink, Loader2, Play, RefreshCw } from "lucide-react";
import { formatAmount } from "@/lib/ledger";
import { INTEGRATIONS } from "@/lib/clients";
import { PAYROLL_FEE, USD, type Sim } from "@/lib/sim";
import type { View } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Empty, Initials, Money, Section, Status, short, time } from "@/components/shared";
import { LinesTable } from "./accounting";
import { cn } from "@/lib/utils";

function period() {
  const d = new Date();
  const start = new Date(d.getFullYear(), d.getMonth(), 1);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const f = (x: Date) => x.toISOString().slice(0, 10);
  return `${f(start)} – ${f(end)}`;
}

export function Payroll({ sim, go }: { sim: ClientSim; go: (v: View, filter?: string) => void }) {
  const { employers, payrollRuns, records, journals, block } = sim.s;
  const source = sim.connected("payroll");
  const gl = sim.connected("accounting");
  const [employerId, setEmployerId] = useState(employers[0]?.id ?? "");
  const [pp, setPp] = useState(period());
  const [syncing, setSyncing] = useState(false);
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const employer = employers.find((e) => e.id === employerId) ?? employers[0];

  if (!source) {
    return (
      <Section title="Payroll">
        <div className="flex items-center justify-between gap-4 px-4 py-6">
          <span className="text-muted-foreground">No payroll system connected for {sim.s.client.name}.</span>
          <Button onClick={() => go("integrations")}>Connect payroll system</Button>
        </div>
      </Section>
    );
  }

  const gross = employer ? employer.employees.reduce((a, e) => a + e.gross, 0) : 0;

  async function sync() {
    setSyncing(true);
    await new Promise((r) => setTimeout(r, 700));
    sim.syncDirectory(employer.id);
    setSyncing(false);
  }

  async function run() {
    setRunning(true);
    const r = await sim.runPayroll(employer.id, pp);
    if (r) setOpen(r.id);
    setRunning(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <Section
        title="Payroll run"
        action={
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            {source.def.name} <Status s={source.conn.status === "live" ? "live" : "sandbox"} />
            <span>→ Formance →</span>
            {gl ? <>{gl.def.name} <Status s={gl.conn.status === "live" ? "live" : "sandbox"} /></> : <button className="underline" onClick={() => go("integrations")}>connect accounting</button>}
          </span>
        }
      >
        <div className="flex flex-wrap items-end gap-3 border-b bg-muted/30 px-4 py-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Employer</span>
            <Select value={employer?.id} onValueChange={setEmployerId}>
              <SelectTrigger className="w-52 bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>{employers.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Pay period</span>
            <Input value={pp} onChange={(e) => setPp(e.target.value)} className="w-56 bg-background font-mono text-xs" />
          </div>
          <Button variant="outline" onClick={sync} disabled={syncing || running}>
            {syncing ? <Loader2 className="animate-spin" /> : <RefreshCw />} Sync from {source.def.name}
          </Button>
          <div className="ml-auto flex items-end gap-4">
            <div className="text-right">
              <div className="text-xs text-muted-foreground">Gross · fee {PAYROLL_FEE * 100}%</div>
              <div className="font-mono text-sm tabular-nums">${gross.toLocaleString("en-US", { minimumFractionDigits: 2 })} · ${(gross * PAYROLL_FEE).toLocaleString("en-US", { minimumFractionDigits: 2 })}</div>
            </div>
            <Button onClick={run} disabled={running || syncing || !employer?.employees.length}>
              {running ? <Loader2 className="animate-spin" /> : <Play />} Run payroll
            </Button>
          </div>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Employee</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Country</TableHead>
              <TableHead>Payout</TableHead>
              <TableHead>Destination</TableHead>
              <TableHead className="pr-4 text-right">Gross</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {syncing
              ? employer.employees.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell colSpan={6} className="pl-4"><div className="h-4 w-full animate-pulse rounded bg-muted" /></TableCell>
                  </TableRow>
                ))
              : employer?.employees.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="pl-4"><span className="flex items-center gap-2"><Initials name={e.name} /> {e.name}</span></TableCell>
                    <TableCell className="text-muted-foreground">{e.role}</TableCell>
                    <TableCell className="text-muted-foreground">{e.country}</TableCell>
                    <TableCell>
                      <Select
                        value={e.payout}
                        onValueChange={(v) => {
                          void sim.setEmployeePayout(employer.id, e.id, v as "USDC" | "USD");
                        }}
                      >
                        <SelectTrigger size="sm" className="w-48"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="USDC">USDC · Base Sepolia</SelectItem>
                          <SelectItem value="USD">USD · ACH</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{e.payout === "USDC" ? short(e.wallet) : "ACH ••" + e.id.slice(-3)}</TableCell>
                    <TableCell className="pr-4 text-right font-mono tabular-nums">${e.gross.toLocaleString("en-US", { minimumFractionDigits: 2 })}</TableCell>
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </Section>

      <Section title="Runs" action={<span className="font-mono text-xs text-muted-foreground">block {block.toLocaleString()}</span>}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8 pl-4" />
              <TableHead>Run</TableHead>
              <TableHead>Time</TableHead>
              <TableHead>Employer</TableHead>
              <TableHead>Source</TableHead>
              <TableHead className="text-right">Gross</TableHead>
              <TableHead className="text-right">Payouts</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="pr-4">Journal</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payrollRuns.length === 0 && <Empty cols={9} text="No payroll runs" />}
            {payrollRuns.map((run) => {
              const recs = run.lines.map((l) => records.find((r) => r.ref === l.ref));
              const done = recs.filter((r) => r && r.status !== "pending").length;
              const j = journals.find((x) => x.id === run.journalId);
              const isOpen = open === run.id;
              return (
                <Fragment key={run.id}>
                  <TableRow className="cursor-pointer" onClick={() => setOpen(isOpen ? null : run.id)}>
                    <TableCell className="pl-4"><ChevronRight className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} /></TableCell>
                    <TableCell className="font-mono text-xs">{run.id}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{time(run.at)}</TableCell>
                    <TableCell>{run.employer}</TableCell>
                    <TableCell className="text-muted-foreground">{run.provider}</TableCell>
                    <TableCell className="text-right"><Money v={run.gross} asset={USD} /></TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">{done}/{run.lines.length}</TableCell>
                    <TableCell><Status s={run.status} loading={run.status === "running" || run.status === "paying"} /></TableCell>
                    <TableCell className="pr-4">
                      {j ? (
                        <span className="flex items-center gap-2">
                          <Status s={j.status} loading={j.status === "pushing"} />
                          {j.url ? (
                            <a href={j.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 font-mono text-xs hover:underline">{j.externalId} <ExternalLink className="size-3" /></a>
                          ) : (
                            <span className="font-mono text-xs text-muted-foreground">{j.externalId ?? j.id}</span>
                          )}
                        </span>
                      ) : run.error ? (
                        <span className="font-mono text-xs text-red-600">{run.error.split(":")[0]}</span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell colSpan={9} className="border-y p-0">
                        <div className="flex flex-col">
                          <div className="border-b">
                            <div className="flex items-center justify-between px-4 pt-3 text-xs font-medium text-muted-foreground">
                              Payouts
                              <button className="font-normal hover:underline" onClick={() => go("ledger", run.id)}>View {run.txIds.length} ledger transactions →</button>
                            </div>
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="pl-4">Employee</TableHead>
                                  <TableHead>Rail</TableHead>
                                  <TableHead>Reference</TableHead>
                                  <TableHead className="text-right">Amount</TableHead>
                                  <TableHead className="pr-4">Status</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {run.lines.map((l, i) => {
                                  const r = recs[i];
                                  const conf = r?.chain ? (r.chain.live ? r.chain.confirmations ?? 0 : Math.min(3, Math.max(0, block - r.chain.block + 1))) : null;
                                  return (
                                    <TableRow key={l.employeeId}>
                                      <TableCell className="pl-4">{l.name}</TableCell>
                                      <TableCell className="text-muted-foreground">{l.payout === "USDC" ? "Base Sepolia" : "ACH"}</TableCell>
                                      <TableCell className="font-mono text-xs text-muted-foreground">
                                        {r?.chain?.url ? <a href={r.chain.url} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">{short(l.ref)} ↗</a> : short(l.ref)}
                                      </TableCell>
                                      <TableCell className="text-right"><Money v={l.amount} asset={l.asset} /></TableCell>
                                      <TableCell className="pr-4">
                                        {r ? (
                                          <span className="flex items-center gap-2">
                                            <Status s={r.status} loading={r.status === "pending"} />
                                            {conf !== null && r.status === "pending" && <span className="font-mono text-xs text-muted-foreground">{r.chain?.live ? `${conf} conf` : `${conf}/3`}</span>}
                                          </span>
                                        ) : (
                                          <span className="text-xs text-muted-foreground">queued</span>
                                        )}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </div>
                          <div>
                            <div className="px-4 pt-3 text-xs font-medium text-muted-foreground">
                              {j ? `${j.id} → ${INTEGRATIONS.find((i) => i.id === j.system)?.name ?? "draft"}` : "Journal"}
                            </div>
                            {j ? <LinesTable lines={j.lines} /> : <div className="px-4 py-3 text-sm text-muted-foreground">Pending</div>}
                          </div>
                        </div>
                        <details className="border-t px-4 py-2.5">
                          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">{run.provider} payload</summary>
                          <pre className="mt-2 max-h-72 overflow-auto rounded-[6px] border bg-background p-3 font-mono text-[11px] leading-relaxed">{JSON.stringify(run.payload, null, 2)}</pre>
                        </details>
                        <div className="border-t px-4 py-2 text-xs text-muted-foreground">
                          Fee {formatAmount(run.fee, USD)} · {run.period}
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
    </div>
  );
}
