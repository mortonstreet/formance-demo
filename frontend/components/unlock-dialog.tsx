"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export function UnlockDialog({ open, onOpenChange, onUnlock }: { open: boolean; onOpenChange: (o: boolean) => void; onUnlock: (key: string) => Promise<boolean> }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit() {
    setBusy(true);
    setFailed(false);
    const ok = await onUnlock(key.trim());
    setBusy(false);
    if (ok) {
      setKey("");
      onOpenChange(false);
    } else setFailed(true);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="text-h2">Presenter access</DialogTitle>
        </DialogHeader>
        <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} placeholder="Presenter key" autoFocus />
        {failed && <p className="text-xs text-red-600">Key not recognized.</p>}
        <DialogFooter>
          <Button onClick={submit} disabled={!key.trim() || busy}>{busy && <Loader2 className="animate-spin" />} Unlock</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
