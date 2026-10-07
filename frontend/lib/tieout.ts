// Three-way tie-out: for every external movement, does the ledger, the rail (chain or provider)
// and the general ledger agree?

import { confirmations, type ProviderRecord, type SimState } from "./sim";
import type { Journal } from "./accounting";
import type { Tx } from "./ledger";

export type TieStatus = "matched" | "in flight" | "unposted" | "break";
export type TieRow = {
  record: ProviderRecord;
  tx?: Tx;
  settleTx?: Tx;
  journal?: Journal;
  expected?: number;
  observed: number;
  conf: { n: number; of: number } | null;
  status: TieStatus;
  reason: string;
};

export function tieOut(s: SimState): TieRow[] {
  const byRef = new Map<string, Tx>();
  const settled = new Map<string, Tx>();
  for (const t of s.ledger.txs) {
    if (t.metadata.provider_ref && t.metadata.external_amount && !byRef.has(t.metadata.provider_ref)) byRef.set(t.metadata.provider_ref, t);
    if (t.reference?.endsWith(":settled")) settled.set(t.reference.slice(0, -":settled".length), t);
  }
  const journalOf = (id?: number) => (id === undefined ? undefined : s.journals.find((j) => j.txIds.includes(id)));

  return [...s.records].reverse().map((r) => {
    const tx = byRef.get(r.ref);
    const settleTx = settled.get(r.ref);
    const journal = journalOf(tx?.id);
    const expected = tx ? Number(tx.metadata.external_amount) : undefined;
    const conf = confirmations(r, s.block);
    let status: TieStatus;
    let reason: string;
    if (!tx) [status, reason] = r.status === "dropped" ? ["matched", "Never recorded, never settled"] : ["break", "On the rail, missing from the ledger"];
    else if (r.status === "dropped") [status, reason] = tx.reverted ? ["matched", `Dropped and reversed by #${tx.revertedBy}`] : ["break", "In the ledger, never settled on the rail"];
    else if (expected !== r.amount) [status, reason] = ["break", "Amount differs between ledger and rail"];
    else if (r.status === "pending") [status, reason] = ["in flight", conf ? `${conf.n}/${conf.of} confirmations` : "Awaiting provider"];
    else if (!journal || journal.status !== "posted") [status, reason] = ["unposted", journal ? `Journal ${journal.id} ${journal.status}` : "Not yet in the general ledger"];
    else [status, reason] = ["matched", "Ledger, rail and GL agree"];
    // Resolved exceptions count as tied out once a correcting transaction exists.
    if (status === "break" && s.exceptions.some((e) => e.ref === r.ref && e.status === "RESOLVED")) [status, reason] = ["matched", "Break resolved with a correcting transaction"];
    return { record: r, tx, settleTx, journal, expected, observed: r.amount, conf, status, reason };
  });
}
