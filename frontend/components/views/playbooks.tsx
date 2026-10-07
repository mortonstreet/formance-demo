"use client";
import type { ClientSim } from "@/components/store";

import { Fragment, useState } from "react";
import { ChevronRight, Loader2, Play } from "lucide-react";
import { PLAYBOOKS, type Invariant } from "@/lib/scenarios";
import { LedgerError, code, type Tx } from "@/lib/ledger";
import type { Sim, ScenarioStep } from "@/lib/sim";
import type { View } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Addr, Empty, Money, PostingsTable, Section, Status } from "@/components/shared";
import { cn } from "@/lib/utils";

type Row = { step: ScenarioStep; status: "queued" | "pending" | "posted" | "rejected"; tx?: Tx; error?: string };

export function Playbooks({ sim, go }: { sim: ClientSim; go: (v: View, filter?: string) => void }) {
  const [id, setId] = useState(PLAYBOOKS.find((p) => p.id === sim.s.client.playbookId)?.id ?? PLAYBOOKS[0].id);
  const [before, setBefore] = useState<Record<string, Record<string, number>>>({});
  const pb = PLAYBOOKS.find((p) => p.id === id)!;
  const [amount, setAmount] = useState(String(pb.defaultAmount));
  const [mismatch, setMismatch] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [checks, setChecks] = useState<Invariant[]>([]);
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  function pick(next: string) {
    const p = PLAYBOOKS.find((x) => x.id === next)!;
    setId(next);
    setAmount(String(p.defaultAmount));
    setRows([]);
    setChecks([]);
  }

  async function run() {
    const n = Number(amount);
    if (!(n > 0)) return;
    setRunning(true);
    setChecks([]);
    setBefore(JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(sim.s.ledger.balances).filter(([a]) => a.startsWith(pb.id + ":"))))));
    const steps = pb.steps(n, pb.id);
    const state: Row[] = steps.map((step) => ({ step, status: "queued" }));
    setRows([...state]);
    const runId = Math.random().toString(36).slice(2, 8);
    const lastExternal = steps.map((s, i) => (s.external ? i : -1)).filter((i) => i >= 0).pop();
    for (let i = 0; i < steps.length; i++) {
      state[i].status = "pending";
      setRows([...state]);
      await new Promise((r) => setTimeout(r, 400 + Math.random() * 300));
      try {
        const r = await sim.scenarioStep({ playbookId: pb.id, amount: n, index: i, runId, mismatch: mismatch && i === lastExternal });
        state[i].tx = r.tx;
        if (r.invariants) setChecks(r.invariants);
        state[i].status = "posted";
      } catch (e) {
        state[i].status = "rejected";
        state[i].error = e instanceof LedgerError ? `${e.code}: ${e.message}` : String(e);
        setRows([...state]);
        break;
      }
      setRows([...state]);
    }
    if (state.every((s) => s.status === "posted")) setChecks(pb.invariants?.(sim.s.ledger, pb.id) ?? []);
    sim.emit();
    setRunning(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <Section title="Playbook">
        <div className="flex flex-wrap items-end gap-3 px-4 py-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Account</span>
            <Select value={id} onValueChange={pick} disabled={running}>
              <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PLAYBOOKS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} <span className="text-muted-foreground">· {p.category}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{pb.amountLabel}</span>
            <Input value={amount} onChange={(e) => setAmount(e.target.value)} disabled={running} inputMode="decimal" className="w-36 font-mono" />
          </div>
          <label className="flex h-8 items-center gap-2 text-sm">
            <Checkbox checked={mismatch} onCheckedChange={(c) => setMismatch(Boolean(c))} disabled={running} />
            Provider mismatch
          </label>
          <Button onClick={run} disabled={running} className="ml-auto">
            {running ? <Loader2 className="animate-spin" /> : <Play />} Run
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 border-t px-4 py-2.5 text-xs text-muted-foreground">
          {pb.flow.map((node, i) => (
            <Fragment key={node}>
              <span className={cn("rounded-md border px-2 py-0.5", node === "Ledger" && "border-foreground/20 bg-foreground text-background")}>{node === "Ledger" ? "Formance Ledger" : node}</span>
              {i < pb.flow.length - 1 && <ChevronRight className="size-3" />}
            </Fragment>
          ))}
        </div>
      </Section>

      <Section title="Steps" action={<span className="font-mono text-xs text-muted-foreground">@{pb.id}:*</span>}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8 pl-4" />
              <TableHead className="w-10">#</TableHead>
              <TableHead>Step</TableHead>
              <TableHead>External</TableHead>
              <TableHead className="text-right">Postings</TableHead>
              <TableHead>Assets</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="pr-4">Ledger tx</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <Empty cols={8} text="Not run" />}
            {rows.map((r, i) => (
              <Fragment key={i}>
                <TableRow className={cn("cursor-pointer", r.status === "queued" && "opacity-50")} onClick={() => setOpen(open === i ? null : i)}>
                  <TableCell className="pl-4"><ChevronRight className={cn("size-4 text-muted-foreground transition-transform", open === i && "rotate-90")} /></TableCell>
                  <TableCell className="font-mono text-xs">{i + 1}</TableCell>
                  <TableCell>{r.step.title}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {r.step.external ? (
                      <span className="inline-flex items-center gap-2">{r.step.external.provider} <Money v={r.step.external.amount} asset={r.step.external.asset} className="text-xs" /></span>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{r.step.postings.length}</TableCell>
                  <TableCell className="font-mono text-xs">{Array.from(new Set(r.step.postings.map((p) => code(p.asset)))).join(", ")}</TableCell>
                  <TableCell>{r.status === "queued" ? <span className="text-xs text-muted-foreground">queued</span> : <Status s={r.status} loading={r.status === "pending"} />}</TableCell>
                  <TableCell className="pr-4 font-mono text-xs" onClick={(e) => e.stopPropagation()}>{r.tx ? <button className="hover:underline" onClick={() => go("ledger", `#${r.tx!.id}`)}>#{r.tx.id}</button> : r.error ? <span className="text-red-600">{r.error.split(":")[0]}</span> : "—"}</TableCell>
                </TableRow>
                {open === i && (
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableCell colSpan={8} className="border-y p-0">
                      <PostingsTable postings={r.step.postings} />
                      {r.error && <div className="px-4 pb-3 font-mono text-xs text-red-600">{r.error}</div>}
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </Section>

      {rows.length > 0 && !running && (
        <Section
          title="Account balances"
          action={<button className="text-xs text-muted-foreground hover:underline" onClick={() => go("ledger", `${pb.id}:`)}>Open in ledger →</button>}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Account</TableHead>
                <TableHead>Asset</TableHead>
                <TableHead className="text-right">Before</TableHead>
                <TableHead className="text-right">Change</TableHead>
                <TableHead className="pr-4 text-right">After</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Object.entries(sim.s.ledger.balances)
                .filter(([a]) => a.startsWith(pb.id + ":"))
                .sort(([a], [b]) => a.localeCompare(b))
                .flatMap(([a, bals]) =>
                  Object.entries(bals).map(([asset, v]) => {
                    const prev = before[a]?.[asset] ?? 0;
                    return (
                      <TableRow key={a + asset}>
                        <TableCell className="pl-4"><Addr a={a} /></TableCell>
                        <TableCell className="font-mono text-xs">{asset}</TableCell>
                        <TableCell className="text-right"><Money v={prev} asset={asset} className="text-muted-foreground" /></TableCell>
                        <TableCell className={cn("text-right", v - prev > 0 && "text-emerald-700", v - prev < 0 && "text-red-600")}>
                          {v - prev === 0 ? <span className="text-muted-foreground">—</span> : <>{v - prev > 0 ? "+" : ""}<Money v={v - prev} asset={asset} className="text-inherit" /></>}
                        </TableCell>
                        <TableCell className="pr-4 text-right"><Money v={v} asset={asset} /></TableCell>
                      </TableRow>
                    );
                  })
                )}
            </TableBody>
          </Table>
        </Section>
      )}

      {checks.length > 0 && (
        <Section title="Invariants">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Check</TableHead>
                <TableHead>Values</TableHead>
                <TableHead className="pr-4 text-right">Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {checks.map((c) => (
                <TableRow key={c.label}>
                  <TableCell className="pl-4">{c.label}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{c.detail}</TableCell>
                  <TableCell className="pr-4 text-right"><Status s={c.ok ? "pass" : "fail"} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}
    </div>
  );
}
