"use client";

import { useState } from "react";
import { balanceOf, formatAmount, code } from "@/lib/ledger";
import { Sim, acct, WALLET_ASSETS, USD, EUR, FX, short } from "@/lib/sim";
import { Acct, Amount, TxCard, timeAgo } from "./ui";

type Action = "deposit" | "send" | "convert" | "withdraw" | "card" | "fee" | null;

const ACTIONS: { id: Exclude<Action, null>; label: string; hint: string }[] = [
  { id: "deposit", label: "Deposit", hint: "Pay-in from a provider" },
  { id: "send", label: "Send", hint: "P2P on-ledger" },
  { id: "convert", label: "Convert", hint: "FX / stablecoin" },
  { id: "withdraw", label: "Withdraw", hint: "Bank or testnet" },
  { id: "card", label: "Card purchase", hint: "Authorize a hold" },
  { id: "fee", label: "Charge fee", hint: "Revenue" },
];

export function Wallets({ sim, onOpenLedger }: { sim: Sim; onOpenLedger: (account: string) => void }) {
  const { users, ledger, holds, records, activity } = sim.s;
  const [selected, setSelected] = useState(users[0]?.id);
  const [action, setAction] = useState<Action>("deposit");
  const [newName, setNewName] = useState("");
  const user = users.find((u) => u.id === selected) ?? users[0];
  if (!user) return null;

  const lastTxs = sim.s.lastTxIds.map((id) => ledger.txs[id]).filter(Boolean);
  const userHolds = holds.filter((h) => h.userId === user.id);
  const payouts = records.filter((r) => r.kind === "payout" && r.account === acct.wallet(user.id)).slice(-5).reverse();
  const pending = balanceOf(ledger, acct.holds(user.id), USD);

  return (
    <div className="wallets">
      <aside className="panel customers">
        <div className="panel-head">
          <span>Customers</span>
          <span className="muted">{users.length}</span>
        </div>
        {users.map((u) => {
          const usd = balanceOf(ledger, acct.wallet(u.id), USD);
          return (
            <button key={u.id} className={`customer ${u.id === user.id ? "selected" : ""}`} onClick={() => setSelected(u.id)}>
              <span className="avatar">{u.name.split(" ").map((x) => x[0]).join("")}</span>
              <span>
                <strong>{u.name}</strong>
                <small>{formatAmount(usd, USD)} · {(() => { const n = WALLET_ASSETS.filter((a) => balanceOf(ledger, acct.wallet(u.id), a) > 0).length; return `${n} asset${n === 1 ? "" : "s"}`; })()}</small>
              </span>
            </button>
          );
        })}
        <form
          className="new-customer"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            const u = sim.createUser(newName.trim());
            sim.emit();
            setSelected(u.id);
            setNewName("");
          }}
        >
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New customer name" />
          <button className="btn small">Create</button>
        </form>
        <p className="aside-note">Creating a customer writes account metadata only. Ledger accounts come into existence on first posting, with no migrations or pre-provisioning.</p>
      </aside>

      <section className="wallet-main">
        <div className="panel wallet-card">
          <div className="wallet-top">
            <div>
              <div className="eyebrow">Wallet</div>
              <h2>{user.name}</h2>
              <Acct a={acct.wallet(user.id)} onClick={() => onOpenLedger(acct.wallet(user.id))} />
            </div>
            <div className="pending-box">
              <span>Pending card holds</span>
              <strong>{formatAmount(pending, USD)}</strong>
            </div>
          </div>
          <div className="balances">
            {WALLET_ASSETS.map((a) => (
              <div className="bal" key={a}>
                <span className="asset-chip">{code(a)}</span>
                <strong><Amount v={balanceOf(ledger, acct.wallet(user.id), a)} asset={a} /></strong>
                <small>available</small>
              </div>
            ))}
          </div>
          <div className="action-grid">
            {ACTIONS.map((a) => (
              <button key={a.id} className={`action ${action === a.id ? "on" : ""}`} onClick={() => setAction(a.id)}>
                <strong>{a.label}</strong>
                <small>{a.hint}</small>
              </button>
            ))}
          </div>
          {action && <ActionForm key={`${action}-${user.id}`} sim={sim} action={action} userId={user.id} />}
        </div>

        <div className="split2">
          <div className="panel">
            <div className="panel-head"><span>Card authorizations</span><span className="muted">{userHolds.length}</span></div>
            {userHolds.length === 0 && <div className="empty-row">No card activity. Try “Card purchase”.</div>}
            {userHolds.map((h) => (
              <div className="row" key={h.id}>
                <div>
                  <strong>{h.merchant}</strong>
                  <small>{short(h.id)} · <span className={`status ${h.status.toLowerCase()}`}>{h.status}</span></small>
                </div>
                <Amount v={h.amount} asset={USD} />
                <div className="row-actions">
                  {h.status === "AUTHORIZED" && (
                    <>
                      <button className="btn tiny" onClick={() => sim.act("Settle", () => sim.settle(h.id))}>Settle</button>
                      <button className="btn tiny ghost" onClick={() => sim.act("Void", () => sim.void(h.id))}>Void</button>
                    </>
                  )}
                  {h.status === "SETTLED" && <button className="btn tiny ghost" onClick={() => sim.act("Refund", () => sim.refund(h.id))}>Refund</button>}
                </div>
              </div>
            ))}
          </div>
          <div className="panel">
            <div className="panel-head"><span>Outbound transfers</span><span className="muted">block {sim.s.block.toLocaleString()}</span></div>
            {payouts.length === 0 && <div className="empty-row">No withdrawals yet. Try “Withdraw” to Base Sepolia.</div>}
            {payouts.map((r) => {
              const conf = r.chain ? Math.max(0, sim.s.block - r.chain.block + 1) : 0;
              return (
                <div className="row" key={r.id}>
                  <div>
                    <strong>{r.providerName}</strong>
                    <small>
                      <code>{short(r.ref)}</code> · <span className={`status ${r.status}`}>{r.status}</span>
                      {r.chain && r.status === "pending" && ` · ${Math.min(conf, 3)}/3 confirmations`}
                    </small>
                    {r.status === "pending" && <div className="progress"><i style={{ width: `${Math.min(100, ((sim.s.block - (r.settleAtBlock! - (r.chain ? 4 : 3))) / (r.chain ? 4 : 3)) * 100)}%` }} /></div>}
                  </div>
                  <Amount v={r.amount} asset={r.asset} />
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <aside className="feed">
        <div className="panel live">
          <div className="panel-head"><span>Last ledger write</span><span className="live-dot">live</span></div>
          <div className="live-body">
            {lastTxs.length === 0 && <div className="empty-row">Perform an action to see the postings.</div>}
            {lastTxs.map((tx) => <TxCard key={tx.id} tx={tx} highlight onAccount={onOpenLedger} />)}
          </div>
        </div>
        <div className="panel activity">
          <div className="panel-head"><span>Activity</span><span className="muted">{activity.length}</span></div>
          <div className="activity-list">
            {activity.slice(0, 40).map((a) => (
              <div key={a.id} className={`act ${a.level}`}>
                <div className="act-head">
                  <strong>{a.title}</strong>
                  <small>{timeAgo(a.at)}</small>
                </div>
                {a.detail && <p>{a.detail}</p>}
                {a.txIds && <small className="txrefs">{a.txIds.map((id) => `tx #${id}`).join(" · ")}</small>}
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

function ActionForm({ sim, action, userId }: { sim: Sim; action: Exclude<Action, null>; userId: string }) {
  const providers = sim.s.providers.filter((p) => p.enabled && p.kind !== "card");
  const [provider, setProvider] = useState(providers[0]?.id ?? "stripe");
  const prov = sim.provider(provider);
  const [asset, setAsset] = useState(prov?.assets[0] ?? USD);
  const [to, setTo] = useState(EUR);
  const [amount, setAmount] = useState(action === "fee" ? "15" : action === "card" ? "750" : "1000");
  const [peer, setPeer] = useState(sim.s.users.find((u) => u.id !== userId)?.id ?? "");
  const [merchant, setMerchant] = useState("Northwind Coffee");
  const [address, setAddress] = useState("0x8f2c41d5e9a0b3c7f6e1d24a9b8c0e3f5a7d2a91");
  const [busy, setBusy] = useState(false);
  const n = Number(amount);

  async function go() {
    if (!(n > 0)) return;
    setBusy(true);
    const label = action[0].toUpperCase() + action.slice(1);
    await sim.act(label, async () => {
      if (action === "deposit") return sim.deposit(userId, provider, asset, n);
      if (action === "send") return sim.send(userId, peer, asset, n);
      if (action === "convert") return sim.convert(userId, asset, to, n);
      if (action === "withdraw") return sim.withdraw(userId, provider, asset, n, sim.provider(provider).kind === "chain" ? address : "Checking ••4821");
      if (action === "card") return sim.authorize(userId, merchant, n);
      if (action === "fee") return sim.chargeFee(userId, n);
    });
    setBusy(false);
  }

  const pickProvider = (id: string) => {
    setProvider(id);
    setAsset(sim.provider(id).assets[0]);
  };

  const rate = FX[`${code(asset)}>${code(to)}`];

  return (
    <div className="action-form">
      {(action === "deposit" || action === "withdraw") && (
        <label>
          Rail
          <select value={provider} onChange={(e) => pickProvider(e.target.value)}>
            {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      {(action === "deposit" || action === "withdraw") && (
        <label>
          Asset
          <select value={asset} onChange={(e) => setAsset(e.target.value)}>
            {prov?.assets.map((a) => <option key={a} value={a}>{code(a)}</option>)}
          </select>
        </label>
      )}
      {(action === "send" || action === "convert") && (
        <label>
          {action === "convert" ? "From" : "Asset"}
          <select value={asset} onChange={(e) => setAsset(e.target.value)}>
            {WALLET_ASSETS.map((a) => <option key={a} value={a}>{code(a)}</option>)}
          </select>
        </label>
      )}
      {action === "convert" && (
        <label>
          To
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            {WALLET_ASSETS.filter((a) => a !== asset).map((a) => <option key={a} value={a}>{code(a)}</option>)}
          </select>
        </label>
      )}
      {action === "send" && (
        <label>
          Recipient
          <select value={peer} onChange={(e) => setPeer(e.target.value)}>
            {sim.s.users.filter((u) => u.id !== userId).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
      )}
      {action === "card" && (
        <label>
          Merchant
          <input value={merchant} onChange={(e) => setMerchant(e.target.value)} />
        </label>
      )}
      {action === "withdraw" && sim.provider(provider).kind === "chain" && (
        <label className="wide">
          Testnet address
          <input value={address} onChange={(e) => setAddress(e.target.value)} />
        </label>
      )}
      <label>
        Amount
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
      </label>
      <button className="btn primary" disabled={busy || !(n > 0)} onClick={go}>
        {busy ? "Posting…" : "Post to ledger →"}
      </button>
      <p className="form-note">
        {action === "deposit" && `@world → @users:${userId}:wallet. ${prov?.name} also emits its own provider record, which reconciliation matches by reference.`}
        {action === "send" && "One posting between two customer wallets. Rejected with INSUFFICIENT_FUND if the sender can't cover it."}
        {action === "convert" && rate && `Rate ${rate} with a ${(0.25).toFixed(2)}% spread. Debit, fee and credit post atomically across two assets.`}
        {action === "withdraw" && "Funds move to an in-flight account immediately, then leave the books only when the rail confirms."}
        {action === "card" && "Moves funds from available to a pending hold. Settle, void or refund it below."}
        {action === "fee" && "Customer wallet → platform revenue. Try charging more than the balance to watch the ledger refuse."}
      </p>
    </div>
  );
}

