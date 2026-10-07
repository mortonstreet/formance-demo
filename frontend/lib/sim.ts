// The "customer application" around the ledger: users, wallets, simulated payment providers,
// a simulated Base Sepolia testnet, continuous reconciliation and failure injection.
// Every money movement goes through the ledger (local engine, and Formance when configured).

import * as L from "./ledger";
import { buildJournal, type AccountingSystem, type Journal } from "./accounting";
import { CLIENTS, INTEGRATIONS, mockDirectory, type ClientPreset, type Employer } from "./clients";

export const USD = "USD/2";
export const EUR = "EUR/2";
export const USDC = "USDC/6";
export const WALLET_ASSETS = [USD, USDC, EUR];
export const BTC = "BTC/8";
export const ETH = "ETH/8";
export const CRYPTO_ASSETS = [BTC, ETH];
/** Reference prices (USD) the simulated exchange trades around. */
export const SPOT: Record<string, number> = { BTC: 65_540, ETH: 3_200 };
export const EXCHANGE_FEE_BPS = 26;

export type ProviderKind = "psp" | "bank" | "chain" | "card" | "exchange";
export type Provider = {
  id: string;
  name: string;
  kind: ProviderKind;
  assets: string[];
  blurb: string;
  enabled: boolean;
};

export const PROVIDER_CATALOG: Provider[] = [
  { id: "stripe", name: "Stripe", kind: "psp", assets: [USD], blurb: "Card pay-ins", enabled: true },
  { id: "ach", name: "Partner Bank · ACH", kind: "bank", assets: [USD], blurb: "Bank deposits & payouts", enabled: true },
  { id: "base-sepolia", name: "Base Sepolia", kind: "chain", assets: [USDC], blurb: "USDC on testnet", enabled: true },
  { id: "visa", name: "Visa", kind: "card", assets: [USD], blurb: "Card authorizations", enabled: true },
  { id: "wise", name: "Wise", kind: "bank", assets: [EUR, USD], blurb: "EUR collection & payouts", enabled: false },
  { id: "adyen", name: "Adyen", kind: "psp", assets: [USD, EUR], blurb: "Global card acquiring", enabled: false },
  { id: "solana-devnet", name: "Solana Devnet", kind: "chain", assets: [USDC], blurb: "USDC on devnet", enabled: false },
  { id: "kraken", name: "Kraken Pro", kind: "exchange", assets: [USD, BTC, ETH], blurb: "Orders, conversions, balances", enabled: false },
];

export type User = {
  id: string;
  name: string;
  createdAt: string;
  type?: "individual" | "business";
  email?: string;
  country?: string;
};

export type Connection = { status: "mock" | "live"; account: string; accountId: string; connectedAt: string };

export type PayrollLine = { employeeId: string; name: string; gross: number; payout: "USDC" | "USD"; amount: number; asset: string; account: string; ref?: string };
export type PayrollRun = {
  id: string;
  at: string;
  employerId: string;
  employer: string;
  provider: string;
  period: string;
  lines: PayrollLine[];
  gross: number; // USD minor
  fee: number; // USD minor
  status: "running" | "paying" | "completed" | "failed";
  txIds: number[];
  journalId?: string;
  payload: unknown;
  error?: string;
};

export type Client = { id: string; name: string; segment: string; playbookId?: string };

export type ProviderRecord = {
  id: string;
  providerId: string;
  providerName: string;
  ref: string;
  kind: string;
  asset: string;
  amount: number;
  status: "pending" | "succeeded" | "confirmed" | "dropped";
  at: string;
  account?: string;
  chain?: { hash: string; block: number; network: string; to?: string; live?: boolean; url?: string; confirmations?: number };
  settleAtBlock?: number;
  dropAtBlock?: number;
  inFlightTxId?: number;
  order?: { pair: string; side: "buy" | "sell"; volume: number; volumeExec: number; asset: string; price: number; fee: number };
};

export type ExceptionType = "AMOUNT_MISMATCH" | "MISSING_IN_LEDGER" | "MISSING_AT_PROVIDER" | "DUPLICATE_PREVENTED";
export type ReconException = {
  id: string;
  type: ExceptionType;
  providerId: string;
  providerName: string;
  ref: string;
  asset: string;
  expected: number; // what the ledger believes
  observed: number; // what the provider reports
  status: "OPEN" | "RESOLVED" | "PREVENTED";
  detectedAt: string;
  account?: string;
  ledgerTxId?: number;
  resolution?: string;
  resolutionTxId?: number;
};

export type Hold = {
  id: string;
  userId: string;
  merchant: string;
  amount: number;
  interchange?: number;
  status: "AUTHORIZED" | "SETTLED" | "VOIDED" | "REFUNDED";
  txIds: number[];
};

export type Activity = {
  id: number;
  at: string;
  level: "info" | "ok" | "warn" | "error";
  title: string;
  detail?: string;
  txIds?: number[];
};

export type Request = {
  id: string;
  at: string;
  customerId?: string;
  customer: string;
  op: string;
  amount?: number;
  asset?: string;
  rail?: string;
  status: "pending" | "posted" | "rejected";
  txIds: number[];
  error?: string;
  ms?: number;
};

/** A serializable command: the client sends it, the server executes it against the tenant's Sim. */
export type Call = { method: CallMethod; args: unknown[] };
export const CALLABLE = ["deposit", "send", "convert", "withdraw", "authorize", "settle", "void", "refund", "chargeFee", "resolve", "revertTx", "trade"] as const;
export type CallMethod = (typeof CALLABLE)[number];
export const call = (method: CallMethod, ...args: unknown[]): Call => ({ method, args });

export type RequestSpec = {
  customerId?: string;
  customer?: string;
  op: string;
  amount?: number;
  asset?: string;
  rail?: string;
  call?: Call;
  run?: () => Promise<unknown>; // server-internal multi-step flows only
};

/* ---------- injected dependencies (server provides real ones; defaults are in-process simulations) ---------- */
export interface LedgerRemote {
  createTransaction(ledger: string, input: L.TxInput): Promise<string>;
  revert(ledger: string, id: string): Promise<string>;
}
export type ChainReceipt = { status: "pending" | "success" | "reverted"; block?: number; amount?: number };
export interface ChainAdapter {
  live: boolean;
  network: string;
  address: string;
  token: string;
  explorerTx(hash: string): string;
  blockNumber(): Promise<number>;
  transfer(to: string, amount: bigint): Promise<string>;
  mint(to: string, amount: bigint): Promise<string>;
  receipt(hash: string): Promise<ChainReceipt>;
}
export interface AccountingAdapter {
  pushQuickBooks(input: { docNumber: string; privateNote: string; lines: Journal["lines"] }): Promise<{ id: string; url: string }>;
}
export type SimDeps = {
  remote?: LedgerRemote;
  chain?: ChainAdapter;
  accounting?: AccountingAdapter;
  delay?: number;
  onChange?: () => void;
};

