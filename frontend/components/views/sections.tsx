"use client";

import { ExternalLink } from "lucide-react";
import type { ClientSim } from "@/components/store";
import { LiveFlow } from "@/components/flow";
import { DemoRun } from "@/components/demo-run";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Modules, RECIPES } from "./capabilities";
import { Customers } from "./customers";
import { Payments } from "./payments";
import { Reconciliation } from "./reconciliation";
import { TieOut } from "./tieout";
import { Payroll } from "./payroll";
import { Playbooks } from "./playbooks";
import { Integrations } from "./integrations";
import { Accounting } from "./accounting";

type Go = (v: string, filter?: string) => void;
type TabProps = { sim: ClientSim; go: Go; tab: string; setTab: (t: string) => void };

function Tabbed({ tabs, tab, setTab, extra, children }: { tabs: [string, string][]; tab: string; setTab: (t: string) => void; extra?: React.ReactNode; children: (t: string) => React.ReactNode }) {
  const value = tabs.some(([id]) => id === tab) ? tab : tabs[0][0];
  return (
    <Tabs value={value} onValueChange={setTab} className="gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <TabsList>
          {tabs.map(([id, label]) => (
            <TabsTrigger key={id} value={id}>{label}</TabsTrigger>
          ))}
        </TabsList>
        {extra}
      </div>
      <TabsContent value={value}>{children(value)}</TabsContent>
    </Tabs>
  );
}

export function Home({ sim, go, readOnly, onReset }: { sim: ClientSim; go: Go; readOnly: boolean; onReset: () => Promise<void> }) {
  return (
    <div className="flex flex-col gap-4">
      {!readOnly && <DemoRun sim={sim} onReset={onReset} />}
      <LiveFlow sim={sim} go={go} limit={12} middle={<Modules sim={sim} go={go} readOnly />} />
    </div>
  );
}

export function Activity({ sim, go, tab, setTab }: TabProps) {
  return (
    <Tabbed tabs={[["customers", "Customers"], ["cards", "Cards"], ["transfers", "Transfers"], ["orders", "Exchange orders"]]} tab={tab} setTab={setTab}>
      {(t) => (t === "customers" ? <Customers sim={sim} go={go} /> : <Payments sim={sim} only={t as "cards" | "transfers" | "orders"} />)}
    </Tabbed>
  );
}

export function ReconSection({ sim, go, tab, setTab }: TabProps) {
  return (
    <Tabbed tabs={[["exceptions", "Exceptions"], ["tieout", "Ledger ↔ chain ↔ books"]]} tab={tab} setTab={setTab}>
      {(t) => (t === "exceptions" ? <Reconciliation sim={sim} /> : <TieOut sim={sim} go={go} />)}
    </Tabbed>
  );
}

export function WorkflowsSection({ sim, go, tab, setTab }: TabProps) {
  const recipes = RECIPES[sim.s.client.playbookId ?? ""] ?? [];
  return (
    <Tabbed
      tabs={[["playbook", "Playbook"], ["payroll", "Payroll"]]}
      tab={tab}
      setTab={setTab}
      extra={
        recipes.length > 0 && (
          <span className="ml-auto flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            Formance recipe
            {recipes.map(([name, path]) => (
              <a key={path} href={`https://docs.formance.com${path}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-foreground hover:bg-muted">
                {name} <ExternalLink className="size-3" />
              </a>
            ))}
          </span>
        )
      }
    >
      {(t) => (t === "payroll" ? <Payroll sim={sim} go={go} /> : <Playbooks sim={sim} go={go} />)}
    </Tabbed>
  );
}

export function Connections({ sim, go, tab, setTab }: TabProps) {
  return (
    <Tabbed tabs={[["integrations", "Integrations"], ["accounting", "Accounting"]]} tab={tab} setTab={setTab}>
      {(t) => (t === "integrations" ? <Integrations sim={sim} /> : <Accounting sim={sim} go={go} />)}
    </Tabbed>
  );
}
