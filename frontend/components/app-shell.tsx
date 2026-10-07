"use client";

import { useEffect, useRef, useState } from "react";
import {
  BadgeCheck,
  BookOpenText,
  Building2,
  Cable,
  Check,
  ChevronsUpDown,
  CreditCard,
  Database,
  GitCompareArrows,
  Landmark,
  LayoutDashboard,
  Loader2,
  Plus,
  Lock,
  LockOpen,
  Scale,
  RotateCcw,
  Sparkles,
  Users,
  Wallet,
  Workflow,
} from "lucide-react";
import { useLab } from "./store";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Ledger } from "./views/ledger";
import { Activity, Connections, Home, ReconSection, WorkflowsSection } from "./views/sections";
import { NewClientSheet } from "./views/new-client";
import { UnlockDialog } from "./unlock-dialog";
import { cn } from "@/lib/utils";

export type View = "overview" | "activity" | "ledger" | "reconciliation" | "workflows" | "connections";
type NavItem = { id: View; label: string; icon: React.ComponentType };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Demo", items: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "activity", label: "Activity", icon: Users },
    { id: "workflows", label: "Workflows", icon: Workflow },
  ] },
  { group: "Formance", items: [
    { id: "ledger", label: "Ledger", icon: BookOpenText },
    { id: "reconciliation", label: "Reconciliation", icon: GitCompareArrows },
    { id: "connections", label: "Connections", icon: Cable },
  ] },
];
/** Older deep links (and in-app "Open" links) land on the screen + tab that now hosts them. */
const ALIASES: Record<string, [View, string?]> = {
  customers: ["activity", "customers"],
  payments: ["activity", "cards"],
  cards: ["activity", "cards"],
  transfers: ["activity", "transfers"],
  orders: ["activity", "orders"],
  tieout: ["reconciliation", "tieout"],
  payroll: ["workflows", "payroll"],
  playbooks: ["workflows", "playbook"],
  integrations: ["connections", "integrations"],
  accounting: ["connections", "accounting"],
  capabilities: ["overview"],
};
const ALL: NavItem[] = NAV.flatMap((g) => g.items);

