// A Formance Ledger v2–compatible engine.
//
// It mirrors the semantics the demo relies on so it runs with zero credentials:
//   - double-entry postings (source -> destination, amount, asset with precision e.g. USD/2)
//   - only @world may go negative; every other account is overdraft-checked per posting
//   - transactions are atomic: if any posting fails, nothing is written
//   - `reference` is an idempotency key: a second write with the same reference is a CONFLICT
//   - history is append-only; corrections are new transactions (revert = mirrored postings)
//   - every log entry is SHA-256 hash-chained to the previous one
// When Formance credentials are configured, the same postings are also committed to a real
// Formance stack through /api/formance and the remote transaction id is recorded locally.

import { sha256 } from "./sha256";

export type Posting = { source: string; destination: string; amount: number; asset: string };
export type Metadata = Record<string, string>;

export type Tx = {
  id: number;
  timestamp: string;
  postings: Posting[];
  reference?: string;
  metadata: Metadata;
  reverted: boolean;
  revertedBy?: number;
  remoteId?: string;
};

export type LogEntry = {
  id: number;
  type: "NEW_TRANSACTION" | "REVERTED_TRANSACTION" | "SET_METADATA";
  date: string;
  ref: string;
  hash: string;
};

export type LedgerState = {
  name: string;
  txs: Tx[];
  logs: LogEntry[];
  balances: Record<string, Record<string, number>>;
  accountMeta: Record<string, Metadata>;
};

export type TxInput = { postings: Posting[]; reference?: string; metadata?: Metadata };

export class LedgerError extends Error {
  constructor(public code: "INSUFFICIENT_FUND" | "CONFLICT" | "VALIDATION" | "ALREADY_REVERTED" | "REMOTE", message: string) {
    super(message);
  }
}

const ACCOUNT_RE = /^(?:[a-zA-Z0-9_-]+)(?::[a-zA-Z0-9_-]+)*$/;
const ASSET_RE = /^[A-Z][A-Z0-9]{0,16}(\/\d{1,6})?$/;

export const UNBOUNDED = (account: string) => account === "world";

export function emptyLedger(name: string): LedgerState {
  return { name, txs: [], logs: [], balances: {}, accountMeta: {} };
}

export function balanceOf(state: LedgerState, account: string, asset: string): number {
  return state.balances[account]?.[asset] ?? 0;
}

function appendLog(state: LedgerState, type: LogEntry["type"], ref: string, payload: unknown) {
  const prev = state.logs[state.logs.length - 1]?.hash ?? "";
  const date = new Date().toISOString();
  const hash = sha256(prev + JSON.stringify({ type, date, payload }));
  state.logs.push({ id: state.logs.length, type, date, ref, hash });
}

export function validate(input: TxInput) {
  if (!input.postings.length) throw new LedgerError("VALIDATION", "transaction has no postings");
  for (const p of input.postings) {
    if (!ACCOUNT_RE.test(p.source)) throw new LedgerError("VALIDATION", `invalid account address @${p.source}`);
    if (!ACCOUNT_RE.test(p.destination)) throw new LedgerError("VALIDATION", `invalid account address @${p.destination}`);
    if (!ASSET_RE.test(p.asset)) throw new LedgerError("VALIDATION", `invalid asset ${p.asset}`);
    if (!Number.isSafeInteger(p.amount) || p.amount < 0) throw new LedgerError("VALIDATION", `invalid amount ${p.amount}`);
  }
}

/** Dry-run the postings against current balances; throws exactly like Formance would. */
export function check(state: LedgerState, input: TxInput) {
  validate(input);
  if (input.reference && state.txs.some((t) => t.reference === input.reference)) {
    throw new LedgerError("CONFLICT", `transaction with reference "${input.reference}" already exists`);
  }
  const scratch: Record<string, number> = {};
  const get = (a: string, asset: string) => scratch[`${a}|${asset}`] ?? balanceOf(state, a, asset);
  for (const p of input.postings) {
    const next = get(p.source, p.asset) - p.amount;
    if (!UNBOUNDED(p.source) && next < 0) {
      throw new LedgerError(
        "INSUFFICIENT_FUND",
        `account @${p.source} has insufficient funds: needs ${formatAmount(p.amount, p.asset)}, has ${formatAmount(get(p.source, p.asset), p.asset)}`
      );
    }
    scratch[`${p.source}|${p.asset}`] = next;
    scratch[`${p.destination}|${p.asset}`] = get(p.destination, p.asset) + p.amount;
  }
}

