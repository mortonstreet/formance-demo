"use client";
import type { ClientSim } from "@/components/store";

import { code, trialBalance } from "@/lib/ledger";
import { toUsdCents, usd } from "@/lib/accounting";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money, RequestsTable, Section, TxTable } from "@/components/shared";
import { cn } from "@/lib/utils";

type StatItem = { label: string; value: React.ReactNode; tone?: "good" | "bad" };

export function Stats({ items }: { items: StatItem[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((s) => (
        <Card key={s.label} className="gap-1 px-4 py-3">
          <span className="text-xs text-muted-foreground">{s.label}</span>
          <span className={cn("font-mono text-xl font-semibold tabular-nums", s.tone === "good" && "text-emerald-600", s.tone === "bad" && "text-red-600")}>{s.value}</span>
        </Card>
      ))}
    </div>
  );
}

export function Overview({ sim }: { sim: ClientSim }) {
  const { ledger, requests } = sim.s;
  const tb = trialBalance(ledger);
  const balanced = Object.values(tb).every((v) => v === 0);
  const stats = sim.reconStats();

  // Activity over the last 5 minutes, from the request log.
  const since = Date.now() - 5 * 60_000;
  const recent = requests.filter((r) => r.status !== "pending" && new Date(r.at).getTime() >= since);
  const posted = recent.filter((r) => r.status === "posted");
  const volume = posted.reduce((a, r) => a + (r.amount && r.asset ? toUsdCents(r.amount, r.asset) : 0), 0);
  const avgMs = posted.length ? Math.round(posted.reduce((a, r) => a + (r.ms ?? 0), 0) / posted.length) : 0;
  const rejected = recent.length - posted.length;

  // Per asset: customer liabilities, platform-owned, in-flight, and total external inflow (@world).
  const assets = Object.keys(tb);
  const rows = assets.map((asset) => {
    let customers = 0, platform = 0, inflight = 0, other = 0;
    for (const [a, b] of Object.entries(ledger.balances)) {
      const v = b[asset] ?? 0;
      if (a === "world") continue;
      if (a.startsWith("users:")) customers += v;
      else if (a.includes(":in-flight")) inflight += v;
      else if (a.startsWith("platform:")) platform += v;
      else other += v;
    }
    return { asset, customers, platform, inflight, other, world: -(ledger.balances.world?.[asset] ?? 0) };
  });

  return (
    <div className="flex flex-col gap-4">
      <Stats
        items={[
          { label: "Transactions", value: ledger.txs.length },
          { label: "Accounts", value: Object.keys(ledger.balances).length },
          { label: "Trial balance", value: balanced ? "Σ = 0" : "Unbalanced", tone: balanced ? "good" : "bad" },
          { label: "Reconciliation", value: `${stats.matched}/${stats.total}`, tone: stats.open ? "bad" : "good" },
        ]}
      />
      <Section title="Last 5 minutes" action={<span className="text-xs text-muted-foreground">{(recent.length / 5).toFixed(1)} requests / min</span>}>
        <div className="grid grid-cols-2 divide-x lg:grid-cols-4">
          {[
            ["Requests", String(recent.length)],
            ["Volume (USD equiv.)", usd(volume)],
            ["Avg ledger latency", `${avgMs} ms`],
            ["Rejected", `${rejected}${recent.length ? ` (${Math.round((rejected / recent.length) * 100)}%)` : ""}`],
          ].map(([k, v]) => (
            <div key={k} className="px-4 py-3">
              <div className="text-xs text-muted-foreground">{k}</div>
              <div className="font-mono text-base tabular-nums">{v}</div>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Balances by asset">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Asset</TableHead>
              <TableHead className="text-right">Customers</TableHead>
              <TableHead className="text-right">Platform</TableHead>
              <TableHead className="text-right">In flight</TableHead>
              <TableHead className="text-right">Workflow accounts</TableHead>
              <TableHead className="pr-4 text-right">External (@world)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.asset}>
                <TableCell className="pl-4 font-mono text-xs">{code(r.asset)}</TableCell>
                <TableCell className="text-right"><Money v={r.customers} asset={r.asset} /></TableCell>
                <TableCell className="text-right"><Money v={r.platform} asset={r.asset} /></TableCell>
                <TableCell className="text-right"><Money v={r.inflight} asset={r.asset} /></TableCell>
                <TableCell className="text-right"><Money v={r.other} asset={r.asset} /></TableCell>
                <TableCell className="pr-4 text-right"><Money v={r.world} asset={r.asset} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
      <div className="flex flex-col gap-4">
        <Section title="Recent requests">
          <RequestsTable requests={requests} limit={8} />
        </Section>
        <Section title="Recent transactions">
          <TxTable txs={[...ledger.txs].reverse().slice(0, 8)} compact state={sim.s} />
        </Section>
      </div>
    </div>
  );
}
