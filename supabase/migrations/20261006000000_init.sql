-- Formance Lab persistence.
-- tenants: one row per client workspace. `state` is the simulator snapshot (ledger, customers,
--   integrations, requests...). Writes are serialized per tenant with a short lease.
-- ledger_transactions: append-only mirror of every committed ledger transaction, queryable in SQL.
-- app_config: small key/value store (e.g. deployed testnet token address).
-- All access goes through Next.js route handlers using the service role; RLS blocks direct access.

create table if not exists public.tenants (
  id text primary key,
  name text not null,
  segment text not null default '',
  playbook_id text,
  preset boolean not null default false,
  state jsonb,
  version integer not null default 0,
  lease_id text,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ledger_transactions (
  tenant_id text not null references public.tenants(id) on delete cascade,
  ledger text not null,
  id integer not null,
  "timestamp" timestamptz not null,
  reference text,
  type text,
  postings jsonb not null,
  metadata jsonb not null default '{}'::jsonb,
  remote_id text,
  chain_tx_hash text,
  created_at timestamptz not null default now(),
  primary key (tenant_id, ledger, id)
);
create index if not exists ledger_transactions_tenant_time on public.ledger_transactions (tenant_id, "timestamp" desc);

create table if not exists public.app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.tenants enable row level security;
alter table public.ledger_transactions enable row level security;
alter table public.app_config enable row level security;
