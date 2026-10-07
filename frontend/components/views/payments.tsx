"use client";
import type { ClientSim } from "@/components/store";

import { useState } from "react";
import { acct, call, confirmations, INTERCHANGE, USD, type Hold } from "@/lib/sim";
import { formatAmount } from "@/lib/ledger";
import { ConfirmDialog, type ConfirmRequest } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChainRef, Empty, Money, Section, Status, short, time } from "@/components/shared";

export function Payments({ sim }: { sim: ClientSim }) {
  const { holds, records, users, block } = sim.s;
  const name = (uid: string) => users.find((u) => u.id === uid)?.name ?? uid;
  const owner = (account?: string) => users.find((u) => account?.includes(`:${u.id}:`))?.name ?? account?.split(":")[0] ?? "—";
  const transfers = [...records].reverse().filter((r) => !r.order);
  const orders = [...records].reverse().filter((r) => r.order);

  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  function ask(h: Hold, kind: "settle" | "void" | "refund") {
    const ic = h.interchange ?? Math.round(h.amount * INTERCHANGE);
    const postings =
      kind === "settle"
        ? [
            { source: acct.holds(h.userId), destination: acct.visaPayable, amount: h.amount - ic, asset: USD },
            { source: acct.holds(h.userId), destination: acct.interchange, amount: ic, asset: USD },
          ]
        : kind === "void"
          ? [{ source: acct.holds(h.userId), destination: acct.wallet(h.userId), amount: h.amount, asset: USD }]
          : [
              { source: acct.visaPayable, destination: acct.wallet(h.userId), amount: h.amount - ic, asset: USD },
              { source: acct.interchange, destination: acct.wallet(h.userId), amount: ic, asset: USD },
            ];
    const label = { settle: "Settle", void: "Void", refund: "Refund" }[kind];
    setConfirm({
      title: `${label} authorization`,
      action: `${label} ${formatAmount(h.amount, USD)}`,
      destructive: kind !== "settle",
      details: [
        ["Authorization", <span key="a" className="font-mono text-xs">{h.id}</span>],
        ["Customer", name(h.userId)],
        ["Merchant", h.merchant],
        ["Amount", <Money key="m" v={h.amount} asset={USD} />],
        ["Interchange", <Money key="i" v={ic} asset={USD} />],
      ],
      postings,
      run: () => sim.submit([{ customerId: h.userId, op: `${label} · ${h.merchant}`, amount: h.amount, asset: USD, rail: "Visa", call: call(kind, h.id) }]),
    });
  }

  return (
    <Tabs defaultValue="cards" className="gap-4">
      <TabsList>
        <TabsTrigger value="cards">Card authorizations</TabsTrigger>
        <TabsTrigger value="transfers">Provider transfers</TabsTrigger>
        <TabsTrigger value="orders">Exchange orders</TabsTrigger>
      </TabsList>

      <TabsContent value="cards">
        <Section title="Card authorizations" action={<span className="text-xs text-muted-foreground">{holds.filter((h) => h.status === "AUTHORIZED").length} open</span>}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Authorization</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Merchant</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Interchange</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Ledger txs</TableHead>
                <TableHead className="pr-4 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {holds.length === 0 && <Empty cols={8} text="No authorizations" />}
              {holds.map((h) => (
                <TableRow key={h.id}>
                  <TableCell className="pl-4 font-mono text-xs">{short(h.id)}</TableCell>
                  <TableCell>{name(h.userId)}</TableCell>
                  <TableCell>{h.merchant}</TableCell>
                  <TableCell className="text-right"><Money v={h.amount} asset={USD} /></TableCell>
                  <TableCell className="text-right">{h.interchange ? <Money v={h.interchange} asset={USD} /> : "—"}</TableCell>
                  <TableCell><Status s={h.status} /></TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{h.txIds.map((t) => `#${t}`).join(", ")}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <div className="flex justify-end gap-1">
                      {h.status === "AUTHORIZED" && (
                        <>
                          <Button size="xs" variant="outline" onClick={() => ask(h, "settle")}>Settle</Button>
                          <Button size="xs" variant="ghost" onClick={() => ask(h, "void")}>Void</Button>
                        </>
                      )}
                      {h.status === "SETTLED" && (
                        <Button size="xs" variant="ghost" onClick={() => ask(h, "refund")}>Refund</Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      </TabsContent>

      <TabsContent value="transfers">
        <Section title="Provider transfers" action={<span className="font-mono text-xs text-muted-foreground">block {block.toLocaleString()}</span>}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Reference</TableHead>
                <TableHead>Time</TableHead>
                <TableHead>Provider</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Confirmations</TableHead>
                <TableHead className="pr-4">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {transfers.length === 0 && <Empty cols={8} text="No transfers" />}
              {transfers.map((r) => {
                const conf = confirmations(r, block);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="pl-4 font-mono text-xs">
                      <ChainRef r={r} />
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{time(r.at)}</TableCell>
                    <TableCell>{r.providerName}</TableCell>
                    <TableCell className="text-muted-foreground">{r.kind}</TableCell>
                    <TableCell>{owner(r.account)}</TableCell>
                    <TableCell className="text-right"><Money v={r.amount} asset={r.asset} /></TableCell>
                    <TableCell className="font-mono text-xs">{!conf ? "—" : r.status === "dropped" ? "0" : `${conf.n}/${conf.of}`}</TableCell>
                    <TableCell className="pr-4"><Status s={r.status} loading={r.status === "pending"} /></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Section>
      </TabsContent>
      <TabsContent value="orders">
        <Section title="Kraken Pro orders" action={<span className="text-xs text-muted-foreground">Fields synced by the Formance Kraken Pro connector: vol_exec, cost, fee</span>}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Order</TableHead>
                <TableHead>Time</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Pair</TableHead>
                <TableHead>Side</TableHead>
                <TableHead className="text-right">Volume exec / ordered</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Cost</TableHead>
                <TableHead className="text-right">Fee</TableHead>
                <TableHead>Ledger tx</TableHead>
                <TableHead className="pr-4">Recon</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.length === 0 && <Empty cols={11} text="No exchange orders" />}
              {orders.map((r) => {
                const o = r.order!;
                const tx = sim.s.ledger.txs.find((t) => t.reference === r.ref);
                const exc = sim.s.exceptions.find((e) => e.ref === r.ref);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="pl-4 font-mono text-xs">{r.ref}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{time(r.at)}</TableCell>
                    <TableCell>{owner(r.account)}</TableCell>
                    <TableCell className="font-mono text-xs">{o.pair}</TableCell>
                    <TableCell className={o.side === "buy" ? "text-emerald-700" : "text-red-600"}>{o.side}</TableCell>
                    <TableCell className={`text-right font-mono text-xs tabular-nums ${o.volumeExec !== o.volume ? "text-red-600" : ""}`}>
                      {formatAmount(o.volumeExec, o.asset)} / {formatAmount(o.volume, o.asset)}
                    </TableCell>
                    <TableCell className="text-right"><Money v={Math.round(o.price * 100)} asset={USD} /></TableCell>
                    <TableCell className="text-right"><Money v={r.amount} asset={USD} /></TableCell>
                    <TableCell className="text-right"><Money v={o.fee} asset={USD} className="text-muted-foreground" /></TableCell>
                    <TableCell className="font-mono text-xs">{tx ? `#${tx.id} · ${tx.postings.length} legs` : "—"}</TableCell>
                    <TableCell className="pr-4"><Status s={exc ? exc.status.toLowerCase() : "settled"} /></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Section>
      </TabsContent>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </Tabs>
  );
}
