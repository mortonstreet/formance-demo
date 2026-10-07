"use client";
import type { ClientSim } from "@/components/store";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, Zap } from "lucide-react";
import { toMinor } from "@/lib/ledger";
import { call, USD, USDC, type ReconException, type Sim } from "@/lib/sim";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Addr, Empty, Money, PostingsTable, Section, Status, short, time } from "@/components/shared";
import { Stats } from "./overview";
import { cn } from "@/lib/utils";

const TYPE: Record<ReconException["type"], string> = {
  AMOUNT_MISMATCH: "Amount mismatch",
  MISSING_IN_LEDGER: "Missing in ledger",
  MISSING_AT_PROVIDER: "Missing at provider",
  DUPLICATE_PREVENTED: "Duplicate blocked",
};

type How = Parameters<Sim["resolve"]>[1];
const ACTIONS: Record<How, string> = {
  suspense: "Post to suspense",
  absorb: "Book as processing fee",
  clawback: "Adjust customer balance",
  replay: "Replay webhook",
  revert: "Revert ledger transaction",
};

export function Reconciliation({ sim }: { sim: ClientSim }) {
  const { exceptions, users, ledger } = sim.s;
  const [open, setOpen] = useState<string | null>(null);
  const stats = sim.reconStats();
  const target = users[0];

  const failures = [
    { label: "Short settlement · Stripe $10,000", amount: 10_000, asset: USD, rail: "Stripe", call: call("deposit", target.id, "stripe", USD, 10_000, "skim") },
    { label: "Lost webhook · ACH $5,000", amount: 5_000, asset: USD, rail: "Partner Bank · ACH", call: call("deposit", target.id, "ach", USD, 5_000, "lost") },
    { label: "Duplicate webhook · Stripe $2,500", amount: 2_500, asset: USD, rail: "Stripe", call: call("deposit", target.id, "stripe", USD, 2_500, "dup") },
    { label: "Partial fill · Kraken BTC $5,000", amount: 5_000, asset: USD, rail: "Kraken Pro", call: call("trade", target.id, "BTC", "buy", 5_000, "partial") },
    { label: "Dropped transfer · Base Sepolia 1,000 USDC", amount: 1_000, asset: USDC, rail: "Base Sepolia", call: call("withdraw", target.id, "base-sepolia", USDC, 1_000, "0x3b9e0c5a7f1d2e4b6a8c9d0e1f2a3b4c5d6e7f80", "drop") },
  ];

  const options = (e: ReconException): How[] => {
    if (e.status !== "OPEN") return [];
    if (e.type === "MISSING_IN_LEDGER") return ["replay"];
    if (e.type === "MISSING_AT_PROVIDER") return e.ledgerTxId !== undefined ? ["revert"] : [];
    const isDeposit = e.ledgerTxId !== undefined && ledger.txs[e.ledgerTxId]?.metadata.type === "deposit";
    return isDeposit ? ["absorb", "clawback", "suspense"] : ["suspense"];
  };

  const resolve = (e: ReconException, how: How) =>
    sim.submit([{ customerId: users.find((u) => e.account?.includes(`:${u.id}:`))?.id, op: `Resolve ${e.id} · ${ACTIONS[how]}`, rail: e.providerName, amount: Math.abs(e.expected - e.observed), asset: e.asset, call: call("resolve", e.id, how) }]);

  return (
    <div className="flex flex-col gap-4">
      <Stats
        items={[
          { label: "Provider records", value: stats.total },
          { label: "Matched", value: `${stats.matched}/${stats.total}`, tone: stats.matched === stats.total ? "good" : undefined },
          { label: "Open exceptions", value: stats.open, tone: stats.open ? "bad" : "good" },
          { label: "Duplicates blocked", value: stats.prevented },
        ]}
      />
      <Section
        title="Exceptions"
        action={
          target && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline"><Zap /> Inject failure <ChevronDown /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel className="text-xs text-muted-foreground">Customer: {target.name}</DropdownMenuLabel>
                {failures.map((f) => (
                  <DropdownMenuItem key={f.label} onClick={() => sim.submit([{ customerId: target.id, op: f.label.split(" · ")[0], amount: toMinor(f.amount, f.asset), asset: f.asset, rail: f.rail, call: f.call }])}>
                    {f.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8 pl-4" />
              <TableHead>ID</TableHead>
              <TableHead>Detected</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Provider</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead className="text-right">Ledger</TableHead>
              <TableHead className="text-right">Provider</TableHead>
              <TableHead className="text-right">Difference</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="pr-4 text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {exceptions.length === 0 && <Empty cols={11} text="No exceptions" />}
            {exceptions.map((e) => {
              const isOpen = open === e.id;
              const opts = options(e);
              const tx = e.ledgerTxId !== undefined ? ledger.txs[e.ledgerTxId] : undefined;
              const fix = e.resolutionTxId !== undefined ? ledger.txs[e.resolutionTxId] : undefined;
              const diff = e.expected - e.observed;
              return (
                <Fragment key={e.id}>
                  <TableRow className="cursor-pointer" onClick={() => setOpen(isOpen ? null : e.id)}>
                    <TableCell className="pl-4"><ChevronRight className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-90")} /></TableCell>
                    <TableCell className="font-mono text-xs">{e.id}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{time(e.detectedAt)}</TableCell>
                    <TableCell>{TYPE[e.type]}</TableCell>
                    <TableCell>{e.providerName}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{short(e.ref)}</TableCell>
                    <TableCell className="text-right"><Money v={e.expected} asset={e.asset} /></TableCell>
                    <TableCell className="text-right"><Money v={e.observed} asset={e.asset} /></TableCell>
                    <TableCell className={cn("text-right", diff !== 0 && e.status === "OPEN" && "text-red-600")}><Money v={Math.abs(diff)} asset={e.asset} /></TableCell>
                    <TableCell><Status s={e.status} /></TableCell>
                    <TableCell className="pr-4 text-right" onClick={(ev) => ev.stopPropagation()}>
                      {opts.length > 0 ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="xs" variant="outline">Resolve <ChevronDown /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {opts.map((o) => <DropdownMenuItem key={o} onClick={() => resolve(e, o)}>{ACTIONS[o]}</DropdownMenuItem>)}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <span className="font-mono text-xs text-muted-foreground">{e.resolutionTxId !== undefined ? `tx #${e.resolutionTxId}` : "—"}</span>
                      )}
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell colSpan={11} className="p-0">
                        <div className="grid border-y md:grid-cols-2">
                          <div className="md:border-r">
                            <div className="px-4 pt-3 text-xs font-medium text-muted-foreground">Ledger transaction {tx ? `#${tx.id}` : "—"}</div>
                            {tx ? <PostingsTable postings={tx.postings} /> : <div className="px-4 py-3 text-sm text-muted-foreground">None</div>}
                          </div>
                          <div>
                            <div className="px-4 pt-3 text-xs font-medium text-muted-foreground">Resolution {fix ? `#${fix.id}` : ""}</div>
                            {fix ? <PostingsTable postings={fix.postings} /> : <div className="px-4 py-3 text-sm text-muted-foreground">{e.status === "PREVENTED" ? "Rejected by reference idempotency (CONFLICT)" : "Pending"}</div>}
                            {e.account && <div className="px-4 pb-3 text-xs text-muted-foreground">Account <Addr a={e.account} /></div>}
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
    </div>
  );
}