export function AppShell() {
  const lab = useLab();
  const { sim, remote, reset, busy, traffic, setTraffic, tenants, switchClient, createClient, storeKind, error, access, unlock, lock } = lab;
  const [unlocking, setUnlocking] = useState(false);
  const readOnly = !access.canEdit;
  const lastClient = useRef<{ id: string; name: string; segment: string } | null>(null);
  const [view, setView] = useState<View>("overview");
  const [tab, setTab] = useState("");
  const [filter, setFilter] = useState("");
  const [working, setWorking] = useState(false);
  const [newClient, setNewClient] = useState(false);

  const go = (target: string, f?: string) => {
    const [v, t] = ALIASES[target] ?? [target as View];
    if (!ALL.some((i) => i.id === v)) return;
    setView(v);
    setTab(t ?? "");
    if (f !== undefined) setFilter(f);
    window.history.replaceState(null, "", `${window.location.search}#${t ? `${v}/${t}` : v}`);
  };
  useEffect(() => {
    const [v, t] = window.location.hash.slice(1).split("/");
    if (v) go(t ? v : v, undefined);
    if (t) setTab(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const open = sim?.reconStats().open ?? 0;
  const pending = sim?.s.requests.filter((r) => r.status === "pending").length ?? 0;
  const drafts = sim?.s.journals.filter((j) => j.status === "draft" || j.status === "failed").length ?? 0;
  const r = sim?.s.remote;
  if (sim) lastClient.current = sim.s.client;
  const client = sim?.s.client ?? lastClient.current;

  async function run(fn: () => Promise<unknown>) {
    setWorking(true);
    await fn();
    setFilter("");
    setWorking(false);
  }

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader className="gap-3">
          <div className="flex h-9 items-center px-2 group-data-[collapsible=icon]:hidden">
            <img src="/formance-logo.avif" alt="Formance" className="h-[22px] w-auto" />
          </div>
          <div className="hidden justify-center group-data-[collapsible=icon]:flex">
            <img src="/formance-mark.avif" alt="Formance" className="size-7" />
          </div>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton size="lg" className="border bg-background" tooltip="Client workspace">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-[6px] bg-primary text-primary-foreground">
                      <Building2 className="size-4" />
                    </div>
                    <div className="grid flex-1 text-left leading-tight">
                      <span className="truncate text-sm font-semibold">{client?.name ?? "…"}</span>
                      <span className="truncate text-xs text-muted-foreground">{client?.segment}</span>
                    </div>
                    <ChevronsUpDown className="size-4" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="start" className="w-72">
                  <DropdownMenuLabel className="text-xs text-muted-foreground">Client workspaces</DropdownMenuLabel>
                  {tenants.map((c) => (
                    <DropdownMenuItem key={c.id} disabled={working || busy} onClick={() => run(() => switchClient(c.id))}>
                      <div className="grid flex-1 leading-tight">
                        <span>{c.name}</span>
                        <span className="text-xs text-muted-foreground">{c.segment}</span>
                      </div>
                      {c.id === client?.id && <Check className="size-4" />}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={readOnly} onClick={() => setNewClient(true)}>
                    <Plus /> New client workspace
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          {NAV.map((g) => (
            <SidebarGroup key={g.group}>
              <SidebarGroupLabel>{g.group}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {g.items.map((item) => (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton isActive={view === item.id} onClick={() => go(item.id)} tooltip={item.label}>
                        <item.icon />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                      {item.id === "reconciliation" && open > 0 && <SidebarMenuBadge className="text-red-600">{open}</SidebarMenuBadge>}
                      {item.id === "connections" && drafts > 0 && <SidebarMenuBadge>{drafts}</SidebarMenuBadge>}
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton size="lg" tooltip="Ledger engine">
                    <span className={cn("ml-1 size-2 shrink-0 rounded-full", r?.enabled ? "bg-emerald-500" : "bg-neutral-400")} />
                    <div className="grid flex-1 text-left leading-tight">
                      <span className="truncate text-sm font-medium">{r?.enabled ? "Formance stack" : "Local engine"}</span>
                      <span className="truncate text-xs text-muted-foreground">{r?.enabled ? r.ledger : "Ledger v2 semantics"}</span>
                    </div>
                    <ChevronsUpDown className="size-4" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="w-64">
                  <DropdownMenuLabel className="text-xs text-muted-foreground">
                    Ledger engine · state in {storeKind === "supabase" ? "Supabase" : "server memory"}
                  </DropdownMenuLabel>
                  <DropdownMenuItem disabled={working || !r?.enabled} onClick={() => run(() => reset("local"))}>
                    <Database /> Local engine
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={working || !remote.configured || r?.enabled} onClick={() => run(() => reset("formance"))}>
                    <Cable /> Formance stack {!remote.configured && <span className="ml-auto text-xs text-muted-foreground">not configured</span>}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={working} onClick={() => run(() => reset())}>
                    <RotateCcw /> Reset {client?.name} data
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <span className="text-sm text-muted-foreground">{client?.name}</span>
          <span className="text-sm text-muted-foreground">/</span>
          <h1 className="text-h2">{ALL.find((i) => i.id === view)?.label}</h1>
          <div className="ml-auto flex items-center gap-2">
            {(pending > 0 || busy || working) && (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> {busy || working ? "Loading workspace" : `${pending} processing`}
              </span>
            )}
            {readOnly ? (
              <Button size="sm" variant="outline" onClick={() => setUnlocking(true)}>
                <Lock /> View only
              </Button>
            ) : (
              access.protected && (
                <Button size="sm" variant="ghost" onClick={() => lock()} title="Lock editing in this browser">
                  <LockOpen /> Presenter
                </Button>
              )
            )}
            {sim && !readOnly && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline">
                    {traffic ? <span className="size-2 animate-pulse rounded-full bg-emerald-500" /> : <Sparkles />}
                    Simulate
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuCheckboxItem checked={traffic} onCheckedChange={(c) => setTraffic(Boolean(c))}>
                    Live traffic
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  {[10, 25].map((n) => (
                    <DropdownMenuItem
                      key={n}
                      onClick={() => {
                        void sim.simulate(n);
                      }}
                    >
                      Generate {n} transactions
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </header>
        <div className="flex-1 p-4 md:p-6">
          {error && <div className="mb-4 rounded-[8px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
          {!sim || busy ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-64 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <>
              {view === "overview" && <Home sim={sim} go={go} readOnly={readOnly} onReset={() => reset(undefined, true)} />}
              {view === "activity" && <Activity sim={sim} go={go} tab={tab} setTab={setTab} />}
              {view === "ledger" && <Ledger sim={sim} filter={filter} setFilter={setFilter} go={go} />}
              {view === "reconciliation" && <ReconSection sim={sim} go={go} tab={tab} setTab={setTab} />}
              {view === "workflows" && <WorkflowsSection sim={sim} go={go} tab={tab} setTab={setTab} />}
              {view === "connections" && <Connections sim={sim} go={go} tab={tab} setTab={setTab} />}
            </>
          )}
        </div>
      </SidebarInset>
      <UnlockDialog open={unlocking} onOpenChange={setUnlocking} onUnlock={unlock} />
      <NewClientSheet open={newClient} onOpenChange={setNewClient} onCreate={(c) => run(() => createClient(c))} />
    </SidebarProvider>
  );
}
