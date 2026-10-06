"use client";

import { useEffect, useState } from "react";
import {
  BookOpenText,
  Cable,
  ChevronsUpDown,
  CreditCard,
  Database,
  GitCompareArrows,
  LayoutDashboard,
  Loader2,
  RotateCcw,
  Users,
  Workflow,
} from "lucide-react";
import { trialBalance } from "@/lib/ledger";
import { useLab } from "./store";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
import { Customers } from "./views/customers";
import { Payments } from "./views/payments";
import { Ledger } from "./views/ledger";
import { Reconciliation } from "./views/reconciliation";
import { Connectors } from "./views/connectors";
import { Playbooks } from "./views/playbooks";
import { cn } from "@/lib/utils";

type View = "overview" | "customers" | "payments" | "ledger" | "reconciliation" | "connectors" | "playbooks";
type NavItem = { id: View; label: string; icon: React.ComponentType };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Application", items: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "customers", label: "Customers", icon: Users },
    { id: "payments", label: "Payments", icon: CreditCard },
  ] },
  { group: "Formance", items: [
    { id: "ledger", label: "Ledger", icon: BookOpenText },
    { id: "reconciliation", label: "Reconciliation", icon: GitCompareArrows },
    { id: "connectors", label: "Connectors", icon: Cable },
  ] },
  { group: "Flows", items: [{ id: "playbooks", label: "Playbooks", icon: Workflow }] },
];
const ALL: NavItem[] = NAV.flatMap((g) => g.items);

export function AppShell() {
  const { sim, remote, reset } = useLab();
  const [view, setView] = useState<View>("customers");
  const [filter, setFilter] = useState("");
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    const h = window.location.hash.slice(1) as View;
    if (ALL.some((i) => i.id === h)) setView(h);
  }, []);
  const go = (v: View) => {
    setView(v);
    window.history.replaceState(null, "", `#${v}`);
  };

  const open = sim?.reconStats().open ?? 0;
  const pending = sim?.s.requests.filter((r) => r.status === "pending").length ?? 0;
  const balanced = sim ? Object.values(trialBalance(sim.s.ledger)).every((v) => v === 0) : true;
  const r = sim?.s.remote;

  async function doReset(mode: "local" | "formance") {
    setResetting(true);
    await reset(mode);
    setFilter("");
    setResetting(false);
  }

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" className="pointer-events-none">
                <div className="flex aspect-square size-8 items-center justify-center rounded-md bg-foreground text-background">
                  <Database className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">Formance Lab</span>
                  <span className="truncate text-xs text-muted-foreground">{r?.enabled ? r.ledger : "ledger: local"}</span>
                </div>
              </SidebarMenuButton>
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
                      {item.id === "customers" && pending > 0 && (
                        <SidebarMenuBadge><Loader2 className="size-3 animate-spin" /></SidebarMenuBadge>
                      )}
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
                  <SidebarMenuButton size="lg" tooltip="Engine">
                    <span className={cn("size-2 shrink-0 rounded-full", r?.enabled ? "bg-emerald-500" : "bg-neutral-400")} />
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-medium">{r?.enabled ? "Formance stack" : "Local engine"}</span>
                      <span className="truncate text-xs text-muted-foreground">{r?.enabled ? remote.stack : "Ledger v2 semantics"}</span>
                    </div>
                    <ChevronsUpDown className="size-4" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="w-60">
                  <DropdownMenuLabel className="text-xs text-muted-foreground">Engine</DropdownMenuLabel>
                  <DropdownMenuItem disabled={resetting || !r?.enabled} onClick={() => doReset("local")}>
                    <Database /> Local engine
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={resetting || !remote.configured || r?.enabled} onClick={() => doReset("formance")}>
                    <Cable /> Formance stack {!remote.configured && <span className="ml-auto text-xs text-muted-foreground">not configured</span>}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={resetting} onClick={() => doReset(r?.enabled ? "formance" : "local")}>
                    <RotateCcw /> Reset data
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <h1 className="text-sm font-medium">{ALL.find((i) => i.id === view)?.label}</h1>
          <div className="ml-auto flex items-center gap-2">
            {(pending > 0 || resetting) && (
              <Badge variant="outline" className="gap-1 border-amber-200 bg-amber-50 text-amber-700">
                <Loader2 className="size-3 animate-spin" /> {resetting ? "Resetting" : `${pending} pending`}
              </Badge>
            )}
            {sim && (
              <>
                <Badge variant="outline" className="font-mono">{sim.s.ledger.txs.length} txs</Badge>
                <Badge variant="outline" className={cn("font-mono", balanced ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700")}>
                  Σ {balanced ? "= 0" : "≠ 0"}
                </Badge>
              </>
            )}
          </div>
        </header>
        <div className="flex-1 p-4 md:p-6">
          {!sim ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-64 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <>
              {view === "overview" && <Overview sim={sim} />}
              {view === "customers" && <Customers sim={sim} />}
              {view === "payments" && <Payments sim={sim} />}
              {view === "ledger" && <Ledger sim={sim} filter={filter} setFilter={setFilter} />}
              {view === "reconciliation" && <Reconciliation sim={sim} />}
              {view === "connectors" && <Connectors sim={sim} />}
              {view === "playbooks" && <Playbooks sim={sim} />}
            </>
          )}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
