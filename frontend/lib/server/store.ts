// Tenant persistence behind one interface: Supabase when configured, process memory otherwise.
// Writes are serialized per tenant with a short lease so concurrent viewers/commands can't clobber state.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SimState } from "@/lib/sim";
import type { Tx } from "@/lib/ledger";

export type TenantRow = { id: string; name: string; segment: string; playbook_id: string | null; preset: boolean; state: SimState | null; version: number };
export type TenantMeta = Omit<TenantRow, "state" | "version">;

export interface TenantStore {
  kind: "supabase" | "memory";
  list(): Promise<TenantMeta[]>;
  upsertMeta(rows: TenantMeta[]): Promise<void>;
  get(id: string): Promise<TenantRow | null>;
  acquire(id: string, leaseId: string, ms: number): Promise<TenantRow | null>;
  save(id: string, leaseId: string, state: SimState, version: number): Promise<boolean>;
  release(id: string, leaseId: string): Promise<void>;
  mirror(id: string, ledger: string, txs: Tx[]): Promise<void>;
  config<T>(key: string): Promise<T | null>;
  setConfig(key: string, value: unknown): Promise<void>;
}

class SupabaseStore implements TenantStore {
  kind = "supabase" as const;
  constructor(private db: SupabaseClient) {}

  async list() {
    const { data, error } = await this.db.from("tenants").select("id,name,segment,playbook_id,preset").order("created_at");
    if (error) throw error;
    return data as TenantMeta[];
  }
  async upsertMeta(rows: TenantMeta[]) {
    const { error } = await this.db.from("tenants").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    if (error) throw error;
  }
  async get(id: string) {
    const { data, error } = await this.db.from("tenants").select("id,name,segment,playbook_id,preset,state,version").eq("id", id).maybeSingle();
    if (error) throw error;
    return data as TenantRow | null;
  }
  async acquire(id: string, leaseId: string, ms: number) {
    const now = new Date().toISOString();
    const { data, error } = await this.db
      .from("tenants")
      .update({ lease_id: leaseId, lease_until: new Date(Date.now() + ms).toISOString() })
      .eq("id", id)
      .or(`lease_until.is.null,lease_until.lt.${now}`)
      .select("id,name,segment,playbook_id,preset,state,version")
      .maybeSingle();
    if (error) throw error;
    return data as TenantRow | null;
  }
  async save(id: string, leaseId: string, state: SimState, version: number) {
    const { data, error } = await this.db
      .from("tenants")
      .update({ state, version, updated_at: new Date().toISOString(), lease_until: new Date(Date.now() + 60_000).toISOString() })
      .eq("id", id)
      .eq("lease_id", leaseId)
      .select("id");
    if (error) throw error;
    return Boolean(data?.length);
  }
  async release(id: string, leaseId: string) {
    await this.db.from("tenants").update({ lease_id: null, lease_until: null }).eq("id", id).eq("lease_id", leaseId);
  }
  async mirror(id: string, ledger: string, txs: Tx[]) {
    if (!txs.length) return;
    const rows = txs.map((t) => ({
      tenant_id: id,
      ledger,
      id: t.id,
      timestamp: t.timestamp,
      reference: t.reference ?? null,
      type: t.metadata.type ?? null,
      postings: t.postings,
      metadata: t.metadata,
      remote_id: t.remoteId ?? null,
      chain_tx_hash: t.metadata.tx_hash ?? (t.reference?.startsWith("0x") ? t.reference : null),
    }));
    await this.db.from("ledger_transactions").upsert(rows, { onConflict: "tenant_id,ledger,id", ignoreDuplicates: true });
  }
  async config<T>(key: string) {
    const { data } = await this.db.from("app_config").select("value").eq("key", key).maybeSingle();
    return (data?.value as T) ?? null;
  }
  async setConfig(key: string, value: unknown) {
    await this.db.from("app_config").upsert({ key, value, updated_at: new Date().toISOString() });
  }
}

type MemRow = TenantRow & { lease?: string; leaseUntil?: number };
const g = globalThis as unknown as { __lab?: { rows: Map<string, MemRow>; cfg: Map<string, unknown> } };
class MemoryStore implements TenantStore {
  kind = "memory" as const;
  private m = (g.__lab ??= { rows: new Map(), cfg: new Map() });
  async list() {
    return [...this.m.rows.values()].map(({ id, name, segment, playbook_id, preset }) => ({ id, name, segment, playbook_id, preset }));
  }
  async upsertMeta(rows: TenantMeta[]) {
    for (const r of rows) if (!this.m.rows.has(r.id)) this.m.rows.set(r.id, { ...r, state: null, version: 0 });
  }
  async get(id: string) {
    const r = this.m.rows.get(id);
    return r ? structuredClone({ ...r, lease: undefined, leaseUntil: undefined }) : null;
  }
  async acquire(id: string, leaseId: string, ms: number) {
    const r = this.m.rows.get(id);
    if (!r || (r.leaseUntil && r.leaseUntil > Date.now())) return null;
    r.lease = leaseId;
    r.leaseUntil = Date.now() + ms;
    return structuredClone({ ...r, lease: undefined, leaseUntil: undefined });
  }
  async save(id: string, leaseId: string, state: SimState, version: number) {
    const r = this.m.rows.get(id);
    if (!r || r.lease !== leaseId) return false;
    r.state = structuredClone(state);
    r.version = version;
    return true;
  }
  async release(id: string, leaseId: string) {
    const r = this.m.rows.get(id);
    if (r?.lease === leaseId) r.leaseUntil = 0;
  }
  async mirror() {}
  async config<T>(key: string) {
    return (this.m.cfg.get(key) as T) ?? null;
  }
  async setConfig(key: string, value: unknown) {
    this.m.cfg.set(key, value);
  }
}

let store: TenantStore | null = null;
export function getStore(): TenantStore {
  if (store) return store;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  store = url && key ? new SupabaseStore(createClient(url, key, { auth: { persistSession: false } })) : new MemoryStore();
  return store;
}