export type SimState = {
  version: 3;
  client: Client;
  integrations: Record<string, Connection>;
  employers: Employer[];
  payrollRuns: PayrollRun[];
  journals: Journal[];
  journaledTxIds: number[];
  requests: Request[];
  ledger: L.LedgerState;
  users: User[];
  providers: Provider[];
  records: ProviderRecord[];
  exceptions: ReconException[];
  holds: Hold[];
  activity: Activity[];
  block: number;
  remote: { enabled: boolean; ledger: string | null };
  lastTxIds: number[];
  tickAt?: number;
};

export const FX: Record<string, number> = {
  "USD>USDC": 1,
  "USDC>USD": 1,
  "USD>EUR": 0.92,
  "EUR>USD": 1.087,
  "EUR>USDC": 1.087,
  "USDC>EUR": 0.92,
};
export const FX_SPREAD = 0.0025;
export const INTERCHANGE = 0.015;

export const acct = {
  wallet: (u: string) => `users:${u}:wallet`,
  holds: (u: string) => `users:${u}:card:holds`,
  operating: "platform:treasury:operating",
  fx: "platform:fx:liquidity",
  feeRevenue: "platform:revenue:fees",
  fxRevenue: "platform:revenue:fx",
  interchange: "platform:revenue:interchange",
  visaPayable: "networks:visa:payable",
  inFlight: (p: string) => `platform:payouts:${p}:in-flight`,
  suspense: (p: string) => `platform:suspense:${p}`,
  procFees: "platform:expenses:processing-fees",
  exchange: (asset: string) => `exchanges:kraken:${L.code(asset).toLowerCase()}`,
  exchangeFees: "exchanges:kraken:fees",
};

export const PAYROLL = {
  treasury: "payroll:treasury:usdc",
  fx: "payroll:fx:usd",
  fees: "payroll:revenue:fees",
  employer: (e: string) => `payroll:employers:${e}:available`,
  employee: (e: string, id: string, asset: string) => `payroll:employees:${e}:${id.replace("_", "-")}:${L.code(asset).toLowerCase()}`,
};
export const PAYROLL_FEE = 0.005;
export const CHAIN_CONFIRMATIONS = 2;

const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";

export function initialState(client: Client = { id: "toku", name: "Toku", segment: "Stablecoin payroll", playbookId: "toku" }): SimState {
  return {
    version: 3,
    client,
    integrations: {},
    employers: [],
    payrollRuns: [],
    journals: [],
    journaledTxIds: [],
    requests: [],
    ledger: L.emptyLedger("local"),
    users: [],
    providers: PROVIDER_CATALOG.map((p) => ({ ...p })),
    records: [],
    exceptions: [],
    holds: [],
    activity: [],
    block: 18_420_133,
    remote: { enabled: false, ledger: null },
    lastTxIds: [],
  };
}

type Listener = () => void;

export class Sim {
  s: SimState;
  private listeners = new Set<Listener>();
  private queue: Promise<unknown> = Promise.resolve();
  private snapshot = 0;

  deps: SimDeps;

  constructor(state?: SimState, deps: SimDeps = {}) {
    this.s = state ?? initialState();
    this.deps = deps;
    // Workspaces saved before a connector existed pick it up (disabled) on load.
    for (const p of PROVIDER_CATALOG) if (!this.s.providers.some((x) => x.id === p.id)) this.s.providers.push({ ...p });
  }

  /* ---------- store plumbing ---------- */
  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.snapshot;
  emit() {
    this.deps.onChange?.();
    this.snapshot++;
    this.listeners.forEach((l) => l());
  }

