"use client";

import { Fragment, useRef, useState, useSyncExternalStore } from "react";
import { Maximize2 } from "lucide-react";
import { TxDetail } from "@/components/tx-detail";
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
export function stagesFor(sim: ClientSim, r: Request): { stages: Stage[]; postings: Posting[]; txIds: number[] } {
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

export function Pipeline({ sim, r, go, movements = true }: { sim: ClientSim; r: Request; go: (v: string, f?: string) => void; movements?: boolean }) {
  const { stages, txIds } = stagesFor(sim, r);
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
      {movements && txIds.length > 0 && <MovementDetail sim={sim} txIds={txIds} go={go} />}
    </div>
  );
}

/** The centralized view: the selected request flowing through every layer, above a clickable live feed. */
// Selection survives switching screens for the session, and can be set from anywhere (run timeline, ledger).
const pinned = { id: null as string | null, listeners: new Set<() => void>() };
export function pinRequest(id: string | null) {
  pinned.id = id;
  pinned.listeners.forEach((l) => l());
}
function usePinned() {
  return useSyncExternalStore(
    (l) => {
      pinned.listeners.add(l);
      return () => pinned.listeners.delete(l);
    },
    () => pinned.id,
    () => null
  );
}

export function LiveFlow({ sim, go, limit = 20, middle }: { sim: ClientSim; go: (v: string, f?: string) => void; limit?: number; middle?: React.ReactNode }) {
  const selected = usePinned();
  const [detail, setDetail] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const setSelected = (id: string | null) => {
    pinRequest(id);
    if (id) top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const reqs = sim.s.requests;
  const current = (selected && reqs.find((r) => r.id === selected)) || reqs[0];
  const following = !selected || current?.id !== selected;
  return (
    <div className="flex scroll-mt-20 flex-col gap-4" ref={top}>
      <Section
        title="Flow"
        action={
          <div className="flex items-center gap-2">
            {following ? (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="size-1.5 animate-pulse rounded-full bg-emerald-500" /> Following latest</span>
            ) : (
              <Button size="xs" variant="ghost" onClick={() => setSelected(null)}>Follow latest</Button>
            )}
            {current && current.status !== "pending" && (
              <Button size="xs" variant="outline" onClick={() => setDetail(current.id)}>
                <Maximize2 /> Full detail
              </Button>
            )}
          </div>
        }
      >
        {current ? <Pipeline sim={sim} r={current} go={go} /> : <div className="px-4 py-8 text-center text-sm text-muted-foreground">Run a request to see it flow through the stack</div>}
      </Section>
      {middle}
      <TxDetail sim={sim} requestId={detail} onClose={() => setDetail(null)} go={go} />
      <Section title="Live feed" action={<span className="text-xs text-muted-foreground">{reqs.filter((r) => r.status === "pending").length} pending · {reqs.length} total</span>}>
        <RequestsTable requests={reqs} limit={limit} selectedId={current?.id} onSelect={setSelected} />
      </Section>
    </div>
  );
}

/* ---------- money movement: who was debited, who was credited, through which infrastructure ---------- */

type Label = { title: string; sub: string; external?: boolean };

function labelFor(sim: ClientSim, account: string, providerName?: string): Label {
  const s = sim.s;
  if (account === "world") return { title: providerName ?? "External", sub: "outside the platform", external: true };
  const seg = account.split(":");
  const user = s.users.find((u) => account.startsWith(`users:${u.id}:`));
  if (user) return { title: user.name, sub: account.endsWith(":card:holds") ? "card holds (pending)" : "customer wallet" };
  if (seg[0] === "payroll" && seg[1] === "employees") {
    const emp = s.employers.find((e) => e.id === seg[2]);
    const person = emp?.employees.find((x) => x.id.replace("_", "-") === seg[3]);
    return { title: person?.name ?? seg[3], sub: `${emp?.name ?? seg[2]} employee · ${seg[4]?.toUpperCase()}` };
  }
  if (seg[0] === "payroll" && seg[1] === "employers") return { title: s.employers.find((e) => e.id === seg[2])?.name ?? seg[2], sub: "employer payroll funds" };
  const known: Record<string, string> = {
    "platform:fx:liquidity": "FX liquidity pool",
    "platform:treasury:operating": "Operating treasury",
    "payroll:treasury:usdc": "USDC payroll treasury",
    "payroll:fx:usd": "Payroll FX (USD side)",
    "payroll:revenue:fees": "Payroll fee revenue",
    "networks:visa:payable": "Visa settlement payable",
    "exchanges:kraken:fees": "Kraken trading fees",
  };
  if (known[account]) return { title: known[account], sub: "platform" };
  if (seg[0] === "exchanges") return { title: `Kraken · ${seg[2]?.toUpperCase()} balance`, sub: "exchange account" };
  if (account.includes(":in-flight")) return { title: `In flight · ${s.providers.find((p) => p.id === seg[2])?.name ?? seg[2]}`, sub: "awaiting rail confirmation" };
  if (seg[1] === "revenue") return { title: `Revenue · ${seg.slice(2).join(" ")}`, sub: "platform income" };
  if (seg[1] === "suspense") return { title: "Suspense", sub: `receivable from ${seg[2]}` };
  if (seg[1] === "expenses") return { title: `Expense · ${seg.slice(2).join(" ")}`, sub: "platform cost" };
  return { title: seg.slice(-2).join(" · "), sub: seg[0] };
}

function AccountCell({ l, account }: { l: Label; account: string }) {
  return (
    <div className="min-w-0">
      <div className={cn("truncate text-sm font-medium", l.external && "text-amber-700")}>{l.title}</div>
      <div className="truncate font-mono text-[11px] text-muted-foreground" title={`@${account}`}>
        {l.external ? l.sub : `@${account}`}
      </div>
    </div>
  );
}

export function MovementDetail({ sim, txIds, go }: { sim: ClientSim; txIds: number[]; go: (v: string, f?: string) => void }) {
  const s = sim.s;
  const txs = txIds.map((id) => s.ledger.txs[id]).filter(Boolean);
  const providerOf = (t: (typeof txs)[number]) => {
    const pid = t.metadata.provider;
    const name = s.providers.find((p) => p.id === pid)?.name;
    if (pid === "kraken") return "Market via Kraken";
    return name;
  };
  const recOf = (t: (typeof txs)[number]) => {
    const ref = t.metadata.provider_ref ?? t.reference?.replace(/:settled$/, "");
    return ref ? s.records.find((r) => r.ref === ref) : undefined;
  };

  // Balances replayed up to the last transaction shown, then rolled back by this request's own movements.
  const last = Math.max(...txIds);
  const set = new Set(txIds);
  const bal = new Map<string, number>();
  const debit = new Map<string, number>();
  const credit = new Map<string, number>();
  const key = (a: string, asset: string) => `${a}|${asset}`;
  for (const t of s.ledger.txs) {
    if (t.id > last) break;
    for (const p of t.postings) {
      bal.set(key(p.source, p.asset), (bal.get(key(p.source, p.asset)) ?? 0) - p.amount);
      bal.set(key(p.destination, p.asset), (bal.get(key(p.destination, p.asset)) ?? 0) + p.amount);
      if (set.has(t.id)) {
        debit.set(key(p.source, p.asset), (debit.get(key(p.source, p.asset)) ?? 0) + p.amount);
        credit.set(key(p.destination, p.asset), (credit.get(key(p.destination, p.asset)) ?? 0) + p.amount);
      }
    }
  }
  const touched = Array.from(new Set([...debit.keys(), ...credit.keys()])).filter((k) => !k.startsWith("world|"));
  const rows = touched.map((k) => {
    const [account, asset] = k.split("|");
    const d = debit.get(k) ?? 0;
    const c = credit.get(k) ?? 0;
    const after = bal.get(k) ?? 0;
    return { account, asset, d, c, before: after - c + d, after };
  });

  return (
    <div className="border-t">
      <div className="border-b">
        <div className="flex items-center justify-between px-4 pt-3 pb-1 text-xs text-muted-foreground">
          <span>Movements · debit → credit</span>
          <button className="hover:underline" onClick={() => go("ledger", `#${txIds[0]}`)}>Open in ledger →</button>
        </div>
        <div className="divide-y">
          {txs.flatMap((t) =>
            t.postings.map((p, i) => {
              const rec = recOf(t);
              const ext = providerOf(t);
              return (
                <div key={`${t.id}-${i}`} className="grid grid-cols-[28px_minmax(0,1fr)_200px_minmax(0,1fr)] items-center gap-3 px-4 py-2.5">
                  <span className="font-mono text-[11px] text-muted-foreground">#{t.id}</span>
                  <AccountCell l={labelFor(sim, p.source, ext)} account={p.source} />
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="flex items-center gap-1 font-mono text-xs whitespace-nowrap">
                      <Money v={p.amount} asset={p.asset} /> <ArrowRight className="size-3.5 text-muted-foreground" />
                    </span>
                    {(p.source === "world" || p.destination === "world") && rec?.chain && <ChainRef r={rec} />}
                  </div>
                  <AccountCell l={labelFor(sim, p.destination, ext)} account={p.destination} />
                </div>
              );
            })
          )}
        </div>
      </div>
      <div>
        <div className="px-4 pt-3 pb-1 text-xs text-muted-foreground">Account impact</div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="px-4 py-1.5 text-left font-normal">Account</th>
              <th className="py-1.5 text-right font-normal">Before</th>
              <th className="py-1.5 text-right font-normal">Debit</th>
              <th className="py-1.5 text-right font-normal">Credit</th>
              <th className="px-4 py-1.5 text-right font-normal">After</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.account + r.asset}>
                <td className="w-[40%] max-w-0 px-4 py-2"><AccountCell l={labelFor(sim, r.account)} account={r.account} /></td>
                <td className="py-2 text-right text-xs"><Money v={r.before} asset={r.asset} className="text-muted-foreground" /></td>
                <td className="py-2 text-right text-xs">{r.d ? <Money v={-r.d} asset={r.asset} className="text-red-600" /> : <span className="text-muted-foreground">—</span>}</td>
                <td className="py-2 text-right text-xs">{r.c ? <Money v={r.c} asset={r.asset} className="text-emerald-700" /> : <span className="text-muted-foreground">—</span>}</td>
                <td className="px-4 py-2 text-right text-xs font-medium"><Money v={r.after} asset={r.asset} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
