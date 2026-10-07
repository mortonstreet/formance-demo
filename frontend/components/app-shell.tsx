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
import { Overview } from "./views/overview";
import { Capabilities } from "./views/capabilities";
import { Customers } from "./views/customers";
import { Payments } from "./views/payments";
import { Ledger } from "./views/ledger";
import { Reconciliation } from "./views/reconciliation";
import { TieOut } from "./views/tieout";
import { Playbooks } from "./views/playbooks";
import { Payroll } from "./views/payroll";
import { Integrations } from "./views/integrations";
import { Accounting } from "./views/accounting";
import { NewClientSheet } from "./views/new-client";
import { UnlockDialog } from "./unlock-dialog";
import { cn } from "@/lib/utils";

export type View = "capabilities" | "overview" | "customers" | "payments" | "ledger" | "reconciliation" | "tieout" | "payroll" | "playbooks" | "integrations" | "accounting";
type NavItem = { id: View; label: string; icon: React.ComponentType };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Application", items: [
    { id: "capabilities", label: "Capabilities", icon: BadgeCheck },
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "customers", label: "Customers", icon: Users },
    { id: "payments", label: "Payments", icon: CreditCard },
  ] },
  { group: "Formance", items: [
    { id: "ledger", label: "Ledger", icon: BookOpenText },
    { id: "reconciliation", label: "Reconciliation", icon: GitCompareArrows },
    { id: "tieout", label: "Tie-out", icon: Scale },
  ] },
  { group: "Workflows", items: [
    { id: "payroll", label: "Payroll", icon: Wallet },
    { id: "playbooks", label: "Playbooks", icon: Workflow },
  ] },
  { group: "Connect", items: [
    { id: "integrations", label: "Integrations", icon: Cable },
    { id: "accounting", label: "Accounting", icon: Landmark },
  ] },
];
const ALL: NavItem[] = NAV.flatMap((g) => g.items);

export function AppShell() {
  const lab = useLab();
  const { sim, remote, reset, busy, traffic, setTraffic, tenants, switchClient, createClient, storeKind, error, access, unlock, lock } = lab;
  const [unlocking, setUnlocking] = useState(false);
  const readOnly = !access.canEdit;
  const lastClient = useRef<{ id: string; name: string; segment: string } | null>(null);
  const [view, setView] = useState<View>("capabilities");
  const [filter, setFilter] = useState("");
  const [working, setWorking] = useState(false);
  const [newClient, setNewClient] = useState(false);

  useEffect(() => {
    const h = window.location.hash.slice(1) as View;
    if (ALL.some((i) => i.id === h)) setView(h);
  }, []);
  const go = (v: View, f?: string) => {
    setView(v);
    if (f !== undefined) setFilter(f);
    window.history.replaceState(null, "", `#${v}`);
  };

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
                      {item.id === "accounting" && drafts > 0 && <SidebarMenuBadge>{drafts}</SidebarMenuBadge>}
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
              {view === "capabilities" && <Capabilities sim={sim} go={go} storeKind={storeKind} readOnly={readOnly} />}
              {view === "overview" && <Overview sim={sim} />}
              {view === "customers" && <Customers sim={sim} />}
              {view === "payments" && <Payments sim={sim} />}
              {view === "ledger" && <Ledger sim={sim} filter={filter} setFilter={setFilter} />}
              {view === "reconciliation" && <Reconciliation sim={sim} />}
              {view === "tieout" && <TieOut sim={sim} go={go} />}
              {view === "payroll" && <Payroll sim={sim} go={go} />}
              {view === "playbooks" && <Playbooks sim={sim} go={go} />}
              {view === "integrations" && <Integrations sim={sim} />}
              {view === "accounting" && <Accounting sim={sim} go={go} />}
            </>
          )}
        </div>
      </SidebarInset>
      <UnlockDialog open={unlocking} onOpenChange={setUnlocking} onUnlock={unlock} />
      <NewClientSheet open={newClient} onOpenChange={setNewClient} onCreate={(c) => run(() => createClient(c))} />
    </SidebarProvider>
  );
}