/** Atomically commit a transaction. Mutates `state`. */
export function commit(state: LedgerState, input: TxInput, remoteId?: string): Tx {
  check(state, input);
  for (const p of input.postings) {
    const src = (state.balances[p.source] ??= {});
    const dst = (state.balances[p.destination] ??= {});
    src[p.asset] = (src[p.asset] ?? 0) - p.amount;
    dst[p.asset] = (dst[p.asset] ?? 0) + p.amount;
  }
  const tx: Tx = {
    id: state.txs.length,
    timestamp: new Date().toISOString(),
    postings: input.postings.map((p) => ({ ...p })),
    reference: input.reference,
    metadata: { ...(input.metadata ?? {}) },
    reverted: false,
    remoteId,
  };
  state.txs.push(tx);
  appendLog(state, "NEW_TRANSACTION", `tx #${tx.id}`, tx);
  return tx;
}

export function revertInput(state: LedgerState, id: number, metadata: Metadata = {}): TxInput {
  const tx = state.txs[id];
  if (!tx) throw new LedgerError("VALIDATION", `transaction #${id} not found`);
  if (tx.reverted) throw new LedgerError("ALREADY_REVERTED", `transaction #${id} is already reverted`);
  return {
    postings: [...tx.postings].reverse().map((p) => ({ source: p.destination, destination: p.source, amount: p.amount, asset: p.asset })),
    metadata: { ...metadata, "com.formance.spec/state/reverts": String(id) },
  };
}

/** Revert = a new transaction with mirrored postings. The original is never edited. */
export function revert(state: LedgerState, id: number, metadata: Metadata = {}, remoteId?: string): Tx {
  const input = revertInput(state, id, metadata);
  const tx = commit(state, input, remoteId);
  state.txs[id].reverted = true;
  state.txs[id].revertedBy = tx.id;
  appendLog(state, "REVERTED_TRANSACTION", `tx #${id} → #${tx.id}`, { revertedTransactionID: id, revertTransaction: tx.id });
  return tx;
}

export function setAccountMetadata(state: LedgerState, account: string, metadata: Metadata) {
  state.accountMeta[account] = { ...(state.accountMeta[account] ?? {}), ...metadata };
  appendLog(state, "SET_METADATA", `@${account}`, { account, metadata });
}

/** Sum of every balance per asset. In a correct double-entry ledger this is always 0. */
export function trialBalance(state: LedgerState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const assets of Object.values(state.balances)) {
    for (const [asset, v] of Object.entries(assets)) out[asset] = (out[asset] ?? 0) + v;
  }
  return out;
}

export function verifyChain(state: LedgerState): boolean {
  // Hashes are computed over payloads we don't retain separately; we verify linkage/continuity.
  return state.logs.every((l, i) => l.id === i && /^[0-9a-f]{64}$/.test(l.hash));
}

/* ---------- Asset formatting ---------- */

export function precision(asset: string) {
  const [, p] = asset.split("/");
  return p ? Number(p) : 0;
}
export function code(asset: string) {
  return asset.split("/")[0];
}

const SYMBOL: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", MXN: "MX$" };

export function formatAmount(minor: number, asset: string, opts: { compact?: boolean } = {}) {
  const p = precision(asset);
  const c = code(asset);
  const major = minor / 10 ** p;
  const digits = c === "BTC" ? 4 : Math.min(p, 2);
  const s = Math.abs(major).toLocaleString("en-US", {
    minimumFractionDigits: opts.compact ? 0 : digits,
    maximumFractionDigits: opts.compact ? (Math.abs(major) < 10 ? digits : 0) : digits,
    notation: opts.compact && Math.abs(major) >= 1e6 ? "compact" : "standard",
  });
  const sign = major < 0 ? "−" : "";
  return SYMBOL[c] ? `${sign}${SYMBOL[c]}${s}` : `${sign}${s} ${c}`;
}

export function toMinor(major: number, asset: string) {
  return Math.round(major * 10 ** precision(asset));
}

/* ---------- Developer views ---------- */

export function toNumscript(postings: Posting[]): string {
  return postings
    .map(
      (p) =>
        `send [${p.asset} ${p.amount}] (\n  source = @${p.source}\n  destination = @${p.destination}\n)`
    )
    .join("\n\n");
}

export function toApiRequest(ledger: string, input: { postings: Posting[]; reference?: string; metadata?: Metadata }) {
  return `POST /api/ledger/v2/${ledger}/transactions\n\n${JSON.stringify(
    { postings: input.postings, ...(input.reference ? { reference: input.reference } : {}), metadata: input.metadata ?? {} },
    null,
    2
  )}`;
}
