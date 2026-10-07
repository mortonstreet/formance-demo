// Tenant runtime: lease a workspace, rebuild its Sim with real dependencies, run a command,
// persist progress while it runs (so other viewers see live updates), mirror new ledger
// transactions to SQL, release the lease.

import { randomBytes } from "node:crypto";
import { Sim, initialState, type Client, type SimDeps, type SimState } from "@/lib/sim";
import { CLIENTS } from "@/lib/clients";
import { getStore, type TenantMeta, type TenantRow } from "./store";
import { chainAdapter } from "./chain";
import { formanceConfigured, formanceRemote } from "./formance";
import { createJournalEntry, session } from "./quickbooks";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const presetMetas = (): TenantMeta[] =>
  CLIENTS.map((c) => ({ id: c.id, name: c.name, segment: c.segment, playbook_id: c.playbookId ?? null, preset: true }));

export async function listTenants() {
  const store = getStore();
  await store.upsertMeta(presetMetas());
  return store.list();
}

const clientOf = (row: TenantRow): Client => ({ id: row.id, name: row.name, segment: row.segment, playbookId: row.playbook_id ?? undefined });

async function buildDeps(onChange: () => void): Promise<SimDeps> {
  return {
    remote: formanceConfigured() ? formanceRemote : undefined,
    chain: await chainAdapter().catch(() => undefined),
    accounting: {
      async pushQuickBooks(input) {
        const s = await session();
        if (!s) throw new Error("QuickBooks session expired. Reconnect in Integrations.");
        return createJournalEntry(s, input);
      },
    },
    delay: 0,
    onChange,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function withTenant<T>(
  id: string,
  fn: (sim: Sim, row: TenantRow) => Promise<T>,
  opts: { wait?: number; noAutoSeed?: boolean } = {}
): Promise<{ state: SimState; version: number; result: T } | null> {
  const store = getStore();
  const leaseId = randomBytes(8).toString("hex");
  const deadline = Date.now() + (opts.wait ?? 20_000);
  let row: TenantRow | null = null;
  for (;;) {
    row = await store.acquire(id, leaseId, 60_000);
    if (row) break;
    if (!(await store.get(id))) throw new HttpError(404, "Unknown workspace");
    if (Date.now() > deadline) return null;
    await sleep(250);
  }

  let version = row.version;
  let mirrored = row.state?.ledger.txs.length ?? 0;
  let dirty = false;
  let saving: Promise<void> = Promise.resolve();
  const sim = new Sim(row.state ?? initialState(clientOf(row)), await buildDeps(() => (dirty = true)));

  const persist = () =>
    (saving = saving.then(async () => {
      dirty = false;
      version += 1;
      await store.save(id, leaseId, sim.s, version);
      const fresh = sim.s.ledger.txs.slice(mirrored);
      mirrored = sim.s.ledger.txs.length;
      await store.mirror(id, sim.s.ledger.name, fresh).catch(() => undefined);
    }));
  const flusher = setInterval(() => dirty && persist(), 400);

  try {
    if (!row.state && !opts.noAutoSeed) await sim.seed(CLIENTS.find((c) => c.id === id));
    const result = await fn(sim, row);
    clearInterval(flusher);
    await persist();
    return { state: sim.s, version, result };
  } finally {
    clearInterval(flusher);
    await saving.catch(() => undefined);
    await store.release(id, leaseId);
  }
}

/** Read the latest state; opportunistically advance the clock (chain confirmations, settlements). */
export async function readTenant(id: string, since?: number) {
  const store = getStore();
  let row = await store.get(id);
  if (!row) {
    await store.upsertMeta(presetMetas());
    row = await store.get(id);
    if (!row) throw new HttpError(404, "Unknown workspace");
  }
  const stale = !row.state || Date.now() - (row.state.tickAt ?? 0) > 2_000;
  if (stale) {
    const r = await withTenant(
      id,
      async (sim) => {
        const elapsed = Date.now() - (sim.s.tickAt ?? Date.now());
        sim.s.tickAt = Date.now();
        await sim.tick(Math.min(10, elapsed / 2_000));
      },
      { wait: row.state ? 0 : 25_000 }
    ).catch(() => null);
    if (r) return { version: r.version, state: r.state };
    row = (await store.get(id)) ?? row;
  }
  if (since !== undefined && since === row.version) return { version: row.version, unchanged: true as const };
  return { version: row.version, state: row.state };
}

export async function createTenant(input: { name: string; segment: string; playbookId?: string; payroll: string; accounting: string; customers: string[]; employers: string[] }) {
  const store = getStore();
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "client";
  const id = `${slug}-${randomBytes(2).toString("hex")}`;
  await store.upsertMeta([{ id, name: input.name, segment: input.segment, playbook_id: input.playbookId ?? null, preset: false }]);
  const preset = CLIENTS.find((c) => c.id === input.playbookId);
  await withTenant(
    id,
    async (sim) => {
      await sim.seed(preset, { customers: input.customers, employers: input.employers });
      sim.connect(input.payroll, "mock");
      sim.connect(input.accounting, "mock");
    },
    { noAutoSeed: true }
  );
  return id;
}
