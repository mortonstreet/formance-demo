// The "customer application" around the ledger: users, wallets, simulated payment providers,
// a simulated Base Sepolia testnet, continuous reconciliation and failure injection.
// Every money movement goes through the ledger (local engine, and Formance when configured).

import * as L from "./ledger";

export const USD = "USD/2";
export const EUR = "EUR/2";
export const USDC = "USDC/6";
export const WALLET_ASSETS = [USD, USDC, EUR];

export type ProviderKind = "psp" | "bank" | "chain" | "card";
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
];

export type User = { id: string; name: string; createdAt: string };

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
  chain?: { hash: string; block: number; network: string; to?: string };
  settleAtBlock?: number;
  dropAtBlock?: number;
  inFlightTxId?: number;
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

export type RequestSpec = { customerId?: string; op: string; amount?: number; asset?: string; rail?: string; run: () => Promise<unknown> };

export type SimState = {
  version: 2;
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
};

const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";

export function initialState(): SimState {
  return {
    version: 2,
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

  constructor(state?: SimState) {
    this.s = state ?? initialState();
  }

  /* ---------- store plumbing ---------- */
  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.snapshot;
  emit() {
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

  provider(id: string) {
    return this.s.providers.find((p) => p.id === id)!;
  }

  /* ---------- ledger writes ---------- */
  private async remote(action: string, body: Record<string, unknown>) {
    const res = await fetch("/api/formance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ledger: this.s.remote.ledger, ...body }),
    });
    const json = await res.json();
    if (!res.ok) {
      const code = json.code === "INSUFFICIENT_FUND" ? "INSUFFICIENT_FUND" : json.code === "CONFLICT" ? "CONFLICT" : "REMOTE";
      throw new L.LedgerError(code, `Formance: ${json.error}`);
    }
    return json;
  }

  post(input: L.TxInput, opts: { remoteDecides?: boolean } = {}): Promise<L.Tx> {
    return this.run(async () => {
      let remoteId: string | undefined;
      if (this.s.remote.enabled) {
        // Fail fast locally with identical semantics, unless we want Formance itself to be the one rejecting.
        if (!opts.remoteDecides) L.check(this.s.ledger, input);
        remoteId = (await this.remote("createTransaction", { ...input })).id;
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
      if (this.s.remote.enabled && original.remoteId) {
        remoteId = (await this.remote("revert", { id: original.remoteId })).id;
      }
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
  async submit(specs: RequestSpec[]) {
    const rows = specs.map((sp) => {
      const user = this.s.users.find((u) => u.id === sp.customerId);
      const r: Request = {
        id: `req_${hex(6)}`,
        at: new Date().toISOString(),
        customerId: sp.customerId,
        customer: user?.name ?? "platform",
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
      await new Promise((res) => setTimeout(res, 350 + Math.random() * 450));
      const before = this.s.ledger.txs.length;
      try {
        await specs[i].run();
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
  async seed() {
    await this.post({
      postings: [{ source: "world", destination: acct.operating, amount: L.toMinor(1_000_000, USD), asset: USD }],
      reference: "seed:capital",
      metadata: { type: "capital_injection", note: "Platform operating capital" },
    });
    await this.post({
      postings: [
        { source: "world", destination: acct.fx, amount: L.toMinor(500_000, USD), asset: USD },
        { source: "world", destination: acct.fx, amount: L.toMinor(500_000, EUR), asset: EUR },
        { source: "world", destination: acct.fx, amount: L.toMinor(500_000, USDC), asset: USDC },
      ],
      reference: "seed:fx-liquidity",
      metadata: { type: "liquidity_funding", note: "FX / stablecoin liquidity pool" },
    });
    this.log("info", "Platform treasury funded", "$1M operating capital + multi-asset FX liquidity pool");
    const alice = this.createUser("Alice Chen");
    const bob = this.createUser("Bob Okafor");
    await this.deposit(alice.id, "ach", USD, 15_840);
    await this.deposit(alice.id, "base-sepolia", USDC, 8_200);
    await this.convert(alice.id, USD, EUR, 3_390);
    await this.deposit(bob.id, "stripe", USD, 2_000);
    await this.authorize(alice.id, "Skyline Airways", 750);
    this.reconcile();
    this.emit();
  }

  /* ---------- customer + wallet operations ---------- */
  createUser(name: string): User {
    const id = `${slug(name.split(" ")[0])}-${hex(4)}`;
    const user = { id, name, createdAt: new Date().toISOString() };
    this.s.users.push(user);
    L.setAccountMetadata(this.s.ledger, acct.wallet(id), { owner: name, kyc: "verified", type: "customer_wallet" });
    this.log("ok", `Customer created: ${name}`, `Ledger account @${acct.wallet(id)} exists on first use, no schema migration needed`);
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
    const ref = this.refFor(providerId);
    const observed = failure === "skim" ? Math.round(amount * 0.985) : amount;
    const chain = p.kind === "chain" ? { hash: ref, block: this.s.block, network: p.id } : undefined;
    this.record({ providerId, ref, kind: "pay-in", asset, amount: observed, status: chain ? "confirmed" : "succeeded", account: acct.wallet(userId), chain });

    if (failure === "lost") {
      this.log("warn", `${p.name} webhook lost`, `${p.name} settled ${L.formatAmount(amount, asset)} (${short(ref)}) but our app never received the event. Ledger was not credited.`);
      return;
    }
    const input: L.TxInput = {
      postings: [{ source: "world", destination: acct.wallet(userId), amount, asset }],
      reference: ref,
      metadata: { type: "deposit", provider: providerId, provider_ref: ref, external_amount: String(amount), customer: user.name },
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
    const p = this.provider(providerId);
    const user = this.s.users.find((u) => u.id === userId)!;
    const amount = L.toMinor(major, asset);
    const ref = this.refFor(providerId);
    const tx = await this.post({
      postings: [{ source: acct.wallet(userId), destination: acct.inFlight(providerId), amount, asset }],
      reference: ref,
      metadata: { type: "payout", provider: providerId, provider_ref: ref, external_amount: String(amount), destination },
    });
    const isChain = p.kind === "chain";
    this.record({
      providerId,
      ref,
      kind: "payout",
      asset,
      amount,
      status: "pending",
      account: acct.wallet(userId),
      chain: isChain ? { hash: ref, block: this.s.block + 1, network: p.id, to: destination } : undefined,
      settleAtBlock: this.s.block + (isChain ? 4 : 3),
      dropAtBlock: failure === "drop" ? this.s.block + 3 : undefined,
      inFlightTxId: tx.id,
    });
    this.log("info", `${user.name} withdrawing ${L.formatAmount(amount, asset)} via ${p.name}`, `Funds held in @${acct.inFlight(providerId)} until the rail confirms`, [tx.id]);
    return tx;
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
  async tick() {
    this.s.block += 1;
    for (const r of this.s.records) {
      if (r.status !== "pending") continue;
      if (r.dropAtBlock && this.s.block >= r.dropAtBlock) {
        r.status = "dropped";
        this.log("error", `${r.providerName}: transfer ${short(r.ref)} dropped`, `The rail never delivered ${L.formatAmount(r.amount, r.asset)}. Funds are stranded in @${acct.inFlight(r.providerId)}.`);
        continue;
      }
      if (r.settleAtBlock && this.s.block >= r.settleAtBlock) {
        try {
          const tx = await this.post({
            postings: [{ source: acct.inFlight(r.providerId), destination: "world", amount: r.amount, asset: r.asset }],
            reference: `${r.ref}:settled`,
            metadata: { type: "payout_settled", provider: r.providerId, provider_ref: r.ref, ...(r.chain ? { tx_hash: r.chain.hash, block: String(this.s.block) } : {}) },
          });
          r.status = r.chain ? "confirmed" : "succeeded";
          this.log("ok", `${r.providerName} confirmed payout ${short(r.ref)}`, `${L.formatAmount(r.amount, r.asset)} left the platform's books`, [tx.id]);
        } catch (e) {
          this.log("error", "Settlement posting failed", (e as Error).message);
        }
      }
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

  /* ---------- scenario runner (P1 account playbooks) ---------- */
  async runScenarioStep(step: ScenarioStep, ctx: { runId: string; index: number; accountId: string; mismatch: boolean }) {
    const ref = `${ctx.accountId}-${ctx.runId}-${ctx.index}`;
    const meta: L.Metadata = { type: "scenario", scenario: ctx.accountId, run: ctx.runId, step: step.title };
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

export function short(ref: string) {
  return ref.length > 16 ? `${ref.slice(0, 8)}…${ref.slice(-4)}` : ref;
}
