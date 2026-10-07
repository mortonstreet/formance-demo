"use client";

import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, Send, Zap } from "lucide-react";
import type { ClientSim } from "@/components/store";
import type { View } from "@/components/app-shell";
import { toMinor } from "@/lib/ledger";
import { call, USDC } from "@/lib/sim";
import { tieOut, type TieStatus } from "@/lib/tieout";
import { INTEGRATIONS } from "@/lib/clients";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Empty, Money, PostingsTable, Section, Status, short, time } from "@/components/shared";
import { Stats } from "./overview";
import { cn } from "@/lib/utils";

const TONE: Record<TieStatus, string> = { matched: "settled", "in flight": "pending", unposted: "unposted", break: "open" };

export function TieOut({ sim, go }: { sim: ClientSim; go: (v: View, filter?: string) => void }) {
  const [onlyChain, setOnlyChain] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const all = useMemo(() => tieOut(sim.s), [sim.s]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = onlyChain ? all.filter((r) => r.record.chain) : all;
  const count = (s: TieStatus) => rows.filter((r) => r.status === s).length;
  const gl = sim.connected("accounting");
  const live = rows.some((r) => r.record.chain?.live);
  const target = sim.s.users[0];

  async function postGl() {
    setPosting(true);
    await sim.journalCreate(true).catch(() => undefined);
    setPosting(false);
  }

  const inject = (label: string, amount: number, args: unknown[], method: "deposit" | "withdraw") =>
    sim.submit([{ customerId: target.id, op: label, amount: toMinor(amount, USDC), asset: USDC, rail: "Base Sepolia", call: call(method, ...args) }]);

  return (
    <div className="flex flex-col gap-4">
      <Stats
        items={[
          { label: "Matched", value: count("matched"), tone: "good" },
          { label: "In flight", value: count("in flight") },
          { label: "Not in GL", value: count("unposted") },
          { label: "Breaks", value: count("break"), tone: count("break") ? "bad" : "good" },
        ]}
      />
      <Section
        title="Ledger ↔ chain ↔ books"
        action={
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{live ? "Base Sepolia · live" : "Base Sepolia · simulated"}</span>
            <div className="flex rounded-[6px] bg-muted p-0.5 text-xs">
              {[true, false].map((v) => (
                <button key={String(v)} onClick={() => setOnlyChain(v)} className={cn("rounded-[4px] px-2 py-1", onlyChain === v ? "bg-background shadow-sm" : "text-muted-foreground")}>
                  {v ? "On-chain" : "All rails"}
                </button>
              ))}
            </div>
            {target && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline"><Zap /> Inject break <ChevronDown /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  <DropdownMenuLabel className="text-xs text-muted-foreground">{target.name} · Base Sepolia</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => inject("USDC deposit (short on-chain)", 1_000, [target.id, "base-sepolia", USDC, 1_000, "skim"], "deposit")}>Chain settles 1.5% short</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => inject("USDC deposit (event lost)", 750, [target.id, "base-sepolia", USDC, 750, "lost"], "deposit")}>On-chain deposit never recorded</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => inject("USDC withdrawal (dropped)", 500, [target.id, "base-sepolia", USDC, 500, "0x3b9e0c5a7f1d2e4b6a8c9d0e1f2a3b4c5d6e7f80", "drop"], "withdraw")}>Withdrawal never lands</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button size="sm" onClick={postGl} disabled={posting || !gl || !sim.unpostedTxIds().length}>
              <Send /> Post to {gl ? INTEGRATIONS.find((i) => i.id === gl.def.id)?.name : "GL"}
            </Button>
          </div>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8 pl-4" />
              <TableHead>Time</TableHead>
              <TableHead>Movement</TableHead>
              <TableHead>Ledger</TableHead>
              <TableHead className="text-right">Ledger amount</TableHead>
              <TableHead>{onlyChain ? "Chain tx" : "Rail reference"}</TableHead>
              <TableHead className="text-right">{onlyChain ? "On-chain amount" : "Rail amount"}</TableHead>
              <TableHead>General ledger</TableHead>
              <TableHead className="pr-4">Tie-out</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <Empty cols={9} text="No external movements yet" />}
            {rows.slice(0, 150).map((row) => {
              const r = row.record;
              const isOpen = open === r.id;
              const diff = row.expected !== undefined && row.expected !== row.observed;
              return (
                <Fragment key={r.id}>
                  <TableRow className={cn("cursor-pointer", row.status === "break" && "bg-red-50/40")} onClick={() => setOpen(isOpen ? null : r.id)}>
                    <TableCell className="pl-4"><ChevronRight className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} /></TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{time(r.at)}</TableCell>
                    <TableCell>
                      <div className="leading-tight">{r.kind === "pay-in" ? "In" : r.kind === "payout" ? "Out" : r.kind} · {r.providerName}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs" onClick={(e) => e.stopPropagation()}>
                      {row.tx ? <button className="hover:underline" onClick={() => go("ledger", `#${row.tx!.id}`)}>#{row.tx.id}</button> : <span className="text-red-600">missing</span>}
                      {row.settleTx && <span className="text-muted-foreground"> → #{row.settleTx.id}</span>}
                    </TableCell>
                    <TableCell className="text-right">{row.expected !== undefined ? <Money v={row.expected} asset={r.asset} /> : "—"}</TableCell>
                    <TableCell className="font-mono text-xs" onClick={(e) => e.stopPropagation()}>
                      {r.chain?.url ? (
                        <a href={r.chain.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-700 hover:underline">{short(r.ref)} <ExternalLink className="size-3" /></a>
                      ) : (
                        <span className="text-muted-foreground">{short(r.ref)}</span>
                      )}
                      {row.conf && <span className="ml-1.5 text-muted-foreground">{r.status === "dropped" ? "dropped" : `${row.conf.n}/${row.conf.of}`}</span>}
                    </TableCell>
                    <TableCell className={cn("text-right", diff && "text-red-600")}><Money v={row.observed} asset={r.asset} className={diff ? "text-red-600" : ""} /></TableCell>
                    <TableCell className="text-xs">
                      {row.journal ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="font-mono">{row.journal.id}</span>
                          {row.journal.url ? (
                            <a href={row.journal.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="font-mono text-sky-700 hover:underline">{row.journal.externalId} ↗</a>
                          ) : (
                            row.journal.externalId && <span className="font-mono text-muted-foreground">{row.journal.externalId}</span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="pr-4"><span title={row.reason}><Status s={TONE[row.status]} loading={row.status === "in flight"} /></span></TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell colSpan={9} className="border-y p-0">
                        <div className="grid gap-x-6 gap-y-1.5 px-4 py-3 text-sm md:grid-cols-[140px_1fr]">
                          <span className="text-muted-foreground">Result</span>
                          <span className="font-medium">{row.reason}</span>
                          <span className="text-muted-foreground">Rail reference</span>
                          <span className="font-mono text-xs break-all">{r.ref}</span>
                          {r.chain && (
                            <>
                              <span className="text-muted-foreground">Chain</span>
                              <span className="font-mono text-xs">
                                {r.chain.network} · {r.chain.live ? `block ${r.chain.block || "pending"}` : "simulated"} {r.chain.to && `· to ${short(r.chain.to)}`}
                              </span>
                            </>
                          )}
                          <span className="text-muted-foreground">Ledger account</span>
                          <span className="font-mono text-xs">{r.account ? `@${r.account}` : "—"}</span>
                          <span className="text-muted-foreground">Journal</span>
                          <span className="text-xs">{row.journal ? `${row.journal.id} · ${row.journal.status} · ${row.journal.source}` : "Not posted"}</span>
                        </div>
                        {row.tx && <PostingsTable postings={[...row.tx.postings, ...(row.settleTx?.postings ?? [])]} />}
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
