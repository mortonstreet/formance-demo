"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { code } from "@/lib/ledger";
import { INTEGRATIONS, type IntegrationDef } from "@/lib/clients";
import type { Sim } from "@/lib/sim";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Section, Status, time } from "@/components/shared";

type QboStatus = { configured: boolean; connected: boolean; environment: string; realmId?: string; company?: string; error?: string };

const KIND: Record<string, string> = { psp: "Payment processor", bank: "Bank", chain: "Blockchain · testnet", card: "Card network" };

export function Integrations({ sim }: { sim: Sim }) {
  const { integrations, providers, records, exceptions } = sim.s;
  const [qbo, setQbo] = useState<QboStatus | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/integrations/quickbooks/status")
      .then((r) => r.json())
      .then((s: QboStatus) => {
        setQbo(s);
        // Returning from Intuit OAuth: mark QuickBooks live in this workspace.
        if (s.connected && new URLSearchParams(window.location.search).get("qbo") === "connected") {
          sim.connect("quickbooks", "live", s.company, s.realmId);
          window.history.replaceState(null, "", "/#integrations");
        }
      })
      .catch(() => setQbo(null));
  }, [sim]);

  async function connectMock(def: IntegrationDef) {
    setConnecting(def.id);
    await new Promise((r) => setTimeout(r, 600));
    sim.connect(def.id, "mock");
    setConnecting(null);
  }

  async function disconnect(def: IntegrationDef) {
    if (def.id === "quickbooks" && integrations.quickbooks?.status === "live") await fetch("/api/integrations/quickbooks/disconnect", { method: "POST" });
    sim.disconnect(def.id);
  }

  const rows = (category: IntegrationDef["category"]) =>
    INTEGRATIONS.filter((i) => i.category === category).map((def) => {
      const c = integrations[def.id];
      const liveReady = def.live && qbo?.configured;
      return (
        <TableRow key={def.id}>
          <TableCell className="pl-4 font-medium">{def.name}</TableCell>
          <TableCell>{c ? <Status s={c.status === "live" ? "live" : "sandbox"} /> : <span className="text-muted-foreground">Not connected</span>}</TableCell>
          <TableCell>{c?.account ?? "—"}</TableCell>
          <TableCell className="font-mono text-xs text-muted-foreground">{c?.accountId ?? "—"}</TableCell>
          <TableCell className="font-mono text-xs text-muted-foreground">{c ? time(c.connectedAt) : "—"}</TableCell>
          <TableCell className="pr-4">
            <div className="flex justify-end gap-1.5">
              {c ? (
                <Button size="xs" variant="ghost" onClick={() => disconnect(def)}>Disconnect</Button>
              ) : (
                <>
                  <Button size="xs" variant="outline" disabled={connecting !== null} onClick={() => connectMock(def)}>
                    {connecting === def.id && <Loader2 className="animate-spin" />} Connect sandbox
                  </Button>
                  {def.live && (
                    <Button size="xs" disabled={!liveReady} title={liveReady ? "" : "Set QBO_CLIENT_ID / QBO_CLIENT_SECRET"} asChild={Boolean(liveReady)}>
                      {liveReady ? <a href="/api/integrations/quickbooks/connect">Connect live <ExternalLink /></a> : <span>Connect live</span>}
                    </Button>
                  )}
                </>
              )}
            </div>
          </TableCell>
        </TableRow>
      );
    });

  const head = (
    <TableHeader>
      <TableRow>
        <TableHead className="pl-4">Provider</TableHead>
        <TableHead>Mode</TableHead>
        <TableHead>Account</TableHead>
        <TableHead>Account ID</TableHead>
        <TableHead>Connected</TableHead>
        <TableHead className="pr-4 text-right">Action</TableHead>
      </TableRow>
    </TableHeader>
  );

  return (
    <div className="flex flex-col gap-4">
      <Section title="Payroll" action={<span className="text-xs text-muted-foreground">Source of payroll runs</span>}>
        <Table>{head}<TableBody>{rows("payroll")}</TableBody></Table>
      </Section>

      <Section
        title="Accounting"
        action={
          <span className="text-xs text-muted-foreground">
            {qbo?.configured ? `QuickBooks ${qbo.environment}${qbo.connected ? ` · ${qbo.company}` : ""}` : "Journal entries destination"}
          </span>
        }
      >
        <Table>{head}<TableBody>{rows("accounting")}</TableBody></Table>
      </Section>

      <Section title="Money movement" action={<span className="text-xs text-muted-foreground">{providers.filter((p) => p.enabled).length} active</span>}>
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
                        else {
                          p.enabled = false;
                          sim.emit();
                        }
                      }}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}
