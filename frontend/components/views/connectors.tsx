"use client";

import { code } from "@/lib/ledger";
import type { Sim } from "@/lib/sim";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Section } from "@/components/shared";

const KIND: Record<string, string> = { psp: "Payment processor", bank: "Bank", chain: "Blockchain (testnet)", card: "Card network" };

export function Connectors({ sim }: { sim: Sim }) {
  const { providers, records, exceptions } = sim.s;
  return (
    <Section title="Connectors" action={<span className="text-xs text-muted-foreground">{providers.filter((p) => p.enabled).length} active</span>}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Provider</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Assets</TableHead>
            <TableHead className="text-right">Records</TableHead>
            <TableHead className="text-right">Open exceptions</TableHead>
            <TableHead className="pr-4 text-right">Enabled</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {providers.map((p) => {
            const n = records.filter((r) => r.providerId === p.id).length;
            const open = exceptions.filter((e) => e.providerId === p.id && e.status === "OPEN").length;
            return (
              <TableRow key={p.id}>
                <TableCell className="pl-4 font-medium">{p.name}</TableCell>
                <TableCell className="text-muted-foreground">{KIND[p.kind]}</TableCell>
                <TableCell>
                  <div className="flex gap-1">{p.assets.map((a) => <Badge key={a} variant="outline" className="font-mono">{code(a)}</Badge>)}</div>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">{n}</TableCell>
                <TableCell className={`text-right font-mono tabular-nums ${open ? "text-red-600" : ""}`}>{open}</TableCell>
                <TableCell className="pr-4 text-right">
                  <Switch
                    checked={p.enabled}
                    disabled={p.enabled && n > 0}
                    onCheckedChange={(c) => {
                      if (c) sim.enableProvider(p.id);
                      else { p.enabled = false; sim.emit(); }
                    }}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Section>
  );
}
