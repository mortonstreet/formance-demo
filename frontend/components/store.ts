"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Sim, type Request, type RequestSpec, type SimState, type User } from "@/lib/sim";
import type { Invariant } from "@/lib/scenarios";
import type { Journal } from "@/lib/accounting";
import type { Tx } from "@/lib/ledger";

const CURRENT = "formance-lab:tenant";

/**
 * Browser-side view of a tenant. Read helpers come from Sim; every write is a command
 * executed on the server against the persisted workspace, then the new state is adopted.
 */
export class ClientSim extends Sim {
  version = 0;
  onError?: (message: string) => void;
  private optimistic: Request[] = [];

  constructor(public tenantId: string, state: SimState, version: number) {
    super(state);
    this.version = version;
  }

  adopt(state: SimState, version: number) {
    if (version < this.version) return;
    this.version = version;
    state.requests = [...this.optimistic, ...state.requests];
    this.s = state;
    this.emit();
  }

  async cmd<T = unknown>(body: Record<string, unknown>): Promise<T> {
    const res = await fetch(`/api/t/${this.tenantId}/cmd`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json();
    if (!res.ok) {
      const message = json.error ?? `HTTP ${res.status}`;
      this.onError?.(message);
      throw new Error(message);
    }
    this.adopt(json.state, json.version);
    return json.result as T;
  }

  /** Each spec shows as a pending row immediately, then resolves from the server's result. */
  override async submit(specs: RequestSpec[]): Promise<Request[]> {
    const rows: Request[] = specs.map((sp) => ({
      id: `pending_${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
      customerId: sp.customerId,
      customer: sp.customer ?? this.s.users.find((u) => u.id === sp.customerId)?.name ?? "platform",
      op: sp.op,
      amount: sp.amount,
      asset: sp.asset,
      rail: sp.rail,
      status: "pending",
      txIds: [],
    }));
    this.optimistic = [...[...rows].reverse(), ...this.optimistic];
    this.s.requests = [...[...rows].reverse(), ...this.s.requests];
    this.emit();
    const out: Request[] = [];
    for (const [i, sp] of specs.entries()) {
      const pending = rows[i];
      try {
        out.push(await this.cmd<Request>({ type: "submit", spec: { ...sp, run: undefined } }));
      } catch (e) {
        out.push({ ...pending, status: "rejected", error: (e as Error).message });
      } finally {
        this.optimistic = this.optimistic.filter((o) => o.id !== pending.id);
        this.s.requests = this.s.requests.filter((o) => o.id !== pending.id);
        this.emit();
      }
    }
    return out;
  }

  override async tick(_steps?: number) {}

  addCustomer(name: string, opts: { type?: User["type"]; email?: string; country?: string }) {
    return this.cmd<User>({ type: "createUser", name, opts });
  }
  override connect(id: string, status: "mock" | "live", account?: string, accountId?: string) {
    void this.cmd({ type: "connect", id, status, account, accountId }).catch(() => undefined);
  }
  override disconnect(id: string) {
    void this.cmd({ type: "disconnect", id }).catch(() => undefined);
  }
  setProvider(id: string, enabled: boolean) {
    return this.cmd({ type: "setProvider", id, enabled });
  }
  override syncDirectory(employerId: string) {
    void this.cmd({ type: "syncDirectory", employerId }).catch(() => undefined);
  }
  setEmployeePayout(employerId: string, employeeId: string, payout: "USDC" | "USD") {
    return this.cmd({ type: "setEmployeePayout", employerId, employeeId, payout });
  }
  override async runPayroll(employerId: string, period: string) {
    return this.cmd<Awaited<ReturnType<Sim["runPayroll"]>>>({ type: "runPayroll", employerId, period });
  }
  journalCreate(push: boolean) {
    return this.cmd<Journal>({ type: "createJournal", push });
  }
  override async pushJournal(id: string) {
    await this.cmd({ type: "pushJournal", id });
  }
  scenarioStep(input: { playbookId: string; amount: number; index: number; runId: string; mismatch: boolean }) {
    return this.cmd<{ tx: Tx; invariants?: Invariant[] }>({ type: "scenarioStep", ...input });
  }
  simulate(n: number) {
    return this.cmd({ type: "random", n });
  }
  reset(mode: "local" | "formance", clean = false) {
    return this.cmd({ type: "reset", mode, clean });
  }
}

export type TenantMeta = { id: string; name: string; segment: string; playbook_id: string | null; preset: boolean };
export type RemoteStatus = { configured: boolean; stack: string | null; prefix: string };
export type NewClient = { name: string; segment: string; playbookId?: string; payroll: string; accounting: string; customers: string[]; employers: string[] };

export function useLab() {
  const ref = useRef<ClientSim | null>(null);
  const [, force] = useState(0);
  const [busy, setBusy] = useState(true);
  const [traffic, setTraffic] = useState(false);
  const [tenants, setTenants] = useState<TenantMeta[]>([]);
  const [storeKind, setStoreKind] = useState<"supabase" | "memory">("memory");
  const [remote, setRemote] = useState<RemoteStatus>({ configured: false, stack: null, prefix: "demo" });
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<{ protected: boolean; canEdit: boolean }>({ protected: false, canEdit: true });

  const refreshAccess = useCallback(async () => {
    const a = await fetch("/api/access").then((r) => r.json()).catch(() => null);
    if (a) setAccess(a);
  }, []);

  async function unlock(key: string) {
    const r = await fetch("/api/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
    await refreshAccess();
    return r.ok;
  }
  async function lock() {
    await fetch("/api/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lock" }) });
    setTraffic(false);
    await refreshAccess();
  }

  const open = useCallback(async (id: string) => {
    setBusy(true);
    setTraffic(false);
    setError(null);
    try {
      const res = await fetch(`/api/t/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not load workspace");
      ref.current = new ClientSim(id, json.state, json.version);
      ref.current.onError = (m) => {
        setError(m);
        setTimeout(() => setError((cur) => (cur === m ? null : cur)), 4000);
      };
      try {
        localStorage.setItem(CURRENT, id);
      } catch {
        /* ignore */
      }
      const url = new URL(window.location.href);
      url.searchParams.set("t", id);
      window.history.replaceState(null, "", url);
      force((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  const refreshTenants = useCallback(async () => {
    const r = await fetch("/api/t").then((x) => x.json());
    setTenants(r.tenants ?? []);
    setStoreKind(r.store);
    return (r.tenants ?? []) as TenantMeta[];
  }, []);

  useEffect(() => {
    (async () => {
      // Presenter links carry ?key=…; exchange it for an httpOnly cookie and strip it from the URL.
      const url = new URL(window.location.href);
      const key = url.searchParams.get("key");
      if (key) {
        url.searchParams.delete("key");
        window.history.replaceState(null, "", url);
        await fetch("/api/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
      }
      await refreshAccess();
      const list = await refreshTenants();
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(CURRENT);
      } catch {
        /* ignore */
      }
      const fromUrl = new URLSearchParams(window.location.search).get("t");
      const id = [fromUrl, saved, "toku"].find((x) => x && list.some((t) => t.id === x)) ?? list[0]?.id ?? "toku";
      await open(id);
    })();
    fetch("/api/formance").then((r) => r.json()).then(setRemote).catch(() => undefined);
  }, [open, refreshTenants, refreshAccess]);

  // Live feed: poll for changes made by commands, the chain clock, or other viewers.
  useEffect(() => {
    let stop = false;
    (async () => {
      while (!stop) {
        await new Promise((r) => setTimeout(r, 1500));
        const sim = ref.current;
        if (!sim || stop) continue;
        try {
          const res = await fetch(`/api/t/${sim.tenantId}?v=${sim.version}`);
          const json = await res.json();
          if (res.ok && !json.unchanged && json.state && ref.current === sim) sim.adopt(json.state, json.version);
        } catch {
          /* offline: keep last state */
        }
      }
    })();
    return () => {
      stop = true;
    };
  }, []);

  useEffect(() => {
    if (!traffic) return;
    let stop = false;
    (async () => {
      while (!stop && ref.current) {
        await ref.current.simulate(1).catch(() => undefined);
        await new Promise((r) => setTimeout(r, 1200 + Math.random() * 800));
      }
    })();
    return () => {
      stop = true;
    };
  }, [traffic]);

  const sim = ref.current;
  useSyncExternalStore(sim?.subscribe ?? (() => () => undefined), sim?.getSnapshot ?? (() => 0), () => 0);

  async function createClient(c: NewClient) {
    setBusy(true);
    const res = await fetch("/api/t", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) });
    const json = await res.json();
    await refreshTenants();
    if (json.id) await open(json.id);
    else setBusy(false);
  }

  async function reset(mode?: "local" | "formance", clean = false) {
    if (!ref.current) return;
    setBusy(true);
    await ref.current.reset(mode ?? (ref.current.s.remote.enabled ? "formance" : "local"), clean).catch((e) => setError((e as Error).message));
    setBusy(false);
  }

  return { sim: busy ? null : sim, busy, error, remote, storeKind, tenants, traffic, setTraffic, switchClient: open, createClient, reset, access, unlock, lock };
}
