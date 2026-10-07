"use client";
import type { ClientSim } from "@/components/store";

import { useEffect, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { code } from "@/lib/ledger";
import { INTEGRATIONS, type IntegrationDef } from "@/lib/clients";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Section, Status, time } from "@/components/shared";

type ChainStatus = {
  configured: boolean;
  address?: string;
  eth?: string;
  funded?: boolean;
  token?: string | null;
  tokenBalance?: string;
  block?: number;
  explorer?: { address: string; token: string | null };
  error?: string;
};

function ChainPanel() {
  const [st, setSt] = useState<ChainStatus | null>(null);
  const [deploying, setDeploying] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = () => fetch("/api/chain").then((r) => r.json()).then(setSt).catch(() => setSt(null));
  useEffect(() => {
    load();
  }, []);
  async function deploy() {
    setDeploying(true);
    setErr(null);
    const r = await fetch("/api/chain", { method: "POST" }).then((x) => x.json());
    if (r.error) setErr(r.error);
    await load();
    setDeploying(false);
  }
  const state = !st ? "loading" : !st.configured ? "not configured" : !st.funded ? "needs gas" : !st.token ? "token not deployed" : "live";
  return (
    <Section title="Blockchain" action={st?.block ? <span className="font-mono text-xs text-muted-foreground">Base Sepolia · block {st.block.toLocaleString()}</span> : undefined}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Network</TableHead>
            <TableHead>Mode</TableHead>
            <TableHead>Platform wallet</TableHead>
            <TableHead className="text-right">Gas (ETH)</TableHead>
            <TableHead>Token</TableHead>
            <TableHead className="text-right">Treasury</TableHead>
            <TableHead className="pr-4 text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="pl-4 font-medium">Base Sepolia</TableCell>
            <TableCell>{st === null ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <Status s={state === "live" ? "live" : state === "not configured" ? "sandbox" : "pending"} />}</TableCell>
            <TableCell className="font-mono text-xs">
              {st?.address ? (
                <a href={st.explorer?.address} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">{st.address} <ExternalLink className="size-3" /></a>
              ) : (
                "—"
              )}
            </TableCell>
            <TableCell className="text-right font-mono tabular-nums">{st?.eth ? Number(st.eth).toFixed(5) : "—"}</TableCell>
            <TableCell className="font-mono text-xs">
              {st?.token ? (
                <a href={st.explorer?.token ?? "#"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">fUSDC {st.token.slice(0, 8)}… <ExternalLink className="size-3" /></a>
              ) : (
                "—"
              )}
            </TableCell>
            <TableCell className="text-right font-mono tabular-nums">{st?.tokenBalance ? Number(st.tokenBalance).toLocaleString("en-US") : "—"}</TableCell>
            <TableCell className="pr-4 text-right">
              {state === "token not deployed" && (
                <Button size="xs" onClick={deploy} disabled={deploying}>{deploying && <Loader2 className="animate-spin" />} Deploy token</Button>
              )}
              {state === "needs gas" && <span className="text-xs text-muted-foreground">Fund wallet with Base Sepolia ETH</span>}
              {state === "live" && <span className="text-xs text-muted-foreground">Deposits mint · payouts transfer</span>}
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="pl-4 font-medium">Solana Devnet</TableCell>
            <TableCell><Status s="sandbox" /></TableCell>
            <TableCell colSpan={5} className="pr-4 text-muted-foreground">Simulated</TableCell>
          </TableRow>
        </TableBody>
      </Table>
      {(err || st?.error) && <div className="border-t px-4 py-2 text-xs text-red-600">{err ?? st?.error}</div>}
    </Section>
  );
}

function FormancePanel({ sim }: { sim: ClientSim }) {
  const [st, setSt] = useState<{ configured: boolean; stack: string | null; connector: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    fetch("/api/formance").then((r) => r.json()).then(setSt).catch(() => setSt(null));
  }, []);
  const endpoint = typeof window === "undefined" ? "" : `${window.location.origin}/api/connector/${sim.tenantId}`;
  const r = sim.s.remote;
  return (
    <Section title="Formance" action={<span className="text-xs text-muted-foreground">Ledger + Payments</span>}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Component</TableHead>
            <TableHead>Mode</TableHead>
            <TableHead>Detail</TableHead>
            <TableHead className="pr-4 text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="pl-4 font-medium">Ledger</TableCell>
            <TableCell><Status s={r.enabled ? "live" : "sandbox"} /></TableCell>
            <TableCell className="font-mono text-xs">{r.enabled ? `${st?.stack ?? "stack"} · ledger ${r.ledger}` : "Built-in engine (Formance Ledger v2 semantics)"}</TableCell>
            <TableCell className="pr-4 text-right text-xs text-muted-foreground">{st?.configured ? (r.enabled ? "Committing to Formance" : "Switch in engine menu") : "Set FORMANCE_STACK_URL"}</TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="pl-4 font-medium">Payments · Generic connector</TableCell>
            <TableCell><Status s={st?.connector ? "live" : "pending"} /></TableCell>
            <TableCell className="font-mono text-xs">{endpoint}</TableCell>
            <TableCell className="pr-4 text-right">
              <Button
                size="xs"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(endpoint).catch(() => undefined);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? "Copied" : "Copy endpoint"}
              </Button>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Section>
  );
}

type QboStatus = { configured: boolean; connected: boolean; environment: string; realmId?: string; company?: string; error?: string };

const KIND: Record<string, string> = { psp: "Payment processor", bank: "Bank", chain: "Blockchain · testnet", card: "Card network", exchange: "Exchange · Formance connector (EE)" };

export function Integrations({ sim }: { sim: ClientSim }) {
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
      <FormancePanel sim={sim} />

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

      <ChainPanel />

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
                        void sim.setProvider(p.id, Boolean(c));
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
