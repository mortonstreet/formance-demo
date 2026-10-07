"use client";
import type { ClientSim } from "@/components/store";

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { code } from "@/lib/ledger";
import { acct, call, USD } from "@/lib/sim";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Field } from "./new-client";
import { cn } from "@/lib/utils";

type Step = { label: string; detail?: string; state: "todo" | "running" | "done" | "failed" };
const COUNTRIES = ["US", "CA", "GB", "DE", "FR", "CH", "MX", "BR", "AR", "IN", "SG", "HK", "AU", "JP", "NG"];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function NewCustomerSheet({ sim, open, onOpenChange, onCreated }: { sim: ClientSim; open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: string) => void }) {
  const [type, setType] = useState<"individual" | "business">("individual");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("US");
  const [fund, setFund] = useState(true);
  const rails = sim.s.providers.filter((p) => p.enabled && p.kind !== "card" && p.kind !== "exchange");
  const [rail, setRail] = useState("ach");
  const assets = sim.provider(rail)?.assets ?? [USD];
  const [asset, setAsset] = useState(USD);
  const effAsset = assets.includes(asset) ? asset : assets[0];
  const [amount, setAmount] = useState("5000");
  const [steps, setSteps] = useState<Step[] | null>(null);

  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) {
      setSteps(null);
      setName("");
      setEmail("");
    }
  };

  async function create() {
    const s: Step[] = [
      { label: type === "business" ? "KYB verification" : "KYC verification", state: "todo" },
      { label: "Ledger account", state: "todo" },
      ...(fund ? [{ label: "Initial funding", state: "todo" } as Step] : []),
    ];
    const set = (i: number, patch: Partial<Step>) => {
      s[i] = { ...s[i], ...patch };
      setSteps([...s]);
    };
    setSteps([...s]);

    set(0, { state: "running" });
    await wait(700);
    set(0, { state: "done", detail: "Verified (sandbox)" });

    set(1, { state: "running" });
    await wait(300);
    const u = await sim.addCustomer(name.trim(), { type, email: email || undefined, country });
    onCreated(u.id);
    set(1, { state: "done", detail: `@${acct.wallet(u.id)}` });

    if (fund) {
      set(2, { state: "running" });
      const n = Number(amount);
      const [row] = await sim.submit([{ customerId: u.id, op: "Deposit", amount: Math.round(n * 10 ** Number(effAsset.split("/")[1])), asset: effAsset, rail: sim.provider(rail).name, call: call("deposit", u.id, rail, effAsset, n) }]);
      set(2, row.status === "posted" ? { state: "done", detail: `tx #${row.txIds[0]}` } : { state: "failed", detail: row.error });
    }
  }

  const finished = steps?.every((x) => x.state === "done" || x.state === "failed");

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent className="w-[420px] sm:max-w-[420px]">
        <SheetHeader>
          <SheetTitle className="text-h2">New customer</SheetTitle>
        </SheetHeader>

        {!steps ? (
          <div className="grid gap-4 px-4">
            <div className="grid grid-cols-2 gap-1 rounded-[6px] bg-muted p-1">
              {(["individual", "business"] as const).map((t) => (
                <button key={t} onClick={() => setType(t)} className={cn("h-8 rounded-[4px] text-sm capitalize", type === t ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}>
                  {t}
                </button>
              ))}
            </div>
            <Field label={type === "business" ? "Legal name" : "Full name"}>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={type === "business" ? "Coinbase" : "Priya Nair"} autoFocus />
            </Field>
            <div className="grid grid-cols-[1fr_96px] gap-3">
              <Field label="Email">
                <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="optional" />
              </Field>
              <Field label="Country">
                <Select value={country} onValueChange={setCountry}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            </div>
            <label className="flex items-center gap-2 pt-2 text-sm font-medium">
              <Checkbox checked={fund} onCheckedChange={(c) => setFund(Boolean(c))} /> Fund account
            </label>
            {fund && (
              <div className="grid grid-cols-[1fr_88px_110px] gap-3">
                <Field label="Rail">
                  <Select value={rail} onValueChange={setRail}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{rails.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label="Asset">
                  <Select value={effAsset} onValueChange={setAsset}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{assets.map((a) => <SelectItem key={a} value={a}>{code(a)}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label="Amount">
                  <Input value={amount} onChange={(e) => setAmount(e.target.value)} className="font-mono" inputMode="decimal" />
                </Field>
              </div>
            )}
          </div>
        ) : (
          <div className="px-4">
            <div className="mb-3 text-sm font-medium">{name}</div>
            <ol className="grid gap-2">
              {steps.map((st, i) => (
                <li key={i} className="flex items-start gap-3 rounded-[6px] border px-3 py-2.5">
                  <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-xs", st.state === "done" && "border-emerald-600 bg-emerald-600 text-white", st.state === "failed" && "border-red-600 bg-red-600 text-white")}>
                    {st.state === "running" ? <Loader2 className="size-3 animate-spin" /> : st.state === "done" ? <Check className="size-3" /> : i + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm">{st.label}</div>
                    {st.detail && <div className="truncate font-mono text-xs text-muted-foreground">{st.detail}</div>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}

        <SheetFooter>
          {!steps ? (
            <Button onClick={create} disabled={!name.trim() || (fund && !(Number(amount) > 0))}>Create customer</Button>
          ) : (
            <Button variant="outline" disabled={!finished} onClick={() => close(false)}>Done</Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
