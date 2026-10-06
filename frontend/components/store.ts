"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Sim, initialState, type SimState } from "@/lib/sim";

const KEY = "formance-lab:v2";

function load(): SimState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SimState;
    if (s.version !== 2) return null;
    for (const r of s.requests) if (r.status === "pending") Object.assign(r, { status: "rejected", error: "Interrupted by page reload" });
    return s;
  } catch {
    return null;
  }
}

function save(s: SimState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: demo still works in-memory */
  }
}

export type RemoteStatus = { configured: boolean; stack: string | null; prefix: string };

export function useLab() {
  const ref = useRef<Sim | null>(null);
  const [ready, setReady] = useState(false);
  const [remote, setRemote] = useState<RemoteStatus>({ configured: false, stack: null, prefix: "demo" });

  useEffect(() => {
    const saved = load();
    const sim = new Sim(saved ?? undefined);
    ref.current = sim;
    const unsub = sim.subscribe(() => save(sim.s));
    (async () => {
      if (!saved) await sim.seed();
      setReady(true);
    })();
    fetch("/api/formance")
      .then((r) => r.json())
      .then(setRemote)
      .catch(() => undefined);
    const t = setInterval(() => sim.tick(), 2500);
    return () => {
      clearInterval(t);
      unsub();
    };
  }, []);

  const sim = ref.current;
  useSyncExternalStore(
    sim?.subscribe ?? (() => () => undefined),
    sim?.getSnapshot ?? (() => 0),
    () => 0
  );

  async function reset(mode: "local" | "formance" = sim?.s.remote.enabled ? "formance" : "local") {
    if (!ref.current) return;
    const fresh = new Sim(initialState());
    if (mode === "formance") {
      const ledger = `${remote.prefix}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await fetch("/api/formance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ensureLedger", ledger }),
      });
      if (!res.ok) {
        ref.current.log("error", "Could not create Formance ledger", await res.text());
        ref.current.emit();
        return;
      }
      fresh.s.remote = { enabled: true, ledger };
      fresh.s.ledger.name = ledger;
    }
    // Move listeners over by swapping state in place (keeps the subscription + tick alive).
    ref.current.s = fresh.s;
    ref.current.emit();
    await ref.current.seed();
  }

  return { sim: ready ? sim : null, remote, reset };
}