  /** Serialize all ledger writes so remote + local stay in the same order. */
  private run<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => undefined);
    return p;
  }

  log(level: Activity["level"], title: string, detail?: string, txIds?: number[]) {
    this.s.activity.unshift({ id: Date.now() + Math.random(), at: new Date().toISOString(), level, title, detail, txIds });
    this.s.activity = this.s.activity.slice(0, 200);
  }

  /** The real chain adapter, when this provider settles on a live testnet. */
  private liveChain(providerId: string) {
    const c = this.deps.chain;
    return c?.live && providerId === "base-sepolia" ? c : null;
  }

  provider(id: string) {
    return this.s.providers.find((p) => p.id === id)!;
  }

  /* ---------- ledger writes ---------- */
  private get ledgerRemote() {
    if (!this.s.remote.enabled || !this.s.remote.ledger) return null;
    if (!this.deps.remote) throw new L.LedgerError("REMOTE", "Formance stack is not configured on the server");
    return { api: this.deps.remote, ledger: this.s.remote.ledger };
  }

  post(input: L.TxInput, opts: { remoteDecides?: boolean } = {}): Promise<L.Tx> {
    return this.run(async () => {
      let remoteId: string | undefined;
      const r = this.ledgerRemote;
      if (r) {
        // Fail fast locally with identical semantics, unless we want Formance itself to be the one rejecting.
        if (!opts.remoteDecides) L.check(this.s.ledger, input);
        remoteId = await r.api.createTransaction(r.ledger, input);
      }
      const tx = L.commit(this.s.ledger, input, remoteId);
      this.s.lastTxIds = [tx.id];
      return tx;
    });
  }

  revertTx(id: number, metadata: L.Metadata = {}): Promise<L.Tx> {
    return this.run(async () => {
      L.revertInput(this.s.ledger, id, metadata); // validates
      let remoteId: string | undefined;
      const original = this.s.ledger.txs[id];
      const r = this.ledgerRemote;
      if (r && original.remoteId) remoteId = await r.api.revert(r.ledger, original.remoteId);
      const tx = L.revert(this.s.ledger, id, metadata, remoteId);
      this.s.lastTxIds = [tx.id];
      return tx;
    });
  }

  /** Run an action, log failures as ledger rejections, persist + notify. */
  async act<T>(title: string, fn: () => Promise<T>): Promise<T | undefined> {
    try {
      const out = await fn();
      this.reconcile();
      return out;
    } catch (e) {
      const err = e as L.LedgerError;
      this.log("error", `${title} rejected by ledger`, `${err.code ?? "ERROR"} · ${err.message}`);
      return undefined;
    } finally {
      this.emit();
    }
  }

  /**
   * Submit requests through the API-like queue: rows appear as pending immediately,
   * then each is processed in order and resolves to posted (with tx ids) or rejected.
   */
  async submit(specs: RequestSpec[], opts: { delay?: number } = {}) {
    const rows = specs.map((sp) => {
      const user = this.s.users.find((u) => u.id === sp.customerId);
      const r: Request = {
        id: `req_${hex(6)}`,
        at: new Date().toISOString(),
        customerId: sp.customerId,
        customer: sp.customer ?? user?.name ?? "platform",
        op: sp.op,
        amount: sp.amount,
        asset: sp.asset,
        rail: sp.rail,
        status: "pending",
        txIds: [],
      };
      this.s.requests.unshift(r);
      return r;
    });
    this.s.requests = this.s.requests.slice(0, 300);
    this.emit();
    for (let i = 0; i < specs.length; i++) {
      const r = rows[i];
      const started = performance.now();
      const delay = opts.delay ?? this.deps.delay ?? 350 + Math.random() * 450;
      if (delay) await new Promise((res) => setTimeout(res, delay));
      const before = this.s.ledger.txs.length;
      try {
        const sp = specs[i];
        if (sp.run) await sp.run();
        else if (sp.call && (CALLABLE as readonly string[]).includes(sp.call.method)) {
          await (this[sp.call.method] as (...a: unknown[]) => Promise<unknown>)(...sp.call.args);
        } else throw new L.LedgerError("VALIDATION", "unknown command");
        r.status = "posted";
      } catch (e) {
        const err = e as L.LedgerError;
        r.status = "rejected";
        r.error = err.code ? `${err.code}: ${err.message}` : String(err.message ?? e);
      }
      r.txIds = this.s.ledger.txs.slice(before).map((t) => t.id);
      r.ms = Math.round(performance.now() - started);
      this.reconcile();
      this.emit();
    }
    return rows;
  }

  /* ---------- seed ---------- */
  async seed(preset?: ClientPreset, custom?: { customers?: string[]; employers?: string[] }, opts: { history?: boolean } = {}) {
    const p = preset ?? CLIENTS.find((c) => c.id === this.s.client.id);
    await this.post({
      postings: [{ source: "world", destination: acct.operating, amount: L.toMinor(1_000_000, USD), asset: USD }],
      reference: "seed:capital",
      metadata: { type: "capital_injection" },
    });
    await this.post({
      postings: [
        { source: "world", destination: acct.fx, amount: L.toMinor(500_000, USD), asset: USD },
        { source: "world", destination: acct.fx, amount: L.toMinor(500_000, EUR), asset: EUR },
        { source: "world", destination: acct.fx, amount: L.toMinor(500_000, USDC), asset: USDC },
        { source: "world", destination: PAYROLL.treasury, amount: L.toMinor(2_000_000, USDC), asset: USDC },
      ],
      reference: "seed:liquidity",
      metadata: { type: "liquidity_funding" },
    });

    if (!["koho", "reap"].includes(this.s.client.playbookId ?? "")) this.provider("kraken").enabled = true;
    if (p && !custom) {
      this.connect(p.payroll, "mock");
      this.connect(p.accounting, "mock");
    }
    const employerNames = custom ? (custom.employers?.length ? custom.employers : [this.s.client.name]) : p?.employers ?? [this.s.client.name];
    this.s.employers = employerNames.map((name) => ({ id: slug(name), name, employees: mockDirectory(name) }));

    const customers = custom?.customers?.length
      ? custom.customers.map((name) => ({ name, type: "business" as const, country: "US" }))
      : p?.customers ?? [{ name: "Alice Chen", type: "individual" as const, country: "US" }];
    const users = customers.map((c) => this.createUser(c.name, { type: c.type, country: c.country }));

    const specs: RequestSpec[] = [];
    users.forEach((u, i) => {
      const k = [...this.s.client.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7) / 997 + 0.55;
      const amt = Math.round(([15_840, 42_500, 9_200, 27_300][i % 4] * k) / 10) * 10;
      specs.push({ customerId: u.id, op: "Deposit", amount: L.toMinor(amt, USD), asset: USD, rail: "Partner Bank · ACH", call: call("deposit", u.id, "ach", USD, amt) });
      if (i % 2 === 0) specs.push({ customerId: u.id, op: "Deposit", amount: L.toMinor(8_200, USDC), asset: USDC, rail: "Base Sepolia", call: call("deposit", u.id, "base-sepolia", USDC, 8_200) });
    });
    if (users[0]) {
      specs.push({ customerId: users[0].id, op: "Convert → EUR", amount: L.toMinor(3_390, USD), asset: USD, rail: "Ledger", call: call("convert", users[0].id, USD, EUR, 3_390) });
      specs.push({ customerId: users[0].id, op: "Card auth · Lufthansa", amount: L.toMinor(750, USD), asset: USD, rail: "Visa", call: call("authorize", users[0].id, "Lufthansa", 750) });
    }
    if (users[1]) specs.push({ customerId: users[1].id, op: "Card auth · Uber", amount: L.toMinor(38.4, USD), asset: USD, rail: "Visa", call: call("authorize", users[1].id, "Uber", 38.4) });
    if (opts.history !== false) await this.submit(specs, { delay: 0 });
    this.reconcile();
    this.emit();
  }

  /* ---------- customer + wallet operations ---------- */
  createUser(name: string, opts: { type?: User["type"]; email?: string; country?: string } = {}): User {
    const id = `${slug(name).slice(0, 14)}-${hex(4)}`;
    const user: User = { id, name, createdAt: new Date().toISOString(), ...opts };
    this.s.users.push(user);
    L.setAccountMetadata(this.s.ledger, acct.wallet(id), {
      owner: name,
      kyc: "verified",
      customer_type: opts.type ?? "individual",
      ...(opts.country ? { country: opts.country } : {}),
      ...(opts.email ? { email: opts.email } : {}),
    });
    return user;
  }

  private record(r: Omit<ProviderRecord, "id" | "at" | "providerName"> & { providerName?: string }) {
    const rec: ProviderRecord = {
      id: `rec_${hex(8)}`,
      at: new Date().toISOString(),
      providerName: r.providerName ?? this.provider(r.providerId)?.name ?? r.providerId,
      ...r,
    };
    this.s.records.push(rec);
    return rec;
  }

  private refFor(providerId: string) {
    const kind = this.provider(providerId)?.kind;
    if (kind === "chain") return `0x${hex(64)}`;
    if (providerId === "stripe") return `ch_${hex(16)}`;
    if (providerId === "visa") return `auth_${hex(12)}`;
    if (providerId === "adyen") return `psp_${hex(16)}`;
    return `${providerId}_${hex(12)}`;
  }

  /**
   * Customer deposit from an external rail.
   * failure: "skim"  -> provider settles 1.5% less than it reported (hidden fee)
   *          "lost"  -> provider moved the money but the webhook never reached us
   *          "dup"   -> webhook delivered twice; ledger idempotency must block the 2nd credit
   */
  async deposit(userId: string, providerId: string, asset: string, major: number, failure?: "skim" | "lost" | "dup") {
    const p = this.provider(providerId);
    const user = this.s.users.find((u) => u.id === userId)!;
    const amount = L.toMinor(major, asset);
    const observed = failure === "skim" ? Math.round(amount * 0.985) : amount;
    const live = this.liveChain(providerId);
    // On a live testnet the deposit is a real on-chain mint into the platform wallet; the tx hash is the reference.
    const ref = live ? await live.mint(live.address, BigInt(observed)) : this.refFor(providerId);
    const chain =
      p.kind === "chain"
        ? live
          ? { hash: ref, block: 0, network: p.id, to: live.address, live: true, url: live.explorerTx(ref) }
          : { hash: ref, block: this.s.block, network: p.id }
        : undefined;
    this.record({ providerId, ref, kind: "pay-in", asset, amount: observed, status: live ? "pending" : chain ? "confirmed" : "succeeded", account: acct.wallet(userId), chain });

    if (failure === "lost") {
      this.log("warn", `${p.name} webhook lost`, `${p.name} settled ${L.formatAmount(amount, asset)} (${short(ref)}) but our app never received the event. Ledger was not credited.`);
      return;
    }
    const input: L.TxInput = {
      postings: [{ source: "world", destination: acct.wallet(userId), amount, asset }],
      reference: ref,
      metadata: { type: "deposit", provider: providerId, provider_ref: ref, external_amount: String(amount), customer: user.name, ...(live ? { tx_hash: ref, network: live.network } : {}) },
    };
    const tx = await this.post(input);
    this.log("ok", `${user.name} deposited ${L.formatAmount(amount, asset)} via ${p.name}`, `@world → @${acct.wallet(userId)}`, [tx.id]);

    if (failure === "dup") {
      try {
        await this.post(input, { remoteDecides: true });
      } catch (e) {
        const err = e as L.LedgerError;
        this.s.exceptions.unshift({
          id: `exc_${hex(6)}`,
          type: "DUPLICATE_PREVENTED",
          providerId,
          providerName: p.name,
          ref,
          asset,
          expected: amount,
          observed: amount * 2,
          status: "PREVENTED",
          detectedAt: new Date().toISOString(),
          account: acct.wallet(userId),
          ledgerTxId: tx.id,
          resolution: `Idempotency key "${short(ref)}" rejected the replay (${err.code}). Customer was not double-credited.`,
        });
        this.log("warn", `Duplicate ${p.name} webhook blocked`, `Second delivery of ${short(ref)} rejected with ${err.code}. Without idempotency the customer would have received ${L.formatAmount(amount, asset)} twice.`);
      }
    }
    return tx;
  }

  async send(fromId: string, toId: string, asset: string, major: number) {
    const from = this.s.users.find((u) => u.id === fromId)!;
    const to = this.s.users.find((u) => u.id === toId)!;
    const amount = L.toMinor(major, asset);
    const tx = await this.post({
      postings: [{ source: acct.wallet(fromId), destination: acct.wallet(toId), amount, asset }],
      metadata: { type: "p2p_transfer", from: from.name, to: to.name },
    });
    this.log("ok", `${from.name} sent ${L.formatAmount(amount, asset)} to ${to.name}`, "Internal transfer: no provider involved, settles instantly on-ledger", [tx.id]);
    return tx;
  }

  async convert(userId: string, from: string, to: string, major: number) {
    const user = this.s.users.find((u) => u.id === userId)!;
    const rate = FX[`${L.code(from)}>${L.code(to)}`];
    if (!rate) throw new L.LedgerError("VALIDATION", "unsupported pair");
    const gross = L.toMinor(major, from);
    const fee = Math.round(gross * FX_SPREAD);
    const net = gross - fee;
    const out = L.toMinor((net / 10 ** L.precision(from)) * rate, to);
    const tx = await this.post({
      postings: [
        { source: acct.wallet(userId), destination: acct.fx, amount: net, asset: from },
        { source: acct.wallet(userId), destination: acct.fxRevenue, amount: fee, asset: from },
        { source: acct.fx, destination: acct.wallet(userId), amount: out, asset: to },
      ],
      metadata: { type: "fx_conversion", pair: `${L.code(from)}/${L.code(to)}`, rate: String(rate), spread: String(FX_SPREAD) },
    });
    this.log("ok", `${user.name} converted ${L.formatAmount(gross, from)} → ${L.formatAmount(out, to)}`, "3 postings, 2 assets, one atomic transaction", [tx.id]);
    return tx;
  }

  async withdraw(userId: string, providerId: string, asset: string, major: number, destination: string, failure?: "drop") {
    return this.payout(acct.wallet(userId), providerId, asset, L.toMinor(major, asset), destination, { failure });
  }

  /** Two-phase payout: account → in-flight now, in-flight → @world when the rail confirms. */
  async payout(account: string, providerId: string, asset: string, amount: number, destination: string, opts: { failure?: "drop"; meta?: L.Metadata } = {}) {
    const p = this.provider(providerId);
    const postings = [{ source: account, destination: acct.inFlight(providerId), amount, asset }];
    const live = !opts.failure && /^0x[0-9a-fA-F]{40}$/.test(destination) ? this.liveChain(providerId) : null;
    let ref = this.refFor(providerId);
    if (live) {
      L.check(this.s.ledger, { postings }); // never broadcast a transfer the ledger would reject
      ref = await live.transfer(destination, BigInt(amount));
    }
    const tx = await this.post({
      postings,
      reference: ref,
      metadata: { type: "payout", provider: providerId, provider_ref: ref, external_amount: String(amount), destination, ...(live ? { tx_hash: ref, network: live.network } : {}), ...(opts.meta ?? {}) },
    });
    const isChain = p.kind === "chain";
    this.record({
      providerId,
      ref,
      kind: "payout",
      asset,
      amount,
      status: "pending",
      account,
      chain: isChain
        ? live
          ? { hash: ref, block: 0, network: p.id, to: destination, live: true, url: live.explorerTx(ref) }
          : { hash: ref, block: this.s.block + 1, network: p.id, to: destination }
        : undefined,
      settleAtBlock: this.s.block + (isChain ? 4 : 3),
      dropAtBlock: opts.failure === "drop" ? this.s.block + 3 : undefined,
      inFlightTxId: tx.id,
    });
    return tx;
  }

  /** Funds arriving from an external rail into any ledger account. */
  async receive(account: string, providerId: string, asset: string, amount: number, meta: L.Metadata = {}) {
    const ref = this.refFor(providerId);
    this.record({ providerId, ref, kind: "pay-in", asset, amount, status: "succeeded", account });
    return this.post({
      postings: [{ source: "world", destination: account, amount, asset }],
      reference: ref,
      metadata: { type: "deposit", provider: providerId, provider_ref: ref, external_amount: String(amount), ...meta },
    });
  }

  async authorize(userId: string, merchant: string, major: number) {
    const user = this.s.users.find((u) => u.id === userId)!;
    const amount = L.toMinor(major, USD);
    const ref = this.refFor("visa");
    const tx = await this.post({
      postings: [{ source: acct.wallet(userId), destination: acct.holds(userId), amount, asset: USD }],
      reference: ref,
      metadata: { type: "card_authorization", provider: "visa", provider_ref: ref, external_amount: String(amount), merchant },
    });
    this.record({ providerId: "visa", ref, kind: "authorization", asset: USD, amount, status: "succeeded", account: acct.wallet(userId) });
    this.s.holds.unshift({ id: ref, userId, merchant, amount, status: "AUTHORIZED", txIds: [tx.id] });
    this.log("ok", `Card authorized: ${user.name} · ${merchant} · ${L.formatAmount(amount, USD)}`, "Available → pending hold", [tx.id]);
    return tx;
  }

  async settle(holdId: string) {
    const h = this.s.holds.find((x) => x.id === holdId)!;
    const interchange = Math.round(h.amount * INTERCHANGE);
    const tx = await this.post({
      postings: [
        { source: acct.holds(h.userId), destination: acct.visaPayable, amount: h.amount - interchange, asset: USD },
        { source: acct.holds(h.userId), destination: acct.interchange, amount: interchange, asset: USD },
      ],
      metadata: { type: "card_settlement", auth_ref: h.id, merchant: h.merchant, interchange_bps: String(INTERCHANGE * 10000) },
    });
    h.status = "SETTLED";
    h.interchange = interchange;
    h.txIds.push(tx.id);
    this.log("ok", `Card settled: ${h.merchant} ${L.formatAmount(h.amount, USD)}`, `Network payable + ${L.formatAmount(interchange, USD)} interchange revenue, split atomically`, [tx.id]);
    return tx;
  }

  async void(holdId: string) {
    const h = this.s.holds.find((x) => x.id === holdId)!;
    const tx = await this.post({
      postings: [{ source: acct.holds(h.userId), destination: acct.wallet(h.userId), amount: h.amount, asset: USD }],
      metadata: { type: "card_void", auth_ref: h.id, merchant: h.merchant },
    });
    h.status = "VOIDED";
    h.txIds.push(tx.id);
    this.log("ok", `Authorization voided: ${h.merchant}`, "Pending hold released back to available", [tx.id]);
    return tx;
  }

  async refund(holdId: string) {
    const h = this.s.holds.find((x) => x.id === holdId)!;
    const interchange = h.interchange ?? 0;
    const tx = await this.post({
      postings: [
        { source: acct.visaPayable, destination: acct.wallet(h.userId), amount: h.amount - interchange, asset: USD },
        { source: acct.interchange, destination: acct.wallet(h.userId), amount: interchange, asset: USD },
      ],
      metadata: { type: "card_refund", auth_ref: h.id, merchant: h.merchant },
    });
    h.status = "REFUNDED";
    h.txIds.push(tx.id);
    this.log("ok", `Refund: ${h.merchant} → customer ${L.formatAmount(h.amount, USD)}`, "Interchange clawed back in the same transaction", [tx.id]);
    return tx;
  }

  /**
   * Customer trade executed as a Kraken Pro spot order. The order's legs (customer funding,
   * market leg, fee, asset delivery) post as ONE atomic transaction keyed by the Kraken order
   * txid, the same fields the Formance Kraken Pro connector syncs (vol_exec, cost, fee).
   * failure "partial": Kraken fills 60% but the app booked a full fill.
   */
  async trade(userId: string, base: string, side: "buy" | "sell", usdMajor: number, failure?: "partial") {
    const user = this.s.users.find((u) => u.id === userId)!;
    const p = this.provider("kraken");
    if (!p.enabled) p.enabled = true;
    const asset = base.includes("/") ? base : `${base}/8`;
    const sym = L.code(asset);
    const price = Math.round(SPOT[sym] * (1 + (Math.random() - 0.5) * 0.004) * 100) / 100;
    const cost = L.toMinor(usdMajor, USD);
    const fee = Math.round((cost * EXCHANGE_FEE_BPS) / 10_000);
    const vol = Math.round((usdMajor / price) * 1e8);
    const txid = `O${hex(5).toUpperCase()}-${hex(5).toUpperCase()}-${hex(6).toUpperCase()}`;
    const w = acct.wallet(userId);
    const postings: L.Posting[] =
      side === "buy"
        ? [
            { source: w, destination: acct.exchange(USD), amount: cost + fee, asset: USD },
            { source: acct.exchange(USD), destination: "world", amount: cost, asset: USD },
            { source: acct.exchange(USD), destination: acct.exchangeFees, amount: fee, asset: USD },
            { source: "world", destination: acct.exchange(asset), amount: vol, asset },
            { source: acct.exchange(asset), destination: w, amount: vol, asset },
          ]
        : [
            { source: w, destination: acct.exchange(asset), amount: vol, asset },
            { source: acct.exchange(asset), destination: "world", amount: vol, asset },
            { source: "world", destination: acct.exchange(USD), amount: cost, asset: USD },
            { source: acct.exchange(USD), destination: acct.exchangeFees, amount: fee, asset: USD },
            { source: acct.exchange(USD), destination: w, amount: cost - fee, asset: USD },
          ];
    const tx = await this.post({
      postings,
      reference: txid,
      metadata: {
        type: "exchange_trade",
        provider: "kraken",
        provider_ref: txid,
        external_amount: String(cost),
        pair: `${sym}/USD`,
        side,
        vol_exec: String(vol),
        price: String(price),
        fee: String(fee),
        fee_bps: String(EXCHANGE_FEE_BPS),
        customer: user.name,
      },
    });
    const filled = failure === "partial" ? Math.round(vol * 0.6) : vol;
    const filledCost = failure === "partial" ? Math.round(cost * 0.6) : cost;
    this.record({
      providerId: "kraken",
      ref: txid,
      kind: "order",
      asset: USD,
      amount: filledCost,
      status: "succeeded",
      account: w,
      order: { pair: `${sym}/USD`, side, volume: vol, volumeExec: filled, asset, price, fee: failure === "partial" ? Math.round(fee * 0.6) : fee },
    });
    return tx;
  }

  async chargeFee(userId: string, major: number, label = "Monthly account fee") {
    const user = this.s.users.find((u) => u.id === userId)!;
    const amount = L.toMinor(major, USD);
    const tx = await this.post({
      postings: [{ source: acct.wallet(userId), destination: acct.feeRevenue, amount, asset: USD }],
      metadata: { type: "fee", label },
    });
    this.log("ok", `${label}: ${user.name} ${L.formatAmount(amount, USD)}`, "Revenue recognised on-ledger", [tx.id]);
    return tx;
  }

  /* ---------- provider simulation / testnet clock ---------- */
  async tick(steps = 1) {
    const chain = this.deps.chain?.live ? this.deps.chain : null;
    if (chain) {
      try {
        this.s.block = Math.max(this.s.block, await chain.blockNumber());
      } catch {
        /* RPC hiccup: try again next tick */
      }
    } else this.s.block += Math.max(1, Math.floor(steps));
    for (const r of this.s.records) {
      if (r.status !== "pending") continue;
      if (r.chain?.live) {
        if (!chain) continue;
        const rc = await chain.receipt(r.chain.hash).catch(() => ({ status: "pending" as const, block: undefined }));
        if (rc.status === "pending") continue;
        if (rc.status === "reverted") {
          r.status = "dropped";
          continue;
        }
        r.chain.block = rc.block!;
        // The chain is the provider of record: what the Transfer event says is what was observed.
        if (rc.amount !== undefined) r.amount = rc.amount;
        r.chain.confirmations = this.s.block - rc.block! + 1;
        if (r.chain.confirmations < CHAIN_CONFIRMATIONS) continue;
        if (r.kind === "pay-in") {
          r.status = "confirmed";
          continue;
        }
      } else if (r.dropAtBlock && this.s.block >= r.dropAtBlock) {
        r.status = "dropped";
        this.log("error", `${r.providerName}: transfer ${short(r.ref)} dropped`, `The rail never delivered ${L.formatAmount(r.amount, r.asset)}. Funds are stranded in @${acct.inFlight(r.providerId)}.`);
        continue;
      }
      if (r.chain?.live || (r.settleAtBlock && this.s.block >= r.settleAtBlock)) {
        try {
          const tx = await this.post({
            postings: [{ source: acct.inFlight(r.providerId), destination: "world", amount: r.amount, asset: r.asset }],
            reference: `${r.ref}:settled`,
            metadata: { type: "payout_settled", provider: r.providerId, provider_ref: r.ref, ...(r.chain ? { tx_hash: r.chain.hash, block: String(r.chain.block || this.s.block), ...(r.chain.live ? { network: r.chain.network } : {}) } : {}) },
          });
          r.status = r.chain ? "confirmed" : "succeeded";
          this.log("ok", `${r.providerName} confirmed payout ${short(r.ref)}`, `${L.formatAmount(r.amount, r.asset)} left the platform's books`, [tx.id]);
        } catch (e) {
          this.log("error", "Settlement posting failed", (e as Error).message);
        }
      }
    }
    for (const run of this.s.payrollRuns) {
      if (run.status !== "paying") continue;
      const recs = run.lines.map((l) => this.s.records.find((r) => r.ref === l.ref));
      if (recs.every((r) => r && r.status !== "pending")) run.status = "completed";
    }
    this.reconcile();
    this.emit();
  }

  /* ---------- reconciliation: ledger (what we believe) vs providers (what they say) ---------- */
  reconcile() {
    const txs = this.s.ledger.txs;
    const has = (ref: string, type: ExceptionType) => this.s.exceptions.some((e) => e.ref === ref && e.type === type);
    const add = (e: Omit<ReconException, "id" | "detectedAt" | "status">) => {
      this.s.exceptions.unshift({ ...e, id: `exc_${hex(6)}`, status: "OPEN", detectedAt: new Date().toISOString() });
      this.log("warn", `Reconciliation exception: ${e.type.replaceAll("_", " ").toLowerCase()}`, `${e.providerName} · ${short(e.ref)} · expected ${L.formatAmount(e.expected, e.asset)}, observed ${L.formatAmount(e.observed, e.asset)}`);
    };
    const ledgerFor = (ref: string) => txs.find((t) => t.metadata.provider_ref === ref && t.metadata.external_amount);

    for (const r of this.s.records) {
      const tx = ledgerFor(r.ref);
      if (!tx) {
        if (r.status !== "dropped" && !has(r.ref, "MISSING_IN_LEDGER"))
          add({ type: "MISSING_IN_LEDGER", providerId: r.providerId, providerName: r.providerName, ref: r.ref, asset: r.asset, expected: 0, observed: r.amount, account: r.account });
        continue;
      }
      const expected = Number(tx.metadata.external_amount);
      if (r.status === "dropped" && !tx.reverted && !has(r.ref, "MISSING_AT_PROVIDER"))
        add({ type: "MISSING_AT_PROVIDER", providerId: r.providerId, providerName: r.providerName, ref: r.ref, asset: r.asset, expected, observed: 0, account: r.account, ledgerTxId: tx.id });
      else if (r.status !== "dropped" && expected !== r.amount && !has(r.ref, "AMOUNT_MISMATCH"))
        add({ type: "AMOUNT_MISMATCH", providerId: r.providerId, providerName: r.providerName, ref: r.ref, asset: r.asset, expected, observed: r.amount, account: r.account, ledgerTxId: tx.id });
    }

    // Auto-close exceptions whose underlying condition has been fixed by a new ledger transaction.
    for (const e of this.s.exceptions) {
      if (e.status !== "OPEN") continue;
      const tx = ledgerFor(e.ref);
      if (e.type === "MISSING_IN_LEDGER" && tx) {
        e.status = "RESOLVED";
        e.resolution ??= `Ledger transaction #${tx.id} now matches the provider record`;
        e.resolutionTxId ??= tx.id;
      }
      if (e.type === "MISSING_AT_PROVIDER" && tx?.reverted) {
        e.status = "RESOLVED";
        e.resolution ??= `Original transaction #${tx.id} reverted by #${tx.revertedBy}`;
        e.resolutionTxId ??= tx.revertedBy;
      }
    }
  }

  reconStats() {
    const refs = new Set(this.s.records.map((r) => r.ref));
    const open = this.s.exceptions.filter((e) => e.status === "OPEN");
    const openRefs = new Set(open.map((e) => e.ref));
    const matched = [...refs].filter((r) => !openRefs.has(r)).length;
    return { total: refs.size, matched, open: open.length, prevented: this.s.exceptions.filter((e) => e.status === "PREVENTED").length };
  }

  /* ---------- exception resolution: always a NEW transaction, never an edit ---------- */
  async resolve(excId: string, how: "suspense" | "clawback" | "absorb" | "replay" | "revert") {
    const e = this.s.exceptions.find((x) => x.id === excId)!;
    const diff = e.expected - e.observed;
    let tx: L.Tx | undefined;
    const meta = { type: "reconciliation_adjustment", exception: e.id, provider_ref: e.ref, resolution: how };

    if (how === "replay") {
      const rec = this.s.records.find((r) => r.ref === e.ref)!;
      const user = this.s.users.find((u) => rec.account === acct.wallet(u.id));
      tx = await this.post({
        postings: [{ source: "world", destination: rec.account!, amount: rec.amount, asset: rec.asset }],
        reference: rec.ref,
        metadata: { type: "deposit", provider: rec.providerId, provider_ref: rec.ref, external_amount: String(rec.amount), customer: user?.name ?? "", replayed: "true" },
      });
      e.resolution = `Webhook replayed with idempotency key ${short(e.ref)}. Safe to retry: a second replay would be rejected.`;
    } else if (how === "revert") {
      tx = await this.revertTx(e.ledgerTxId!, { reason: "rail_dropped_transfer", exception: e.id });
      e.resolution = `Ledger transaction #${e.ledgerTxId} reverted. Funds returned from in-flight to the customer.`;
    } else if (how === "suspense") {
      tx = await this.post({
        postings: [{ source: "world", destination: acct.suspense(slug(e.providerId)), amount: Math.abs(diff), asset: e.asset }],
        metadata: { ...meta, note: `Receivable: ${e.providerName} owes the difference` },
      });
      e.resolution = `${L.formatAmount(Math.abs(diff), e.asset)} moved to @${acct.suspense(slug(e.providerId))} pending a claim against ${e.providerName}.`;
    } else if (how === "clawback") {
      tx = await this.post({ postings: [{ source: e.account!, destination: "world", amount: diff, asset: e.asset }], metadata: meta });
      e.resolution = `Customer balance corrected by ${L.formatAmount(diff, e.asset)} to match what ${e.providerName} actually settled.`;
    } else if (how === "absorb") {
      tx = await this.post({ postings: [{ source: acct.operating, destination: acct.procFees, amount: diff, asset: e.asset }], metadata: meta });
      e.resolution = `Platform absorbed ${L.formatAmount(diff, e.asset)} as a processing-fee expense. Customer balance unchanged.`;
    }
    e.status = "RESOLVED";
    e.resolutionTxId = tx?.id;
    this.log("ok", `Exception ${e.id} resolved`, e.resolution, tx ? [tx.id] : undefined);
    return tx;
  }

  enableProvider(id: string) {
    const p = this.provider(id);
    p.enabled = true;
    this.log("ok", `Connector added: ${p.name}`, `Same ledger, same reconciliation. ${p.name} events now flow through the unified payments model.`);
    this.emit();
  }

  /* ---------- integrations ---------- */
  connect(id: string, status: "mock" | "live", account?: string, accountId?: string) {
    const def = INTEGRATIONS.find((i) => i.id === id);
    if (!def) return;
    if (def.category === "accounting") {
      for (const other of INTEGRATIONS) if (other.category === "accounting" && other.id !== id) delete this.s.integrations[other.id];
    }
    this.s.integrations[id] = {
      status,
      account: account ?? `${this.s.client.name}${status === "mock" ? " · sandbox" : ""}`,
      accountId: accountId ?? `${id.slice(0, 2)}_${hex(10)}`,
      connectedAt: new Date().toISOString(),
    };
    this.emit();
  }

  disconnect(id: string) {
    delete this.s.integrations[id];
    this.emit();
  }

  connected(category: "payroll" | "accounting") {
    const def = INTEGRATIONS.find((i) => i.category === category && this.s.integrations[i.id]);
    return def ? { def, conn: this.s.integrations[def.id] } : null;
  }

  /* ---------- payroll: payroll provider → ledger → on-chain / ACH payouts → GL ---------- */
  syncDirectory(employerId: string) {
    const e = this.s.employers.find((x) => x.id === employerId);
    if (e) e.employees = mockDirectory(e.name, e.employees.length || 6);
    this.emit();
  }

  async runPayroll(employerId: string, period: string) {
    const src = this.connected("payroll");
    const employer = this.s.employers.find((x) => x.id === employerId)!;
    if (!src || !employer) return;
    const lines: PayrollLine[] = employer.employees.map((emp) => {
      const asset = emp.payout === "USDC" ? USDC : USD;
      return { employeeId: emp.id, name: emp.name, gross: emp.gross, payout: emp.payout, asset, amount: L.toMinor(emp.gross, asset), account: PAYROLL.employee(employer.id, emp.id, asset) };
    });
    const gross = L.toMinor(lines.reduce((a, l) => a + l.gross, 0), USD);
    const fee = Math.round(gross * PAYROLL_FEE);
    const runId = `pr_${hex(6)}`;
    const payload = {
      id: `${src.def.id}_${hex(10)}`,
      source: src.def.name,
      company: { id: src.conn.accountId, name: employer.name },
      pay_period: period,
      check_date: new Date().toISOString().slice(0, 10),
      currency: "USD",
      employees: employer.employees.map((e) => ({
        id: e.id,
        name: e.name,
        title: e.role,
        country: e.country,
        gross_pay: e.gross.toFixed(2),
        disbursement: e.payout === "USDC" ? { method: "stablecoin", asset: "USDC", network: "base-sepolia", wallet: e.wallet } : { method: "ach", account: "••••" + e.id.slice(-3) },
      })),
    };
    const run: PayrollRun = { id: runId, at: new Date().toISOString(), employerId, employer: employer.name, provider: src.def.name, period, lines, gross, fee, status: "running", txIds: [], payload };
    this.s.payrollRuns.unshift(run);
    this.emit();

    const usdcLines = lines.filter((l) => l.payout === "USDC");
    const usdLines = lines.filter((l) => l.payout === "USD");
    const usdcNeeded = usdcLines.reduce((a, l) => a + l.amount, 0);
    const meta = { payroll_run: runId, employer: employer.name };
    const specs: RequestSpec[] = [
      {
        customer: employer.name,
        op: `Payroll funding · ${run.provider}`,
        amount: gross + fee,
        asset: USD,
        rail: "Partner Bank · ACH",
        run: () => this.receive(PAYROLL.employer(employer.id), "ach", USD, gross + fee, { ...meta, type: "payroll_funding" }),
      },
      {
        customer: employer.name,
        op: `Payroll run · ${lines.length} employees`,
        amount: gross,
        asset: USD,
        rail: "Ledger",
        run: () =>
          this.post({
            postings: [
              { source: PAYROLL.employer(employer.id), destination: PAYROLL.fees, amount: fee, asset: USD },
              ...(usdcNeeded ? [{ source: PAYROLL.employer(employer.id), destination: PAYROLL.fx, amount: usdcNeeded / 10 ** 4, asset: USD }] : []),
              ...usdcLines.map((l) => ({ source: PAYROLL.treasury, destination: l.account, amount: l.amount, asset: USDC })),
              ...usdLines.map((l) => ({ source: PAYROLL.employer(employer.id), destination: l.account, amount: l.amount, asset: USD })),
            ],
            reference: `${runId}:run`,
            metadata: { ...meta, type: "payroll_run", employees: String(lines.length) },
          }),
      },
      ...lines.map((l) => ({
        customer: l.name,
        op: `Payout · ${l.payout === "USDC" ? "USDC" : "ACH"}`,
        amount: l.amount,
        asset: l.asset,
        rail: l.payout === "USDC" ? "Base Sepolia" : "Partner Bank · ACH",
        run: async () => {
          const emp = employer.employees.find((e) => e.id === l.employeeId)!;
          const tx = await this.payout(l.account, l.payout === "USDC" ? "base-sepolia" : "ach", l.asset, l.amount, l.payout === "USDC" ? emp.wallet : "ach", { meta: { ...meta, employee: l.name } });
          l.ref = tx.reference;
          return tx;
        },
      })),
    ];
    const rows = await this.submit(specs);
    run.txIds = rows.flatMap((r) => r.txIds);
    if (rows.some((r) => r.status === "rejected")) {
      run.status = "failed";
      run.error = rows.find((r) => r.status === "rejected")?.error;
    } else {
      run.status = "paying";
      const j = this.createJournal(run.txIds, `Payroll ${runId} · ${employer.name}`);
      run.journalId = j.id;
      if (this.connected("accounting")) await this.pushJournal(j.id);
    }
    this.emit();
    return run;
  }

  /* ---------- general ledger export ---------- */
  unpostedTxIds() {
    const done = new Set(this.s.journaledTxIds);
    return this.s.ledger.txs.filter((t) => !done.has(t.id)).map((t) => t.id);
  }

  createJournal(txIds: number[], source: string): Journal {
    const n = this.s.journals.length + 1;
    const j: Journal = {
      id: `JE-${String(n).padStart(4, "0")}`,
      at: new Date().toISOString(),
      source,
      txIds,
      lines: buildJournal(txIds.map((id) => this.s.ledger.txs[id])),
      status: "draft",
    };
    this.s.journals.unshift(j);
    this.s.journaledTxIds.push(...txIds);
    this.emit();
    return j;
  }

  async pushJournal(id: string) {
    const j = this.s.journals.find((x) => x.id === id);
    const target = this.connected("accounting");
    if (!j || !target) return;
    j.system = target.def.id as AccountingSystem;
    j.mode = target.conn.status;
    j.status = "pushing";
    j.error = undefined;
    this.emit();
    try {
      if (target.conn.status === "live" && target.def.id === "quickbooks") {
        if (!this.deps.accounting) throw new Error("QuickBooks is only reachable from the server");
        const r = await this.deps.accounting.pushQuickBooks({ docNumber: j.id, privateNote: `${j.source} · ledger txs ${j.txIds.map((t) => "#" + t).join(" ")}`, lines: j.lines });
        j.externalId = r.id;
        j.url = r.url;
      } else {
        await new Promise((r) => setTimeout(r, 700 + Math.random() * 500));
        j.externalId =
          target.def.id === "quickbooks" ? String(1000 + this.s.journals.length) : target.def.id === "xero" ? `MJ-${hex(8)}` : `JE${new Date().getFullYear()}${hex(5).toUpperCase()}`;
      }
      j.status = "posted";
    } catch (e) {
      j.status = "failed";
      j.error = (e as Error).message;
    }
    this.emit();
  }

  /* ---------- sample traffic ---------- */
  /** Traffic shaped by the client's business model, so a custody bank doesn't look like a neobank. */
  randomSpec(): RequestSpec | null {
    const users = this.s.users;
    if (!users.length) return null;
    const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    const u = pick(users);
    const other = users.length > 1 ? pick(users.filter((x) => x.id !== u.id)) : u;
    const amt = (lo: number, hi: number) => Math.round((lo + Math.random() * (hi - lo)) * 100) / 100;
    const business = u.type === "business";
    const merchants = business ? ["AWS", "Google Cloud", "Datadog", "Salesforce", "Lufthansa", "WeWork"] : ["Uber", "Starbucks", "Airbnb", "Apple", "Spotify", "Lyft"];
    const scale = business ? 8 : 1;
    const ops: Record<string, () => RequestSpec> = {
      wireIn: () => { const a = amt(2_000, 25_000) * scale; return { customerId: u.id, op: business ? "Wire in" : "Deposit", amount: L.toMinor(a, USD), asset: USD, rail: "Partner Bank · ACH", call: call("deposit", u.id, "ach", USD, a) }; },
      cardIn: () => { const a = amt(100, 3_000); return { customerId: u.id, op: "Deposit", amount: L.toMinor(a, USD), asset: USD, rail: "Stripe", call: call("deposit", u.id, "stripe", USD, a) }; },
      chainIn: () => { const a = amt(250, 6_000) * scale; return { customerId: u.id, op: "USDC deposit", amount: L.toMinor(a, USDC), asset: USDC, rail: "Base Sepolia", call: call("deposit", u.id, "base-sepolia", USDC, a) }; },
      chainOut: () => { const a = amt(50, 1_500) * scale; return { customerId: u.id, op: "USDC withdrawal", amount: L.toMinor(a, USDC), asset: USDC, rail: "Base Sepolia", call: call("withdraw", u.id, "base-sepolia", USDC, a, "0x" + hex(40)) }; },
      p2p: () => { const a = amt(20, 900) * scale; return { customerId: u.id, op: `Transfer → ${other.name}`, amount: L.toMinor(a, USD), asset: USD, rail: "Ledger", call: call("send", u.id, other.id, USD, a) }; },
      toUsdc: () => { const a = amt(100, 2_000) * scale; return { customerId: u.id, op: "Convert → USDC", amount: L.toMinor(a, USD), asset: USD, rail: "Ledger", call: call("convert", u.id, USD, USDC, a) }; },
      trade: () => {
        const b = Math.random() < 0.65 ? "BTC" : "ETH";
        const heldUsd = (L.balanceOf(this.s.ledger, acct.wallet(u.id), `${b}/8`) / 1e8) * SPOT[b];
        const side = heldUsd > 100 && Math.random() < 0.45 ? "sell" : "buy";
        const cash = L.balanceOf(this.s.ledger, acct.wallet(u.id), USD) / 100;
        const a = side === "sell" ? Math.round(heldUsd * (0.2 + Math.random() * 0.4) * 100) / 100 : Math.min(amt(200, 4_000) * scale, Math.round(cash * 50) / 100);
        return { customerId: u.id, op: `${side === "buy" ? "Buy" : "Sell"} ${b} · Kraken`, amount: L.toMinor(a, USD), asset: USD, rail: "Kraken Pro", call: call("trade", u.id, b, side, a) }; },
      card: () => { const a = amt(6, business ? 2_500 : 180); const m = pick(merchants); return { customerId: u.id, op: `Card auth · ${m}`, amount: L.toMinor(a, USD), asset: USD, rail: "Visa", call: call("authorize", u.id, m, a) }; },
    };
    const PROFILES: Record<string, [keyof typeof ops, number][]> = {
      cards: [["card", 40], ["cardIn", 20], ["wireIn", 10], ["p2p", 20], ["toUsdc", 5], ["chainOut", 5]],
      stablecoin: [["chainIn", 25], ["chainOut", 20], ["toUsdc", 20], ["wireIn", 15], ["p2p", 10], ["trade", 5], ["card", 5]],
      custody: [["wireIn", 25], ["chainIn", 20], ["chainOut", 15], ["trade", 20], ["toUsdc", 10], ["p2p", 10]],
    };
    const id = this.s.client.playbookId ?? "";
    const profile = PROFILES[["koho", "reap"].includes(id) ? "cards" : ["custodia", "crypto-finance"].includes(id) ? "custody" : "stablecoin"];
    const open = this.s.holds.filter((h) => h.status === "AUTHORIZED");
    if (open.length && Math.random() < (profile === PROFILES.cards ? 0.35 : 0.2)) {
      const h = pick(open);
      return { customerId: h.userId, op: `Settle · ${h.merchant}`, amount: h.amount, asset: USD, rail: "Visa", call: call("settle", h.id) };
    }
    let r = Math.random() * profile.reduce((a, [, w]) => a + w, 0);
    for (const [k, w] of profile) if ((r -= w) <= 0) return ops[k]();
    return ops.p2p();
  }

  /* ---------- scenario runner (P1 account playbooks) ---------- */
  async runScenarioStep(step: ScenarioStep, ctx: { runId: string; index: number; accountId: string; mismatch: boolean }) {
    const ref = `${ctx.accountId}-${ctx.runId}-${ctx.index}`;
    const meta: L.Metadata = { type: step.title.toLowerCase(), scenario: ctx.accountId, run: ctx.runId, step: step.title };
    if (step.external) meta.provider_ref = ref;
    if (step.external) meta.external_amount = String(step.external.amount);
    const tx = await this.post({ postings: step.postings, reference: ref, metadata: meta });
    if (step.external) {
      const observed = ctx.mismatch ? Math.round(step.external.amount * 0.985) : step.external.amount;
      this.record({
        providerId: `${ctx.accountId}:${slug(step.external.provider)}`,
        providerName: step.external.provider,
        ref,
        kind: step.external.kind,
        asset: step.external.asset,
        amount: observed,
        status: "succeeded",
        account: step.external.account,
      });
    }
    this.reconcile();
    this.emit();
    return tx;
  }
}

export type ScenarioStep = {
  title: string;
  detail: string;
  postings: L.Posting[];
  external?: { provider: string; kind: string; asset: string; amount: number; account?: string };
};

/** Confirmations for a chain record: real (from receipts) or simulated (block distance), with the target. */
export function confirmations(r: ProviderRecord, block: number): { n: number; of: number } | null {
  if (!r.chain) return null;
  if (r.chain.live) return { n: r.chain.confirmations ?? 0, of: CHAIN_CONFIRMATIONS };
  const of = r.settleAtBlock ? r.settleAtBlock - r.chain.block + 1 : 1;
  const n = r.status === "pending" ? Math.max(0, Math.min(of - 1, block - r.chain.block + 1)) : of;
  return { n, of };
}

export function short(ref: string) {
  return ref.length > 16 ? `${ref.slice(0, 8)}…${ref.slice(-4)}` : ref;
}
