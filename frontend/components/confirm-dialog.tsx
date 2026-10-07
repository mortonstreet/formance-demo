"use client";

import { useState } from "react";
import { Check, Copy, Loader2 } from "lucide-react";
import type { Posting } from "@/lib/ledger";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PostingsTable } from "@/components/shared";

const WORD = "confirm";

export type ConfirmRequest = {
  title: string;
  action: string;
  details: [string, React.ReactNode][];
  postings: Posting[];
  destructive?: boolean;
  run: () => Promise<unknown>;
};

export function ConfirmDialog({ request, onClose }: { request: ConfirmRequest | null; onClose: () => void }) {
  const [value, setValue] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const ok = value.trim().toLowerCase() === WORD;

  function close() {
    if (busy) return;
    setValue("");
    setCopied(false);
    onClose();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(WORD);
    } catch {
      /* clipboard blocked: the word is visible to type */
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function approve() {
    if (!ok || !request) return;
    setBusy(true);
    await request.run();
    setBusy(false);
    setValue("");
    onClose();
  }

  return (
    <Dialog open={Boolean(request)} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-[720px]">
        <DialogHeader>
          <DialogTitle className="text-h2">{request?.title}</DialogTitle>
        </DialogHeader>
        {request && (
          <div className="grid gap-4">
            <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1.5 text-sm">
              {request.details.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="overflow-x-auto rounded-[8px] border">
              <div className="border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">Ledger postings</div>
              <PostingsTable postings={request.postings} />
            </div>
            <div className="grid gap-1.5">
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                Type
                <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded-[4px] border bg-muted px-1.5 py-0.5 font-mono text-foreground hover:bg-accent" title="Copy">
                  {WORD} {copied ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                </button>
                to approve
              </label>
              <Input value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && approve()} placeholder={WORD} autoFocus className="font-mono" />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={busy}>Cancel</Button>
          <Button variant={request?.destructive ? "destructive" : "default"} onClick={approve} disabled={!ok || busy}>
            {busy && <Loader2 className="animate-spin" />} {request?.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
