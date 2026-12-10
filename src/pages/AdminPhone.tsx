import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { timeAgo } from "../lib/format";
import type { AdminPhone, PhoneRates, User } from "../lib/types";
import { Empty, ErrorNote, Kpi, Modal, PageLoader, Panel, Pill, Select, Spinner, Switch, useAction, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";
import { fmtPhone } from "./brand/Calls";

/**
 * Admin → Zernio: which networks post through Zernio (per brand accounts) or the direct sign-ins,
 * and the Call tracking & SMS add-on — prices, customers' credit, every number.
 */

const usd = (cents: number) => (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toFixed(2);
const NETS: [string, string][] = [["youtube", "YouTube"], ["facebook", "Facebook"], ["instagram", "Instagram"], ["tiktok", "TikTok"], ["gbp", "Business Profile"], ["x", "X"],
  ["gsc", "Google Search Console"], ["ga", "Google Analytics"]];
const ZERNIO_ONLY = new Set(["x", "ga"]);

export function AdminPhonePanel() {
  const { data, error, loading, reload } = useLoad(() => api.admin.phone());
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data) return null;
  return (
    <div className="stack-lg">
      {!data.configured && <div className="callout warn"><Icon name="alert" />Zernio isn't connected. Add <b className="mono">ZERNIO_API_KEY</b> (and <b className="mono">ZERNIO_WEBHOOK_SECRET</b>, any long random string) to the API server's variables in Railway.</div>}
      {data.configured && !data.webhook && <div className="callout warn"><Icon name="alert" />Add <b className="mono">ZERNIO_WEBHOOK_SECRET</b> (any long random string) so calls and texts arrive instantly. Without it, calls are synced every 10 minutes and incoming texts won't arrive.</div>}
      <SocialRouting routes={data.routes} onSaved={reload} />
      <Rates rates={data.rates} onSaved={reload} />
      <div className="grid cols-4">
        <Kpi label="Top-ups this month" value={usd(data.month.topups)} />
        <Kpi label="Numbers billed" value={usd(data.month.numbers)} />
        <Kpi label="Calls billed" value={usd(data.month.calls)} />
        <Kpi label="Texts billed" value={usd(data.month.sms)} />
      </div>
      <Customers data={data} reload={reload} />
      <AllNumbers data={data} />
    </div>
  );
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
      <p className="muted" style={{ marginTop: 0 }}>Zernio: each brand connects its own accounts in Studio. Direct: your own YouTube/Google, Facebook/Instagram and TikTok apps, connected per user. Switch a network to direct if Zernio has trouble — posts already scheduled keep the way they were set up. Search Console through Zernio adds search performance (queries, pages, clicks) to each brand; direct keeps index checks only.</p>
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
  const num = (k: keyof PhoneRates, label: string, hint?: string) => (
    <label className="field"><span>{label}</span>
      <div className="row" style={{ gap: 4 }}><span className="faint">$</span>
        <input className="input mono" inputMode="decimal" value={String(f[k] ?? "")} onChange={(e) => setF({ ...f, [k]: e.target.value as never })} /></div>
      {hint && <div className="hint">{hint}</div>}
    </label>
  );
  const save = () => run("rates", async () => {
    const n = (v: unknown) => Number(v) || 0;
    await api.admin.savePhone({ ...f, numberMonthly: n(f.numberMonthly), minute: n(f.minute), recordingMinute: n(f.recordingMinute), transcriptMinute: n(f.transcriptMinute),
      smsOut: n(f.smsOut), smsIn: n(f.smsIn), lowBalance: n(f.lowBalance), minTopup: Math.round(n(f.minTopup)),
      topupAmounts: String(f.topupAmounts).split(/[ ,]+/).map(Number).filter((x) => x > 0) });
    await onSaved();
  }, "Prices saved");
  return (
    <Panel title="Calls & SMS prices (what customers pay)" action={<button className="btn primary sm" disabled={!!busy} onClick={() => void save()}>{busy ? <Spinner /> : "Save prices"}</button>}>
      <div className="grid cols-3" style={{ gap: 12 }}>
        {num("numberMonthly", "Number, per month", "Zernio charges you $3/month for a US number.")}
        {num("minute", "Call, per started minute", "Your cost is the carrier's rate (~1–2¢/min).")}
        {num("recordingMinute", "Recording, extra per minute", "Your cost: 0.4¢/min.")}
        {num("transcriptMinute", "Transcript, extra per minute", "Your cost: 3¢/min.")}
        {num("smsOut", "Text sent, per segment", "Your cost: from 0.8¢ per segment.")}
        {num("smsIn", "Text received", "Usually free for you.")}
        {num("lowBalance", "Warn customers below")}
        <label className="field"><span>Top-up buttons ($)</span><input className="input mono" value={Array.isArray(f.topupAmounts) ? f.topupAmounts.join(", ") : String(f.topupAmounts)} onChange={(e) => setF({ ...f, topupAmounts: e.target.value as never })} /></label>
        <label className="field"><span>Smallest custom top-up ($)</span><input className="input mono" inputMode="numeric" value={String(f.minTopup)} onChange={(e) => setF({ ...f, minTopup: e.target.value as never })} /></label>
        <label className="field" style={{ gridColumn: "span 2" }}><span>Dodo product for top-ups</span>
          <input className="input mono" value={f.topupProductId} placeholder="pdt_…" onChange={(e) => setF({ ...f, topupProductId: e.target.value.trim() })} />
          <div className="hint">Create a one-time product priced at <b>$1.00</b> in Dodo (e.g. "AuthorityForge credit") and paste its ID. A $50 top-up buys 50 of it. Leave blank to add credit by hand only.</div>
        </label>
        <label className="field"><span>Forwarded calls show</span>
          <Select value={f.forwardCallerId} onChange={(v) => setF({ ...f, forwardCallerId: v as "caller" | "business" })} options={[{ value: "caller", label: "The caller's number" }, { value: "business", label: "The tracking number" }]} />
        </label>
        <label className="row" style={{ gap: 8, alignSelf: "end", paddingBottom: 10 }}><Switch on={f.defaultTranscribe} onChange={(v) => setF({ ...f, defaultTranscribe: v })} label="Transcripts on by default" />Transcripts on for new numbers</label>
      </div>
      <div className="hint" style={{ marginTop: 10 }}>US texting needs a one-time carrier registration per business (Zernio: $9 + $4–20/month per campaign). Numbers that need it show "waiting on carrier registration" — register in the Zernio dashboard; incoming texts and calls work meanwhile.</div>
    </Panel>
  );
}

function Customers({ data, reload }: { data: AdminPhone; reload: () => Promise<void> }) {
  const [adjust, setAdjust] = useState<AdminPhone["users"][number] | null>(null);
  return (
    <Panel title="Customers with Calls & SMS">
      {data.users.length === 0 ? <Empty title="Nobody has it yet">Turn it on for a customer under Users → their account → Add-ons.</Empty> : (
        <div className="table-wrap">
          <table className="table compact">
            <thead><tr><th>Customer</th><th>Add-on</th><th className="num">Balance</th><th className="num">Numbers</th><th /></tr></thead>
            <tbody>{data.users.map((u) => (
              <tr key={u.id}>
                <td><b>{u.name || u.email}</b>{u.name && <div className="hint">{u.email}</div>}</td>
                <td>{u.calltracking ? <Pill tone="good">On</Pill> : <Pill>Off</Pill>}</td>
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
            <thead><tr><th>Number</th><th>Brand · customer</th><th>Forwards to</th><th>Texting</th><th>Renews</th><th /></tr></thead>
            <tbody>{data.numbers.map((n) => (
              <tr key={n.id} className="click" onClick={() => nav(`/brands/${n.brand_id}?tab=calls`)}>
                <td><b>{fmtPhone(n.phone)}</b><div className="hint">{n.label}</div></td>
                <td>{n.brand}<div className="hint">{n.email}</div></td>
                <td>{fmtPhone(n.forward_to)}{n.paused && <div><Pill tone="bad">Paused</Pill></div>}</td>
                <td className="hint">{n.sms_status || "off"}</td>
                <td className="faint">{n.paid_until ? new Date(n.paid_until).toLocaleDateString() : "—"}</td>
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
      <div className="hint">{on ? "On for all their brands, unless a brand below is switched off." : "Off — unless a brand below is switched on."} Numbers, minutes and texts come out of their prepaid credit.</div>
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
