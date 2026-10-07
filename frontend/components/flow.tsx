"use client";

import { Fragment, useState } from "react";
import { ArrowRight, Check, Loader2, X } from "lucide-react";
import type { ClientSim } from "@/components/store";
import { code, formatAmount, type Posting } from "@/lib/ledger";
import { confirmations, type Request } from "@/lib/sim";
import { INTEGRATIONS } from "@/lib/clients";
import { Button } from "@/components/ui/button";
import { ChainRef, Money, RequestsTable, Section } from "@/components/shared";
import { cn } from "@/lib/utils";

type StageState = "done" | "active" | "idle" | "fail" | "skip";
type Stage = { title: string; state: StageState; lines: React.ReactNode[] };

/** Where one request is in the pipeline: Request → Ledger → Rail → Reconciliation → Books. */
function stagesFor(sim: ClientSim, r: Request): { stages: Stage[]; postings: Posting[]; txIds: number[] } {
  const s = sim.s;
  const txs = r.txIds.map((id) => s.ledger.txs[id]).filter(Boolean);
  const main = txs[0];
  const ref = main?.metadata.provider_ref ?? main?.metadata.auth_ref ?? (main?.reference?.startsWith("auth_") ? main.reference : undefined);
  const rec = ref ? s.records.find((x) => x.ref === ref) : undefined;
  const settle = ref ? s.ledger.txs.find((t) => t.reference === `${ref}:settled`) : undefined;
  const exc = ref ? s.exceptions.find((e) => e.ref === ref) : undefined;
  const all = settle && !txs.includes(settle) ? [...txs, settle] : txs;
  const journal = s.journals.find((j) => all.some((t) => j.txIds.includes(t.id)));
  const conf = rec ? confirmations(rec, s.block) : null;
  const pending = r.status === "pending";
  const rejected = r.status === "rejected";

  const request: Stage = {
    title: "Request",
    state: pending ? "active" : "done",
    lines: [r.op, <span key="a" className="text-muted-foreground">{r.customer}{r.amount !== undefined && r.asset ? ` · ${formatAmount(r.amount, r.asset)}` : ""}</span>],
  };
  const ledger: Stage = pending
    ? { title: "Ledger", state: "idle", lines: ["Waiting"] }
    : rejected
      ? { title: "Ledger", state: "fail", lines: [r.error?.split(":")[0] ?? "Rejected", <span key="n" className="text-muted-foreground">Nothing written</span>] }
      : {
          title: "Ledger",
          state: "done",
          lines: [
            all.map((t) => `#${t.id}`).join(" → "),
            <span key="p" className="text-muted-foreground">
              {(() => {
                const n = all.reduce((a, t) => a + t.postings.length, 0);
                return `${n} posting${n === 1 ? "" : "s"}`;
              })()} · {Array.from(new Set(all.flatMap((t) => t.postings.map((p) => code(p.asset))))).join(", ")} · atomic
            </span>,
          ],
        };
  const rail: Stage = !main
    ? { title: "Rail", state: rejected ? "skip" : "idle", lines: [rejected ? "Not sent" : "Waiting"] }
    : !rec
      ? { title: "Rail", state: "skip", lines: ["Internal", <span key="i" className="text-muted-foreground">No external leg</span>] }
      : {
          title: rec.chain ? "Chain" : "Rail",
          state: rec.status === "pending" ? "active" : rec.status === "dropped" ? "fail" : "done",
          lines: [
            rec.providerName,
            <span key="c" className="inline-flex items-center gap-1.5">
              <ChainRef r={rec} />
              {conf && <span className="text-muted-foreground">{rec.status === "dropped" ? "dropped" : `${conf.n}/${conf.of}`}</span>}
            </span>,
          ],
        };
  const recon: Stage = !main
    ? { title: "Reconciliation", state: rejected ? "skip" : "idle", lines: [rejected ? "n/a" : "Waiting"] }
    : exc
      ? {
          title: "Reconciliation",
          state: exc.status === "OPEN" ? "fail" : "done",
          lines: [exc.type.replaceAll("_", " ").toLowerCase(), <span key="e" className="text-muted-foreground">{exc.status === "OPEN" ? "Open break" : exc.status === "PREVENTED" ? "Blocked by idempotency" : "Resolved with a new transaction"}</span>],
        }
      : rec
        ? rec.status === "pending"
          ? { title: "Reconciliation", state: "active", lines: ["Waiting for rail"] }
          : { title: "Reconciliation", state: "done", lines: ["Matched", <span key="m" className="text-muted-foreground">by reference and amount</span>] }
        : { title: "Reconciliation", state: "skip", lines: ["Nothing external", <span key="n" className="text-muted-foreground">to match</span>] };
  const target = sim.connected("accounting");
  const books: Stage = !main
    ? { title: "Books", state: rejected ? "skip" : "idle", lines: [rejected ? "n/a" : "Waiting"] }
    : journal
      ? {
          title: "Books",
          state: journal.status === "posted" ? "done" : journal.status === "failed" ? "fail" : "active",
          lines: [journal.id, <span key="j" className="text-muted-foreground">{journal.status === "posted" ? `${INTEGRATIONS.find((i) => i.id === journal.system)?.name ?? "GL"} ${journal.externalId ?? ""}` : journal.status}</span>],
        }
      : { title: "Books", state: "idle", lines: ["Not posted yet", <span key="t" className="text-muted-foreground">{target ? `→ ${target.def.name}` : "No GL connected"}</span>] };

  return { stages: [request, ledger, rail, recon, books], postings: all.flatMap((t) => t.postings), txIds: all.map((t) => t.id) };
}

