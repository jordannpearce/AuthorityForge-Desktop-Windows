import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { timeAgo } from "../lib/format";
import type { AdminPhone, PhoneRates, User } from "../lib/types";
import { Empty, ErrorNote, Kpi, Modal, PageLoader, Panel, Pill, Select, Spinner, Switch, useAction, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";
import { fmtPhone } from "./brand/Calls";

/**
 * Admin → Phone: the Calls & SMS add-on through SignalWire — the Calls plan, prices, customers' credit,
 * every number. (SocialRouting, Zernio or direct per network, is shown under APIs.)
 */

const usd = (cents: number) => (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toFixed(2);
const NETS: [string, string][] = [["youtube", "YouTube"], ["facebook", "Facebook"], ["instagram", "Instagram"], ["tiktok", "TikTok"], ["gbp", "Business Profile"], ["x", "X"]];
const ZERNIO_ONLY = new Set(["x"]);

export function AdminPhonePanel() {
  const { data, error, loading, reload } = useLoad(() => api.admin.phone());
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data) return null;
  return (
    <div className="stack-lg">
      {!data.configured && <div className="callout warn"><Icon name="alert" />SignalWire isn't connected. Add <b className="mono">SIGNALWIRE_PROJECT_ID</b>, <b className="mono">SIGNALWIRE_API_TOKEN</b> and <b className="mono">SIGNALWIRE_SPACE</b> (e.g. yourname.signalwire.com) to the API server's variables in Railway. The token needs the Numbers, Messaging and Voice scopes.</div>}
      <Rates rates={data.rates} onSaved={reload} />
      <div className="grid cols-4">
        <Kpi label="Top-ups this month" value={usd(data.month.topups)} />
        <Kpi label="Numbers billed" value={usd(data.month.numbers)} />
        <Kpi label="Outbound calls billed" value={usd(data.month.calls)} />
        <Kpi label="Texts billed" value={usd(data.month.sms)} />
      </div>
      <Customers data={data} reload={reload} />
      <AllNumbers data={data} />
    </div>
  );
}

/** Admin → APIs: Zernio or the direct sign-ins, per social network. */
export function SocialRoutingPanel() {
  const { data, reload } = useLoad(() => api.admin.phone());
  if (!data) return null;
  return <SocialRouting routes={data.routes} onSaved={reload} />;
}

function SocialRouting({ routes, onSaved }: { routes: Record<string, string>; onSaved: () => Promise<void> }) {
  const { busy, run } = useAction();
  const [r, setR] = useState(routes);
  useEffect(() => setR(routes), [routes]);
  const dirty = JSON.stringify(r) !== JSON.stringify(routes);
  const save = () => run("soc", async () => {
    const cur = await api.admin.apis();
    const social: Record<string, "zernio" | "direct"> = {};
    for (const [k] of NETS) if (!ZERNIO_ONLY.has(k)) social[k] = (r[k] as "zernio" | "direct") ?? "zernio";
    await api.admin.saveApis({ routing: { ...cur.routing, social } });
    await onSaved();
  }, "Social posting saved");
  return (
    <Panel title="Zernio or direct, per network" action={<button className="btn primary sm" disabled={!dirty || !!busy} onClick={() => void save()}>{busy ? <Spinner /> : "Save"}</button>}>
      <p className="muted" style={{ marginTop: 0 }}>Zernio: each brand connects its own accounts in Studio. Direct: your own YouTube/Google, Facebook/Instagram and TikTok apps, connected per user. Switch a network to direct if Zernio has trouble — posts already scheduled keep the way they were set up. Google Search Console and Google Analytics always use your own Google sign-in (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) when it's set up.</p>
      <div className="grid cols-3" style={{ gap: 10 }}>
        {NETS.map(([k, label]) => (
          <label key={k} className="field"><span>{label}</span>
            {ZERNIO_ONLY.has(k) ? <div className="input" style={{ display: "flex", alignItems: "center" }}>Zernio (no direct option yet)</div>
              : <Select value={r[k] ?? "zernio"} onChange={(v) => setR({ ...r, [k]: v })} options={[{ value: "zernio", label: "Zernio (brand accounts)" }, { value: "direct", label: k === "gsc" ? "Direct (your Google sign-in)" : "Direct sign-in" }]} />}
          </label>
        ))}
      </div>
    </Panel>
  );
}

function Rates({ rates, onSaved }: { rates: PhoneRates; onSaved: () => Promise<void> }) {
  const { busy, run } = useAction();
  const [f, setF] = useState(rates);
  useEffect(() => setF(rates), [rates]);
  const num = (k: keyof PhoneRates, label: string, hint?: string, dollars = true) => (
    <label className="field"><span>{label}</span>
      <div className="row" style={{ gap: 4 }}>{dollars && <span className="faint">$</span>}
        <input className="input mono" inputMode="decimal" value={String(f[k] ?? "")} onChange={(e) => setF({ ...f, [k]: e.target.value as never })} /></div>
      {hint && <div className="hint">{hint}</div>}
    </label>
  );
  const save = () => run("rates", async () => {
    const n = (v: unknown) => Number(v) || 0;
    await api.admin.savePhone({ ...f, planMonthly: n(f.planMonthly), includedNumbers: Math.round(n(f.includedNumbers)), numberMonthly: n(f.numberMonthly),
      outboundMinute: n(f.outboundMinute), smsOut: n(f.smsOut), smsIn: n(f.smsIn), lowBalance: n(f.lowBalance), minTopup: Math.round(n(f.minTopup)),
      topupAmounts: String(f.topupAmounts).split(/[ ,]+/).map(Number).filter((x) => x > 0) });
    await onSaved();
  }, "Saved");
  return (
    <Panel title="Calls plan & prices (what customers pay)" action={<button className="btn primary sm" disabled={!!busy} onClick={() => void save()}>{busy ? <Spinner /> : "Save"}</button>}>
      <div className="stack">
        <label className="row" style={{ gap: 10 }}><Switch on={f.offerAll} onChange={(v) => setF({ ...f, offerAll: v })} label="Offer to everyone" />
          <span><b>Offer Calls &amp; SMS to every customer</b><div className="hint">Off: only customers (or brands) you switch on under Users see it.</div></span></label>
        <div className="label">The Calls plan (monthly subscription)</div>
        <div className="grid cols-3" style={{ gap: 12 }}>
          <label className="field" style={{ gridColumn: "span 2" }}><span>Dodo subscription product</span>
            <input className="input mono" value={f.planProductId} placeholder="pdt_…" onChange={(e) => setF({ ...f, planProductId: e.target.value.trim() })} />
            <div className="hint">Create a monthly subscription product in Dodo (e.g. "Calls plan") and paste its ID. Dodo charges it; customers subscribe from their brand's Calls tab.</div>
          </label>
          {num("planMonthly", "Plan price shown, per month", "Match the Dodo product's price.")}
          {num("includedNumbers", "Numbers included", "Unlimited inbound calls, recordings and transcripts on these.", false)}
          {num("numberMonthly", "Each extra number, per month", "Paid from credit. SignalWire charges you about $1/month per number.")}
        </div>
        <div className="label">Pay as you go (from credit)</div>
        <div className="grid cols-3" style={{ gap: 12 }}>
          {num("outboundMinute", "Outbound call, per started minute", "Two legs (you and the customer): your cost is about 1–2¢/min.")}
          {num("smsOut", "Text sent, per segment", "Your cost: under 1¢ plus carrier fees.")}
          {num("smsIn", "Text received", "Usually under 1¢ for you.")}
          {num("lowBalance", "Warn customers below")}
          <label className="field"><span>Top-up buttons ($)</span><input className="input mono" value={Array.isArray(f.topupAmounts) ? f.topupAmounts.join(", ") : String(f.topupAmounts)} onChange={(e) => setF({ ...f, topupAmounts: e.target.value as never })} /></label>
          <label className="field"><span>Smallest custom top-up ($)</span><input className="input mono" inputMode="numeric" value={String(f.minTopup)} onChange={(e) => setF({ ...f, minTopup: e.target.value as never })} /></label>
          <label className="field" style={{ gridColumn: "span 2" }}><span>Dodo product for top-ups</span>
            <input className="input mono" value={f.topupProductId} placeholder="pdt_…" onChange={(e) => setF({ ...f, topupProductId: e.target.value.trim() })} />
            <div className="hint">A one-time product priced at <b>$1.00</b> (e.g. "AuthorityForge credit"). A $50 top-up buys 50 of it. Leave blank to add credit by hand only.</div>
          </label>
          <label className="field"><span>Forwarded calls show</span>
            <Select value={f.forwardCallerId} onChange={(v) => setF({ ...f, forwardCallerId: v as "caller" | "business" })} options={[{ value: "caller", label: "The caller's number" }, { value: "business", label: "The tracking number" }]} />
          </label>
        </div>
        <label className="field"><span>Voicemail greeting (when the business doesn't answer)</span>
          <input className="input" value={f.greeting} onChange={(e) => setF({ ...f, greeting: e.target.value })} /></label>
        <div className="hint">US texting needs a one-time carrier registration (10DLC brand and campaign) in your SignalWire space. Calls work meanwhile.</div>
      </div>
    </Panel>
  );
}

function Customers({ data, reload }: { data: AdminPhone; reload: () => Promise<void> }) {
  const [adjust, setAdjust] = useState<AdminPhone["users"][number] | null>(null);
  return (
    <Panel title="Customers with Calls & SMS">
      {data.users.length === 0 ? <Empty title="Nobody has it yet">Customers subscribe from their brand's Calls tab, or switch it on under Users → their account → Add-ons.</Empty> : (
        <div className="table-wrap">
          <table className="table compact">
            <thead><tr><th>Customer</th><th>Calls plan</th><th className="num">Balance</th><th className="num">Numbers</th><th /></tr></thead>
            <tbody>{data.users.map((u) => (
              <tr key={u.id}>
                <td><b>{u.name || u.email}</b>{u.name && <div className="hint">{u.email}</div>}</td>
                <td><FreePlan u={u} reload={reload} /></td>
                <td className="num" style={{ color: u.balance <= 0 ? "var(--bad)" : undefined }}>{usd(u.balance)}</td>
                <td className="num">{u.numbers}{u.paused > 0 && <div className="hint" style={{ color: "var(--bad)" }}>{u.paused} paused</div>}</td>
                <td><button className="btn ghost sm" onClick={() => setAdjust(u)}>Credit…</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {adjust && <CreditModal uid={adjust.id} who={adjust.name || adjust.email} onClose={() => setAdjust(null)} onDone={async () => { setAdjust(null); await reload(); }} />}
    </Panel>
  );
}

/** Give a customer the Calls plan free (no subscription needed), or take it back. */
function FreePlan({ u, reload }: { u: AdminPhone["users"][number]; reload: () => Promise<void> }) {
  const { busy, run } = useAction();
  return (
    <label className="row" style={{ gap: 6 }}>
      <Switch on={u.phone_plan_free} disabled={!!busy} label="Free Calls plan" onChange={(v) => void run("f", async () => { await api.admin.phonePlanFree(u.id, v); await reload(); }, v ? "Calls plan given free" : "Free Calls plan removed")} />
      <span className="hint">{u.phone_plan_free ? "Free" : "Subscription"}</span>
    </label>
  );
}

function CreditModal({ uid, who, onClose, onDone }: { uid: string; who: string; onClose: () => void; onDone: () => Promise<void> }) {
  const { data } = useLoad(() => api.admin.userCredit(uid), [uid]);
  const { busy, run } = useAction();
  const [amt, setAmt] = useState("");
  const [note, setNote] = useState("");
  const cents = Math.round(Number(amt) * 100);
  return (
    <Modal wide title={`Credit · ${who}`} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Close</button>
      <button className="btn primary" disabled={!!busy || !cents} onClick={() => void run("adj", async () => { await api.admin.adjustCredit(uid, cents, note); await onDone(); }, cents > 0 ? "Credit added" : "Credit removed")}>
        {busy ? <Spinner /> : cents < 0 ? `Remove ${usd(-cents)}` : `Add ${usd(cents || 0)}`}</button>
    </>}>
      <div className="stack">
        <div>Balance: <b>{data ? usd(data.balance) : "…"}</b></div>
        <div className="grid" style={{ gridTemplateColumns: "160px 1fr", gap: 10 }}>
          <label className="field"><span>Amount ($, minus to remove)</span><input className="input mono" value={amt} inputMode="decimal" onChange={(e) => setAmt(e.target.value)} placeholder="25" /></label>
          <label className="field"><span>Note (customer sees it)</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Paid by invoice #1042" /></label>
        </div>
        {data && data.ledger.length > 0 && (
          <div className="table-wrap" style={{ maxHeight: 280 }}>
            <table className="table compact">
              <tbody>{data.ledger.map((l) => <tr key={l.id}><td className="faint">{timeAgo(l.created_at)}</td><td>{l.note}</td><td className="faint">{l.brand ?? ""}</td><td className="num">{l.cents > 0 ? "+" : ""}{usd(l.cents)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

function AllNumbers({ data }: { data: AdminPhone }) {
  const nav = useNavigate();
  return (
    <Panel title={`Numbers (${data.numbers.length})`}>
      {data.numbers.length === 0 ? <Empty title="No numbers yet" /> : (
        <div className="table-wrap">
          <table className="table compact">
            <thead><tr><th>Number</th><th>Brand · customer</th><th>Forwards to</th><th>Texting</th><th>Billing</th><th /></tr></thead>
            <tbody>{data.numbers.map((n) => (
              <tr key={n.id} className="click" onClick={() => nav(`/brands/${n.brand_id}?tab=calls`)}>
                <td><b>{fmtPhone(n.phone)}</b><div className="hint">{n.label}</div></td>
                <td>{n.brand}<div className="hint">{n.email}</div></td>
                <td>{fmtPhone(n.forward_to)}{n.paused && <div><Pill tone="bad">Paused · {n.pause_reason === "credit" ? "credit" : "no plan"}</Pill></div>}</td>
                <td className="hint">{n.sms_status || "off"}</td>
                <td className="faint">{n.provider !== "signalwire" ? "Zernio (old)" : n.included ? "In plan" : n.paid_until ? `Extra · renews ${new Date(n.paid_until).toLocaleDateString()}` : "Extra"}</td>
                <td><Icon name="external" size={13} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/** In a user's admin modal: switch add-ons on and see their credit. */
export function UserAddons({ u }: { u: User }) {
  const { busy, run } = useAction();
  const [on, setOn] = useState(!!u.calltracking);
  const [credit, setCredit] = useState(false);
  const bal = useLoad(() => api.admin.userCredit(u.id), [u.id]);
  if (u.role !== "user") return null;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="label">Add-ons</div>
      <div className="row wrap" style={{ gap: 12 }}>
        <label className="row" style={{ gap: 8 }}>
          <Switch on={on} disabled={!!busy} label="Call tracking & SMS" onChange={(v) => void run("ct", async () => { await api.admin.updateUser(u.id, { calltracking: v }); setOn(v); }, v ? "Calls & SMS turned on — the tab shows on their brands" : "Calls & SMS turned off")} />
          Call tracking &amp; SMS
        </label>
        <span className="hint">Credit: {bal.data ? usd(bal.data.balance) : "…"}</span>
        <button className="btn ghost sm" onClick={() => setCredit(true)}>Add credit…</button>
      </div>
      <div className="hint">{on ? "On for all their brands, unless a brand below is switched off." : "Off — unless a brand below is switched on (or Calls & SMS is offered to everyone)."} They subscribe to the Calls plan; extra numbers, outbound minutes and texts come out of their prepaid credit.</div>
      <BrandAddons email={u.email} customerOn={on} />
      {credit && <CreditModal uid={u.id} who={u.name || u.email} onClose={() => setCredit(false)} onDone={async () => { setCredit(false); await bal.reload(); }} />}
    </div>
  );
}

/** Per brand: follow the customer's setting, or switch Calls & SMS on or off for just this brand. */
function BrandAddons({ email, customerOn }: { email: string; customerOn: boolean }) {
  const { data, reload } = useLoad(() => api.admin.brands(), [email]);
  const { busy, run } = useAction();
  if (!data) return <div className="hint"><Spinner /> Loading brands…</div>;
  const mine = data.brands.filter((b) => b.owner_email === email);
  if (mine.length === 0) return null;
  const val = (v: boolean | null | undefined) => (v === true ? "on" : v === false ? "off" : "follow");
  return (
    <div className="list" style={{ maxHeight: 220, overflow: "auto" }}>
      {mine.map((b) => {
        const v = val(b.calltracking);
        const eff = v === "follow" ? customerOn : v === "on";
        return (
          <div key={b.id} className="list-item">
            <div style={{ flex: 1, minWidth: 0 }}><b className="truncate" style={{ display: "block" }}>{b.name}</b>
              <div className="hint">{eff ? "Calls & SMS shown" : "Calls & SMS hidden"}</div></div>
            <Select value={v} style={{ width: 200 }} onChange={(nv) => void run("b" + b.id, async () => { await api.admin.brandAddons(b.id, nv === "on" ? true : nv === "off" ? false : null); await reload(); }, "Saved")}
              options={[{ value: "follow", label: `Same as customer (${customerOn ? "on" : "off"})` }, { value: "on", label: "On for this brand" }, { value: "off", label: "Off for this brand" }]} />
            {busy === "b" + b.id && <Spinner />}
          </div>
        );
      })}
    </div>
  );
}
