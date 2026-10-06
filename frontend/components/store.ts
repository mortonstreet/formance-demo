"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Sim, initialState, type Client, type SimState } from "@/lib/sim";
import { CLIENTS, type ClientPreset } from "@/lib/clients";

const NS = "formance-lab:v3";
const wsKey = (id: string) => `${NS}:ws:${id}`;

const store = {
  get<T>(k: string): T | null {
    try {
      const raw = localStorage.getItem(k);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage unavailable: workspace stays in memory */
    }
  },
};

function loadWorkspace(id: string): SimState | null {
  const s = store.get<SimState>(wsKey(id));
  if (!s || s.version !== 3) return null;
  for (const r of s.requests) if (r.status === "pending") Object.assign(r, { status: "rejected", error: "Interrupted by page reload" });
  for (const j of s.journals) if (j.status === "pushing") Object.assign(j, { status: "failed", error: "Interrupted by page reload" });
  return s;
}

export type RemoteStatus = { configured: boolean; stack: string | null; prefix: string };
export type NewClient = { name: string; segment: string; playbookId?: string; payroll: string; accounting: string; customers: string[]; employers: string[] };

export function useLab() {
  const ref = useRef<Sim | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [traffic, setTraffic] = useState(false);
  const [customClients, setCustomClients] = useState<Client[]>([]);
  const [remote, setRemote] = useState<RemoteStatus>({ configured: false, stack: null, prefix: "demo" });

  useEffect(() => {
    const custom = store.get<Client[]>(`${NS}:clients`) ?? [];
    setCustomClients(custom);
    const current = store.get<string>(`${NS}:current`) ?? "toku";
    const saved = loadWorkspace(current);
    const preset = CLIENTS.find((c) => c.id === current);
    const client: Client = saved?.client ?? custom.find((c) => c.id === current) ?? toClient(preset ?? CLIENTS[0]);
    const sim = new Sim(saved ?? initialState(client));
    ref.current = sim;
    const unsub = sim.subscribe(() => store.set(wsKey(sim.s.client.id), sim.s));
    (async () => {
      if (!saved) await sim.seed(preset);
      setReady(true);
    })();
    fetch("/api/formance").then((r) => r.json()).then(setRemote).catch(() => undefined);
    const t = setInterval(() => sim.tick(), 2500);
    return () => {
      clearInterval(t);
      unsub();
    };
  }, []);

  // Live traffic: one random customer request at a time while enabled.
  useEffect(() => {
    if (!traffic) return;
    let stop = false;
    (async () => {
      while (!stop && ref.current) {
        const spec = ref.current.randomSpec();
        if (spec) await ref.current.submit([spec]);
        await new Promise((r) => setTimeout(r, 900 + Math.random() * 900));
      }
    })();
    return () => {
      stop = true;
    };
  }, [traffic]);

  const sim = ref.current;
  useSyncExternalStore(sim?.subscribe ?? (() => () => undefined), sim?.getSnapshot ?? (() => 0), () => 0);

  async function swap(next: SimState, seed?: { preset?: ClientPreset; custom?: NewClient }) {
    const s = ref.current;
    if (!s) return;
    setTraffic(false);
    s.s = next;
    store.set(`${NS}:current`, next.client.id);
    s.emit();
    if (seed) {
      setBusy(true);
      await s.seed(seed.preset, seed.custom);
      if (seed.custom) {
        s.connect(seed.custom.payroll, "mock");
        s.connect(seed.custom.accounting, "mock");
      }
      setBusy(false);
    }
  }

  async function switchClient(id: string) {
    const saved = loadWorkspace(id);
    if (saved) return swap(saved);
    const preset = CLIENTS.find((c) => c.id === id);
    const custom = customClients.find((c) => c.id === id);
    const client = custom ?? toClient(preset ?? CLIENTS[0]);
    return swap(initialState(client), { preset });
  }

  async function createClient(c: NewClient) {
    const id = `${c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Math.random().toString(36).slice(2, 6)}`;
    const client: Client = { id, name: c.name, segment: c.segment, playbookId: c.playbookId };
    const list = [...customClients, client];
    setCustomClients(list);
    store.set(`${NS}:clients`, list);
    return swap(initialState(client), { custom: c, preset: CLIENTS.find((x) => x.id === c.playbookId) });
  }

  async function reset(mode: "local" | "formance" = sim?.s.remote.enabled ? "formance" : "local") {
    const s = ref.current;
    if (!s) return;
    const client = s.s.client;
    const keepIntegrations = { ...s.s.integrations };
    const keepEmployers = s.s.employers;
    const keepCustomers = s.s.users.map((u) => u.name);
    const fresh = initialState(client);
    if (mode === "formance") {
      const ledger = `${remote.prefix}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await fetch("/api/formance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ensureLedger", ledger }) });
      if (!res.ok) return;
      fresh.remote = { enabled: true, ledger };
      fresh.ledger.name = ledger;
    }
    const preset = CLIENTS.find((c) => c.id === client.id);
    const custom = customClients.find((c) => c.id === client.id);
    await swap(fresh, { preset, custom: custom ? { name: client.name, segment: client.segment, payroll: "", accounting: "", customers: keepCustomers, employers: keepEmployers.map((e) => e.name) } : undefined });
    s.s.integrations = keepIntegrations;
    s.emit();
  }

  const clients: Client[] = [...CLIENTS.map(toClient), ...customClients];
  return { sim: ready ? sim : null, remote, reset, busy, traffic, setTraffic, clients, switchClient, createClient };
}

function toClient(p: ClientPreset): Client {
  return { id: p.id, name: p.name, segment: p.segment, playbookId: p.playbookId };
}