function Dot({ state, n }: { state: StageState; n: number }) {
  return (
    <span
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
        state === "done" && "border-emerald-600 bg-emerald-600 text-white",
        state === "active" && "border-amber-500 bg-amber-50 text-amber-700",
        state === "fail" && "border-red-600 bg-red-600 text-white",
        state === "skip" && "border-dashed text-muted-foreground",
        state === "idle" && "text-muted-foreground"
      )}
    >
      {state === "done" ? <Check className="size-3.5" /> : state === "active" ? <Loader2 className="size-3.5 animate-spin" /> : state === "fail" ? <X className="size-3.5" /> : n}
    </span>
  );
}

function Pipeline({ sim, r, go }: { sim: ClientSim; r: Request; go: (v: string, f?: string) => void }) {
  const { stages, postings, txIds } = stagesFor(sim, r);
  const [posting, setPosting] = useState(false);
  const canPost = stages[4].state === "idle" && txIds.length > 0 && sim.connected("accounting");
  return (
    <div>
      <div className="flex items-start px-4 pt-5 pb-4">
        {stages.map((st, i) => (
          <Fragment key={st.title}>
            <div className="flex min-w-0 flex-1 flex-col items-center text-center">
              <Dot state={st.state} n={i + 1} />
              <div className="mt-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{st.title}</div>
              <div className="mt-1 grid max-w-full gap-0.5 px-1 text-xs leading-4">
                {st.lines.map((l, j) => (
                  <div key={j} className={cn("truncate", j === 0 && "font-medium")}>{l}</div>
                ))}
              </div>
              {i === 4 && canPost && (
                <Button
                  size="xs"
                  variant="outline"
                  className="mt-2"
                  disabled={posting}
                  onClick={async () => {
                    setPosting(true);
                    await sim.journalCreate(true).catch(() => undefined);
                    setPosting(false);
                  }}
                >
                  {posting && <Loader2 className="animate-spin" />} Post to books
                </Button>
              )}
            </div>
            {i < stages.length - 1 && (
              <div className={cn("mt-3.5 h-0.5 min-w-6 flex-1 rounded-full", ["done"].includes(stages[i + 1].state) || stages[i + 1].state === "active" ? "bg-emerald-500" : "bg-border")} />
            )}
          </Fragment>
        ))}
      </div>
      {postings.length > 0 && (
        <div className="border-t bg-muted/20 px-4 py-3">
          <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>Money movement</span>
            <button className="hover:underline" onClick={() => go("ledger", `#${txIds[0]}`)}>Open in ledger →</button>
          </div>
          <div className="grid gap-1.5">
            {postings.map((p, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                <span className={cn("truncate rounded-[6px] border bg-background px-2 py-1 text-right font-mono text-xs", p.source === "world" && "text-amber-700")}>@{p.source}</span>
                <span className="flex items-center gap-1 px-1 font-mono text-xs whitespace-nowrap">
                  <Money v={p.amount} asset={p.asset} /> <ArrowRight className="size-3.5 text-muted-foreground" />
                </span>
                <span className={cn("truncate rounded-[6px] border bg-background px-2 py-1 font-mono text-xs", p.destination === "world" && "text-amber-700")}>@{p.destination}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** The centralized view: the selected request flowing through every layer, above a clickable live feed. */
export function LiveFlow({ sim, go, limit = 20, middle }: { sim: ClientSim; go: (v: string, f?: string) => void; limit?: number; middle?: React.ReactNode }) {
  const [selected, setSelected] = useState<string | null>(null);
  const reqs = sim.s.requests;
  const current = (selected && reqs.find((r) => r.id === selected)) || reqs[0];
  const following = !selected || current?.id !== selected;
  return (
    <div className="flex flex-col gap-4">
      <Section
        title="Flow"
        action={
          following ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="size-1.5 animate-pulse rounded-full bg-emerald-500" /> Following latest</span>
          ) : (
            <Button size="xs" variant="ghost" onClick={() => setSelected(null)}>Follow latest</Button>
          )
        }
      >
        {current ? <Pipeline sim={sim} r={current} go={go} /> : <div className="px-4 py-8 text-center text-sm text-muted-foreground">Run a request to see it flow through the stack</div>}
      </Section>
      {middle}
      <Section title="Live feed" action={<span className="text-xs text-muted-foreground">{reqs.filter((r) => r.status === "pending").length} pending · {reqs.length} total</span>}>
        <RequestsTable requests={reqs} limit={limit} selectedId={current?.id} onSelect={setSelected} />
      </Section>
    </div>
  );
}
