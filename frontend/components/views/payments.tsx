"use client";

import { Sim, USD } from "@/lib/sim";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Empty, Money, Section, Status, short, time } from "@/components/shared";

export function Payments({ sim }: { sim: Sim }) {
  const { holds, records, users, block } = sim.s;
  const name = (uid: string) => users.find((u) => u.id === uid)?.name ?? uid;
  const owner = (account?: string) => users.find((u) => account?.includes(`:${u.id}:`))?.name ?? account?.split(":")[0] ?? "—";
  const transfers = [...records].reverse();

  const act = (uid: string, op: string, amount: number, run: () => Promise<unknown>) =>
    sim.submit([{ customerId: uid, op, amount, asset: USD, rail: "Visa", run }]);

  return (
    <Tabs defaultValue="cards" className="gap-4">
      <TabsList>
        <TabsTrigger value="cards">Card authorizations</TabsTrigger>
        <TabsTrigger value="transfers">Provider transfers</TabsTrigger>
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
                          <Button size="xs" variant="outline" onClick={() => act(h.userId, `Settle · ${h.merchant}`, h.amount, () => sim.settle(h.id))}>Settle</Button>
                          <Button size="xs" variant="ghost" onClick={() => act(h.userId, `Void · ${h.merchant}`, h.amount, () => sim.void(h.id))}>Void</Button>
                        </>
                      )}
                      {h.status === "SETTLED" && (
                        <Button size="xs" variant="ghost" onClick={() => act(h.userId, `Refund · ${h.merchant}`, h.amount, () => sim.refund(h.id))}>Refund</Button>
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
                const conf = r.chain ? Math.max(0, block - r.chain.block + 1) : null;
                return (
                  <TableRow key={r.id}>
                    <TableCell className="pl-4 font-mono text-xs">{short(r.ref)}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{time(r.at)}</TableCell>
                    <TableCell>{r.providerName}</TableCell>
                    <TableCell className="text-muted-foreground">{r.kind}</TableCell>
                    <TableCell>{owner(r.account)}</TableCell>
                    <TableCell className="text-right"><Money v={r.amount} asset={r.asset} /></TableCell>
                    <TableCell className="font-mono text-xs">{conf === null ? "—" : r.status === "pending" ? `${Math.min(conf, 3)}/3` : r.status === "dropped" ? "0" : "3/3"}</TableCell>
                    <TableCell className="pr-4"><Status s={r.status} loading={r.status === "pending"} /></TableCell>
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
