"use client";

import { useState } from "react";
import { INTEGRATIONS } from "@/lib/clients";
import { PLAYBOOKS } from "@/lib/scenarios";
import type { NewClient } from "@/components/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

export function NewClientSheet({ open, onOpenChange, onCreate }: { open: boolean; onOpenChange: (o: boolean) => void; onCreate: (c: NewClient) => void }) {
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("toku");
  const [payroll, setPayroll] = useState("rippling");
  const [accounting, setAccounting] = useState("quickbooks");
  const [customers, setCustomers] = useState("");
  const [employers, setEmployers] = useState("");
  const pb = PLAYBOOKS.find((p) => p.id === template);

  function submit() {
    if (!name.trim()) return;
    onCreate({ name: name.trim(), segment: pb?.category ?? "Fintech", playbookId: template, payroll, accounting, customers: list(customers), employers: list(employers) });
    onOpenChange(false);
    setName("");
    setCustomers("");
    setEmployers("");
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[420px] sm:max-w-[420px]">
        <SheetHeader>
          <SheetTitle className="text-h2">New client workspace</SheetTitle>
        </SheetHeader>
        <div className="grid gap-4 px-4">
          <Field label="Company name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bridge" autoFocus />
          </Field>
          <Field label="Business model">
            <Select value={template} onValueChange={setTemplate}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PLAYBOOKS.map((p) => <SelectItem key={p.id} value={p.id}>{p.category}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Payroll system">
              <Select value={payroll} onValueChange={setPayroll}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{INTEGRATIONS.filter((i) => i.category === "payroll").map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Accounting system">
              <Select value={accounting} onValueChange={setAccounting}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{INTEGRATIONS.filter((i) => i.category === "accounting").map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="Customers (comma separated, optional)">
            <Input value={customers} onChange={(e) => setCustomers(e.target.value)} placeholder="Stripe, Coinbase, Priya Nair" />
          </Field>
          <Field label="Payroll employers (comma separated, optional)">
            <Input value={employers} onChange={(e) => setEmployers(e.target.value)} placeholder="Bridge" />
          </Field>
        </div>
        <SheetFooter>
          <Button onClick={submit} disabled={!name.trim()}>Create workspace</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
