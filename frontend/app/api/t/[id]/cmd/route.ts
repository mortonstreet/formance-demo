import { canEdit, viewOnly } from "@/lib/server/access";
// Every write goes through here: the tenant's Sim runs server-side with real dependencies.
import { CALLABLE, initialState, type RequestSpec } from "@/lib/sim";
import { PLAYBOOKS } from "@/lib/scenarios";
import { CLIENTS } from "@/lib/clients";
import { HttpError, withTenant } from "@/lib/server/tenant";
import { ensureLedger, formanceConfigured, LEDGER_PREFIX } from "@/lib/server/formance";

type Body = Record<string, unknown> & { type: string };

export const maxDuration = 300;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await canEdit())) return viewOnly();
  const body = (await req.json()) as Body;
  try {
    const out = await withTenant(id, async (sim, row) => {
      switch (body.type) {
        case "submit": {
          const spec = body.spec as RequestSpec;
          if (!spec?.call || !(CALLABLE as readonly string[]).includes(spec.call.method)) throw new HttpError(400, "invalid command");
          const [r] = await sim.submit([{ ...spec, run: undefined }]);
          return r;
        }
        case "random": {
          const n = Math.min(Number(body.n ?? 1), 50);
          // Generate each request against the state left by the previous one (no double-settling a hold).
          const out = [];
          for (let i = 0; i < n; i++) {
            const spec = sim.randomSpec();
            if (spec) out.push(...(await sim.submit([spec])));
          }
          return out;
        }
        case "createUser": {
          const u = sim.createUser(String(body.name), (body.opts ?? {}) as Parameters<typeof sim.createUser>[1]);
          sim.emit();
          return u;
        }
        case "connect":
          return sim.connect(String(body.id), body.status as "mock" | "live", body.account as string | undefined, body.accountId as string | undefined);
        case "disconnect":
          return sim.disconnect(String(body.id));
        case "setProvider": {
          if (body.enabled) sim.enableProvider(String(body.id));
          else {
            const p = sim.provider(String(body.id));
            if (p) p.enabled = false;
            sim.emit();
          }
          return null;
        }
        case "syncDirectory":
          return sim.syncDirectory(String(body.employerId));
        case "setEmployeePayout": {
          const e = sim.s.employers.find((x) => x.id === body.employerId)?.employees.find((x) => x.id === body.employeeId);
          if (e) e.payout = body.payout === "USD" ? "USD" : "USDC";
          sim.emit();
          return null;
        }
        case "runPayroll":
          return sim.runPayroll(String(body.employerId), String(body.period));
        case "createJournal": {
          const ids = Array.isArray(body.txIds) ? (body.txIds as number[]) : sim.unpostedTxIds();
          const j = sim.createJournal(ids, String(body.source ?? `Ledger sync · ${ids.length} transactions`));
          if (body.push && sim.connected("accounting")) await sim.pushJournal(j.id);
          return j;
        }
        case "pushJournal":
          return sim.pushJournal(String(body.id));
        case "scenarioStep": {
          const pb = PLAYBOOKS.find((p) => p.id === body.playbookId);
          if (!pb) throw new HttpError(400, "unknown playbook");
          const steps = pb.steps(Number(body.amount), pb.id);
          const index = Number(body.index);
          const step = steps[index];
          const [row] = await sim.submit([
            {
              customer: pb.name,
              op: step.title,
              rail: step.external?.provider ?? "Ledger",
              amount: step.external?.amount ?? step.postings[0]?.amount,
              asset: step.external?.asset ?? step.postings[0]?.asset,
              run: () => sim.runScenarioStep(step, { runId: String(body.runId), index, accountId: pb.id, mismatch: Boolean(body.mismatch) }),
            },
          ]);
          if (row.status === "rejected") throw new HttpError(422, row.error ?? "rejected");
          const tx = sim.s.ledger.txs[row.txIds[0]];
          return { tx, invariants: index === steps.length - 1 ? pb.invariants?.(sim.s.ledger, pb.id) ?? [] : undefined };
        }
        case "reset": {
          const keep = { integrations: sim.s.integrations, employers: sim.s.employers.map((e) => e.name), customers: sim.s.users.map((u) => u.name) };
          const fresh = initialState(sim.s.client);
          if (body.mode === "formance") {
            if (!formanceConfigured()) throw new HttpError(400, "Formance stack is not configured");
            const ledger = `${LEDGER_PREFIX}-${Math.random().toString(36).slice(2, 10)}`;
            await ensureLedger(ledger);
            fresh.remote = { enabled: true, ledger };
            fresh.ledger.name = ledger;
          }
          sim.s = fresh;
          const preset = CLIENTS.find((c) => c.id === row.id);
          const history = { history: !body.clean };
          if (row.preset) await sim.seed(preset, undefined, history);
          else await sim.seed(CLIENTS.find((c) => c.id === row.playbook_id), { customers: keep.customers, employers: keep.employers }, history);
          sim.s.integrations = keep.integrations;
          sim.emit();
          return null;
        }
        default:
          throw new HttpError(400, `unknown command ${body.type}`);
      }
    });
    if (!out) return Response.json({ error: "Workspace is busy, try again" }, { status: 409 });
    return Response.json(out);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: e instanceof HttpError ? e.status : 500 });
  }
}
