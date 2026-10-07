"use client";
import type { ClientSim } from "@/components/store";

import { useState } from "react";
import { Loader2, Play, Plus } from "lucide-react";
import { NewCustomerSheet } from "./new-customer";
import { balanceOf, code, toMinor } from "@/lib/ledger";
import { acct, call, CRYPTO_ASSETS, WALLET_ASSETS, USD, type RequestSpec } from "@/lib/sim";
import { formatAmount } from "@/lib/ledger";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Initials, Money, RequestsTable, Section } from "@/components/shared";

const OPS = [
  { id: "deposit", label: "Deposit" },
  { id: "withdraw", label: "Withdraw" },
  { id: "send", label: "Transfer" },
  { id: "convert", label: "Convert" },
  { id: "card", label: "Card authorization" },
  { id: "trade", label: "Trade · Kraken" },
  { id: "fee", label: "Fee" },
] as const;
type Op = (typeof OPS)[number]["id"];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

export function Customers({ sim }: { sim: ClientSim }) {
  const { users, ledger, requests } = sim.s;
  const [selected, setSelected] = useState<string[]>(users[0] ? [users[0].id] : []);
  const [op, setOp] = useState<Op>("deposit");
  const rails = sim.s.providers.filter((p) => p.enabled && p.kind !== "card" && p.kind !== "exchange");
  const [rail, setRail] = useState(rails[0]?.id ?? "stripe");
  const railAssets = sim.provider(rail)?.assets ?? [USD];
  const [asset, setAsset] = useState(USD);
  const [toAsset, setToAsset] = useState("EUR/2");
  const [recipient, setRecipient] = useState(users[1]?.id ?? "");
  const [merchant, setMerchant] = useState("Northwind Coffee");
  const [amount, setAmount] = useState("1000");
  const [onboarding, setOnboarding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [pair, setPair] = useState("BTC/8");

  const usesRail = op === "deposit" || op === "withdraw";
  const assetOptions = usesRail ? railAssets : op === "card" || op === "fee" || op === "trade" ? [USD] : WALLET_ASSETS;
  const effAsset = assetOptions.includes(asset) ? asset : assetOptions[0];
  const n = Number(amount);
  const allSelected = users.length > 0 && selected.length === users.length;

  async function execute() {
    if (!(n > 0) || selected.length === 0) return;
    setBusy(true);
    const railName = usesRail ? sim.provider(rail).name : op === "card" ? "Visa" : op === "trade" ? "Kraken Pro" : "Ledger";
    const specs: RequestSpec[] = selected.map((uid) => {
      const base = { customerId: uid, op: OPS.find((o) => o.id === op)!.label, amount: toMinor(n, effAsset), asset: effAsset, rail: railName };
      switch (op) {
        case "deposit":
          return { ...base, call: call("deposit", uid, rail, effAsset, n) };
        case "withdraw":
          return { ...base, call: call("withdraw", uid, rail, effAsset, n, sim.provider(rail).kind === "chain" ? "0x8f2c41d5e9a0b3c7f6e1d24a9b8c0e3f5a7d2a91" : "ext-bank-4821") };
        case "send":
          return { ...base, op: `Transfer → ${users.find((u) => u.id === recipient)?.name ?? ""}`, call: call("send", uid, recipient, effAsset, n) };
        case "convert":
          return { ...base, op: `Convert → ${code(toAsset)}`, call: call("convert", uid, effAsset, toAsset, n) };
        case "card":
          return { ...base, op: `Card auth · ${merchant}`, call: call("authorize", uid, merchant, n) };
        case "trade":
          return { ...base, op: `${side === "buy" ? "Buy" : "Sell"} ${code(pair)} · Kraken`, amount: toMinor(n, USD), asset: USD, call: call("trade", uid, code(pair), side, n) };
        case "fee":
          return { ...base, call: call("chargeFee", uid, n) };
      }
    });
    await sim.submit(specs);
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <Section
        title="Customers"
        action={
          <Button size="sm" onClick={() => setOnboarding(true)}>
            <Plus /> New customer
          </Button>
        }
      >
        <div className="flex flex-wrap items-end gap-3 border-b bg-muted/30 px-4 py-3">
          <Field label="Operation">
            <Select value={op} onValueChange={(v) => setOp(v as Op)}>
              <SelectTrigger className="w-44 bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>{OPS.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          {usesRail && (
            <Field label="Rail">
              <Select value={rail} onValueChange={setRail}>
                <SelectTrigger className="w-48 bg-background"><SelectValue /></SelectTrigger>
                <SelectContent>{rails.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          )}
          <Field label={op === "convert" ? "From" : "Asset"}>
            <Select value={effAsset} onValueChange={setAsset}>
              <SelectTrigger className="w-28 bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>{assetOptions.map((a) => <SelectItem key={a} value={a}>{code(a)}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          {op === "convert" && (
            <Field label="To">
              <Select value={toAsset} onValueChange={setToAsset}>
                <SelectTrigger className="w-28 bg-background"><SelectValue /></SelectTrigger>
                <SelectContent>{WALLET_ASSETS.filter((a) => a !== effAsset).map((a) => <SelectItem key={a} value={a}>{code(a)}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          )}
          {op === "send" && (
            <Field label="Recipient">
              <Select value={recipient} onValueChange={setRecipient}>
                <SelectTrigger className="w-44 bg-background"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          )}
          {op === "trade" && (
            <>
              <Field label="Side">
                <Select value={side} onValueChange={(v) => setSide(v as "buy" | "sell")}>
                  <SelectTrigger className="w-24 bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="buy">Buy</SelectItem>
                    <SelectItem value="sell">Sell</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Pair">
                <Select value={pair} onValueChange={setPair}>
                  <SelectTrigger className="w-32 bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>{CRYPTO_ASSETS.map((a) => <SelectItem key={a} value={a}>{code(a)}/USD</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            </>
          )}
          {op === "card" && (
            <Field label="Merchant">
              <Input value={merchant} onChange={(e) => setMerchant(e.target.value)} className="w-44 bg-background" />
            </Field>
          )}
          <Field label="Amount">
            <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className="w-32 bg-background font-mono" />
          </Field>
          <Button onClick={execute} disabled={busy || !(n > 0) || selected.length === 0} className="ml-auto">
            {busy ? <Loader2 className="animate-spin" /> : <Play />}
            Execute for {selected.length} {selected.length === 1 ? "customer" : "customers"}
          </Button>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 pl-4">
                <Checkbox checked={allSelected ? true : selected.length ? "indeterminate" : false} onCheckedChange={(c) => setSelected(c ? users.map((u) => u.id) : [])} />
              </TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Account</TableHead>
              {WALLET_ASSETS.map((a) => <TableHead key={a} className="text-right">{code(a)}</TableHead>)}
              <TableHead className="text-right">Crypto</TableHead>
              <TableHead className="pr-4 text-right">Card holds</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => {
              const on = selected.includes(u.id);
              return (
                <TableRow key={u.id} data-state={on ? "selected" : undefined} className="cursor-pointer" onClick={() => setSelected(on ? selected.filter((x) => x !== u.id) : [...selected, u.id])}>
                  <TableCell className="pl-4" onClick={(e) => e.stopPropagation()}>
                    <Checkbox checked={on} onCheckedChange={(c) => setSelected(c ? [...selected, u.id] : selected.filter((x) => x !== u.id))} />
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-2"><Initials name={u.name} /> {u.name}</span>
                  </TableCell>
                  <TableCell className="text-muted-foreground capitalize">{u.type ?? "individual"}{u.country ? ` · ${u.country}` : ""}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{acct.wallet(u.id)}</TableCell>
                  {WALLET_ASSETS.map((a) => <TableCell key={a} className="text-right"><Money v={balanceOf(ledger, acct.wallet(u.id), a)} asset={a} /></TableCell>)}
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {CRYPTO_ASSETS.filter((a) => balanceOf(ledger, acct.wallet(u.id), a) > 0).map((a) => formatAmount(balanceOf(ledger, acct.wallet(u.id), a), a)).join(" · ") || <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="pr-4 text-right"><Money v={balanceOf(ledger, acct.holds(u.id), USD)} asset={USD} className="text-muted-foreground" /></TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Section>

      <NewCustomerSheet sim={sim} open={onboarding} onOpenChange={setOnboarding} onCreated={(id) => setSelected([id])} />

      <Section title="Requests" action={<span className="text-xs text-muted-foreground">{requests.filter((r) => r.status === "pending").length} pending · {requests.length} total</span>}>
        <RequestsTable requests={requests} />
      </Section>
    </div>
  );
}
