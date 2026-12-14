import { Fragment, useEffect, useState } from "react";
import { api } from "../lib/api";
import type { AdminCredits, CreditSettings } from "../lib/types";
import { money } from "../components/CreditPrompt";
import { Field, Panel, Pill, Select, Spinner, Switch, useAction, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";
import { UsageLimitsPanel } from "../components/UsageNote";

const MODES = [
  { value: "byok", label: "Own API keys only" },
  { value: "allowance", label: "Allowance, then credits" },
  { value: "credits", label: "Everything from credits" },
  { value: "free", label: "Free (never charged)" },
];
const MODE_HINT: Record<string, string> = {
  byok: "Their own API keys do the work; yours are never used for what they can connect (they're asked to connect a key). Google language, Maps, search results, sign-ins and call transcripts stay included. Credit is only for Calls & SMS. To let them use your API, pick credits or allowance and give them credit.",
  allowance: "The plan's monthly allowances are included; going past one is paid from credit.",
  credits: "Every run is paid from credit (no API keys needed).",
  free: "Nothing is charged.",
};
const usd = (v: number, dp = 4) => `$${v.toFixed(v >= 1 ? 2 : dp)}`;
const VENDOR: Record<string, string> = {
  anthropic: "Claude (Anthropic)", gemini_api: "Gemini (writer, images, Omni Flash video)", veo: "Veo (Vertex)", edenai: "Eden AI", dataforseo: "DataForSEO",
  brightdata: "Bright Data", gmaps: "Google Maps (Places)", scrapeless: "Scrapeless", openai: "OpenAI (ChatGPT)", meta: "Meta AI (Muse)", google_nl: "Google Natural Language",
  sapling: "Sapling", omega: "Omega Indexer", listingsapi: "ListingsAPI",
};
const PER_CALL_HINT: Record<string, string> = {
  gmaps: "per request", brightdata: "per search request", "brightdata:dataset": "per AI engine check", "brightdata:resi": "per residential page load",
  google_nl: "per feature per 1,000 characters", dataforseo: "fallback (DataForSEO reports its own cost)",
  edenai: "fallback (Eden AI reports its own cost)", scrapeless: "per request", sapling: "per request", omega: "per link", "meta:image": "per Muse Image photo",
};

/** Admin: pay-as-you-go credits — markup, price per action, what providers charge us, and cost vs revenue. */
export function AdminCreditsPanel() {
  const [days, setDays] = useState(30);
  const d = useLoad(() => api.admin.credits(days), [days]);
  const { busy, run } = useAction();
  const [st, setSt] = useState<CreditSettings | null>(null);
  useEffect(() => { if (d.data) setSt(JSON.parse(JSON.stringify(d.data.settings))); }, [d.data]);
  if (!d.data || !st) return <div className="empty"><Spinner /></div>;
  const data: AdminCredits = d.data;
  const dirty = JSON.stringify(st) !== JSON.stringify(data.settings);
  const save = () => run("save", async () => { await api.admin.saveCredits(st); await d.reload(); }, "Credit settings saved");
  const setAct = (k: string, f: "markup" | "seed", v: string) => setSt((x) => {
    const a = { ...(x!.actions[k] ?? {}) };
    if (v === "") delete a[f]; else a[f] = Number(v);
    const actions = { ...x!.actions, [k]: a };
    if (a.markup === undefined && a.seed === undefined) delete actions[k];
    return { ...x!, actions };
  });
  const rates = { ...data.defaultRates, ...(st.rates ?? {}) };
  const perCall = { ...data.defaultRates.perCall, ...(st.rates?.perCall ?? {}) };
  const tokens = { ...data.defaultRates.tokens, ...(st.rates?.tokens ?? {}) };
  const video = { ...data.defaultRates.videoSecond, ...(st.rates?.videoSecond ?? {}) };
  const setRate = (part: "perCall" | "videoSecond", k: string, v: string) => setSt((x) => ({ ...x!, rates: { ...x!.rates, [part]: { ...((x!.rates?.[part] as Record<string, number>) ?? {}), [k]: Number(v) } } }));
  const setTok = (k: string, i: 0 | 1, v: string) => setSt((x) => {
    const cur = (x!.rates?.tokens?.[k] ?? tokens[k] ?? [0, 0]) as [number, number];
    const n: [number, number] = [cur[0], cur[1]];
    n[i] = Number(v);
    return { ...x!, rates: { ...x!.rates, tokens: { ...(x!.rates?.tokens ?? {}), [k]: n } } };
  });
  const groups = [...new Set(data.report.actions.map((a) => a.group))];
  const byAction = new Map(data.report.byAction.map((r) => [r.action, r]));
  const totCost = data.report.byAction.reduce((n, r) => n + r.cost, 0);
  const totPaidCost = data.report.byAction.reduce((n, r) => n + r.paid_cost, 0);
  const totCharged = data.report.byAction.reduce((n, r) => n + r.charged, 0);
  const saveBtn = <button className="btn primary sm" disabled={!dirty || busy === "save"} onClick={() => void save()}>{busy === "save" ? <Spinner /> : "Save"}</button>;

  return (
    <div className="stack-lg">
      <UsageLimitsPanel />
      <Panel title="Pay-as-you-go credits" action={saveBtn}>
        <div className="stack">
          <label className="row" style={{ gap: 10 }}><Switch on={st.enabled} onChange={(v) => setSt({ ...st, enabled: v })} label="Credits on" />
            <span><b>Charge customers from credit</b><div className="hint">Before each paid run customers see the price and can top up. Runs are metered (what the providers charge us) and charged that cost plus your markup, never more than the amount they agreed to. Admins and work on a customer's own API keys are never charged.</div></span></label>
          <div className="grid" style={{ gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
            <Field label="Markup (%)" type="number" min={0} value={String(st.markup)} onChange={(e) => setSt({ ...st, markup: Number(e.target.value) })} />
            <Field label="Most it can cost (% over estimate)" type="number" min={1} value={String(st.buffer)} onChange={(e) => setSt({ ...st, buffer: Number(e.target.value) })} />
            <Field label="Smallest charge (cents)" type="number" min={0} value={String(st.minCents)} onChange={(e) => setSt({ ...st, minCents: Number(e.target.value) })} />
            <label className="row" style={{ gap: 8, alignSelf: "end", paddingBottom: 10 }}><Switch on={st.learn} onChange={(v) => setSt({ ...st, learn: v })} label="Learn" />Estimate from real runs</label>
          </div>
          <div className="hint">Top-ups use the Dodo product and amounts set under <b>Phone · SignalWire</b> → credit top-ups (one shared balance).</div>
          <div className="label" style={{ marginTop: 6 }}>How each plan pays</div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
            {data.plans.map((p) => {
              const m = st.planModes[p.key] || "allowance";
              return (
                <label key={p.key} className="field"><span>{p.name}</span>
                  <Select value={m} onChange={(v) => setSt({ ...st, planModes: { ...st.planModes, [p.key]: v } })} options={MODES} />
                  <span className="hint">{MODE_HINT[m]}</span>
                </label>
              );
            })}
          </div>
          <div className="hint">You can also set one customer's mode in Users → the customer → Billing mode.</div>
        </div>
      </Panel>

      <LoadCredit />

      <Panel title="Markup by provider" action={saveBtn}>
        <p className="hint" style={{ marginTop: 0 }}>Charge a different markup for one provider's usage, for example more when Muse runs through Eden AI. A run that uses several providers is charged each at its own markup. Leave a box empty to use the action's markup ({st.markup}% by default).</p>
        <div className="grid" style={{ gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
          {Object.entries(VENDOR).map(([k, label]) => (
            <Field key={k} label={`${label} (%)`} type="number" min={0} max={1000} placeholder={String(st.markup)}
              value={st.vendorMarkup?.[k] === undefined ? "" : String(st.vendorMarkup[k])}
              onChange={(e) => {
                const vm = { ...(st.vendorMarkup ?? {}) };
                if (e.target.value === "") delete vm[k]; else vm[k] = Number(e.target.value);
                setSt({ ...st, vendorMarkup: vm });
              }} />
          ))}
        </div>
      </Panel>

      <Panel title="Prices per action" action={saveBtn}>
        <p className="hint" style={{ marginTop: 0 }}>Cost to us per unit is measured from recent runs once there are at least 5; until then it uses the starting cost. Customers pay cost × (1 + markup). Leave a box empty to use the default.</p>
        <div className="table-wrap">
          <table className="table compact">
            <thead><tr><th>Action</th><th>Unit</th><th>Cost to us / unit</th><th>Starting cost</th><th>Markup %</th><th>Customer price / unit</th></tr></thead>
            <tbody>{groups.map((g) => (
              <Fragment key={g}>
                <tr><td colSpan={6} className="label" style={{ paddingTop: 14 }}>{g}</td></tr>
                {data.report.actions.filter((a) => a.group === g).map((a) => (
                  <tr key={a.key}>
                    <td><b>{a.label}</b></td>
                    <td className="hint">{a.unit}</td>
                    <td>{usd(a.perUnit)} {a.measured ? <Pill tone="good">measured</Pill> : <Pill>starting</Pill>}</td>
                    <td><input className="input" style={{ width: 100 }} type="number" step="0.001" min={0} placeholder={usd(a.seed)} value={st.actions[a.key]?.seed ?? ""} onChange={(e) => setAct(a.key, "seed", e.target.value)} /></td>
                    <td><input className="input" style={{ width: 80 }} type="number" min={0} placeholder={String(st.markup)} value={st.actions[a.key]?.markup ?? ""} onChange={(e) => setAct(a.key, "markup", e.target.value)} /></td>
                    <td>{usd(a.perUnit * (1 + (st.actions[a.key]?.markup ?? st.markup) / 100))}</td>
                  </tr>
                ))}
              </Fragment>
            ))}</tbody>
          </table>
        </div>
      </Panel>

      <Panel title="What providers charge us" action={saveBtn}>
        <p className="hint" style={{ marginTop: 0 }}>DataForSEO and Eden AI report their exact cost on every request, so those are used as-is. AI writers are priced from the tokens each answer used; everything else at these rates. Starting values are estimates: set them to what your accounts are billed.</p>
        <div className="grid cols-2" style={{ gap: 18 }}>
          <div className="stack" style={{ gap: 6 }}>
            <b>AI models ($ per million tokens: in / out)</b>
            {Object.keys(tokens).sort().map((k) => (
              <div key={k} className="row" style={{ gap: 6 }}>
                <span className="mono" style={{ flex: 1, fontSize: 12 }}>{k}…</span>
                <input className="input" style={{ width: 80 }} type="number" step="0.01" value={tokens[k][0]} onChange={(e) => setTok(k, 0, e.target.value)} />
                <input className="input" style={{ width: 80 }} type="number" step="0.01" value={tokens[k][1]} onChange={(e) => setTok(k, 1, e.target.value)} />
              </div>
            ))}
            <AddModelRate onAdd={(k) => setTok(k, 0, "0")} />
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <b>Per request / unit</b>
            {Object.keys(perCall).sort().map((k) => (
              <div key={k} className="row" style={{ gap: 6 }}>
                <span style={{ flex: 1, fontSize: 13 }}>{VENDOR[k.split(":")[0]] ?? k}{k.includes(":") ? ` · ${k.split(":")[1]}` : ""} <span className="hint">{PER_CALL_HINT[k] ?? "per request"}</span></span>
                <input className="input" style={{ width: 100 }} type="number" step="0.0001" min={0} value={perCall[k]} onChange={(e) => setRate("perCall", k, e.target.value)} />
              </div>
            ))}
            <b style={{ marginTop: 10 }}>Video and images</b>
            {Object.keys(video).sort().map((k) => (
              <div key={k} className="row" style={{ gap: 6 }}>
                <span style={{ flex: 1, fontSize: 13 }}><span className="mono">{k}…</span> <span className="hint">per second</span></span>
                <input className="input" style={{ width: 100 }} type="number" step="0.01" min={0} value={video[k]} onChange={(e) => setRate("videoSecond", k, e.target.value)} />
              </div>
            ))}
            <div className="row" style={{ gap: 6 }}><span style={{ flex: 1, fontSize: 13 }}>Omni Flash <span className="hint">per video</span></span>
              <input className="input" style={{ width: 100 }} type="number" step="0.01" min={0} value={rates.omniVideo} onChange={(e) => setSt({ ...st, rates: { ...st.rates, omniVideo: Number(e.target.value) } })} /></div>
            <div className="row" style={{ gap: 6 }}><span style={{ flex: 1, fontSize: 13 }}>Gemini image <span className="hint">per image</span></span>
              <input className="input" style={{ width: 100 }} type="number" step="0.001" min={0} value={rates.geminiImage} onChange={(e) => setSt({ ...st, rates: { ...st.rates, geminiImage: Number(e.target.value) } })} /></div>
          </div>
        </div>
      </Panel>

      <Panel title="Cost and revenue" action={<Select value={String(days)} onChange={(v) => setDays(Number(v))} options={[7, 30, 90, 365].map((n) => ({ value: String(n), label: `Last ${n} days` }))} />}>
        <div className="row wrap" style={{ gap: 18, marginBottom: 12 }}>
          <div><div className="label">Provider cost (all runs)</div><b style={{ fontSize: 20 }}>{usd(totCost, 2)}</b></div>
          <div><div className="label">Cost of paid runs</div><b style={{ fontSize: 20 }}>{usd(totPaidCost, 2)}</b></div>
          <div><div className="label">Charged to customers</div><b style={{ fontSize: 20 }}>{money(totCharged)}</b></div>
          <div><div className="label">Margin on paid runs</div><b style={{ fontSize: 20 }}>{usd(totCharged / 100 - totPaidCost, 2)}</b></div>
        </div>
        <div className="grid cols-2" style={{ gap: 18 }}>
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Action</th><th>Runs</th><th>Cost</th><th>Charged</th></tr></thead>
              <tbody>{data.report.byAction.length === 0 ? <tr><td colSpan={4} className="hint">No runs yet.</td></tr> : data.report.byAction.map((r) => (
                <tr key={r.action}><td>{data.report.actions.find((a) => a.key === r.action)?.label ?? r.action}</td><td>{r.runs}</td><td>{usd(r.cost, 2)}</td><td>{money(r.charged)}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Provider</th><th>Requests</th><th>Cost</th><th>On customer keys</th></tr></thead>
              <tbody>{data.report.byVendor.length === 0 ? <tr><td colSpan={4} className="hint">Nothing yet.</td></tr> : data.report.byVendor.map((v) => (
                <tr key={v.vendor}><td>{VENDOR[v.vendor] ?? v.vendor}</td><td>{v.calls}</td><td>{usd(v.cost, 2)}</td><td>{v.own_calls}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
        {byAction.size === 0 && <p className="hint">Runs are recorded once credits are switched on.</p>}
      </Panel>
    </div>
  );
}

function AddModelRate({ onAdd }: { onAdd: (k: string) => void }) {
  const [k, setK] = useState("");
  return (
    <div className="row" style={{ gap: 6 }}>
      <input className="input mono" style={{ flex: 1 }} placeholder="model name starts with… e.g. gpt-6" value={k} onChange={(e) => setK(e.target.value.trim())} />
      <button className="btn sm" disabled={!k} onClick={() => { onAdd(k); setK(""); }}><Icon name="plus" size={13} />Add model</button>
    </div>
  );
}

/** One customer's billing mode (Users → customer). */
export function UserBillingMode({ uid, value }: { uid: string; value: string }) {
  const { busy, run } = useAction();
  const [m, setM] = useState(value);
  const [eff, setEff] = useState("");
  return (
    <div className="row wrap" style={{ gap: 10, alignItems: "end" }}>
      <label className="field" style={{ flex: 1, minWidth: 260 }}><span>Billing mode</span>
        <Select value={m} onChange={(v) => { setM(v); void run("bm", async () => { const r = await api.admin.setBillingMode(uid, v); setEff(r.effective); }, "Billing mode saved"); }}
          options={[{ value: "", label: "Follow their plan" }, ...MODES]} />
      </label>
      <span className="hint" style={{ paddingBottom: 10 }}>{busy === "bm" ? <Spinner /> : eff ? `Now: ${MODES.find((x) => x.value === eff)?.label}` : MODE_HINT[m] ?? "Uses the plan's setting under Admin → Credits."}</span>
    </div>
  );
}

/** Load (or take back) credit for a customer, e.g. so they can test paid runs. */
export function UserCredit({ uid }: { uid: string }) {
  const c = useLoad(() => api.admin.userCredit(uid), [uid]);
  const { busy, run } = useAction();
  const [amt, setAmt] = useState("");
  const [note, setNote] = useState("");
  const add = (cents: number) => run("c" + cents, async () => { await api.admin.adjustCredit(uid, cents, note.trim() || (cents > 0 ? "Credit added by AuthorityForge" : "Credit removed by AuthorityForge")); setAmt(""); setNote(""); await c.reload(); },
    cents > 0 ? `Added ${money(cents)}` : `Removed ${money(-cents)}`);
  const custom = Math.round(Number(amt) * 100);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row between"><div className="label">Credit</div><b>{c.data ? money(c.data.balance) : <Spinner />}</b></div>
      <div className="row wrap" style={{ gap: 6 }}>
        {[500, 2500, 10000].map((n) => <button key={n} className="btn sm" disabled={!!busy} onClick={() => void add(n)}>{busy === "c" + n ? <Spinner /> : <Icon name="plus" size={13} />}{money(n).replace(".00", "")}</button>)}
        <input className="input mono" style={{ width: 110 }} inputMode="decimal" placeholder="$ amount" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.-]/g, ""))} />
        <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Note the customer sees (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn sm" disabled={!!busy || !custom} onClick={() => void add(custom)}>{custom < 0 ? "Remove" : "Add"}</button>
      </div>
      {c.data && c.data.ledger.length > 0 && (
        <div className="table-wrap" style={{ maxHeight: 180, overflow: "auto" }}>
          <table className="table compact"><tbody>{c.data.ledger.slice(0, 20).map((l) => (
            <tr key={l.id}><td className="hint">{new Date(l.created_at).toLocaleDateString()}</td><td>{l.note}</td><td className="hint">{l.brand ?? ""}</td><td className="num">{l.cents > 0 ? "+" : ""}{money(l.cents)}</td></tr>
          ))}</tbody></table>
        </div>
      )}
    </div>
  );
}

/** Admin → Credits: load credit for any customer. */
export function LoadCredit() {
  const users = useLoad(() => api.admin.users());
  const [uid, setUid] = useState("");
  const list = (users.data?.users ?? []).filter((u) => u.role === "user");
  return (
    <Panel title="Load credit for a customer">
      <div className="stack">
        <p className="hint" style={{ margin: 0 }}>Add credit so a customer can test paid runs (or to settle an invoice paid another way). Use a minus amount to take it back. It shows in their credit history with your note.</p>
        <Select value={uid} onChange={setUid} options={[{ value: "", label: "Pick a customer…" }, ...list.map((u) => ({ value: u.id, label: u.name ? `${u.name} (${u.email})` : u.email }))]} />
        {uid && <UserCredit key={uid} uid={uid} />}
      </div>
    </Panel>
  );
}

/** Whether this customer sees "Your API connections" in Settings and can use their own API accounts. */
export function UserOwnKeys({ uid, value }: { uid: string; value: boolean | null | undefined }) {
  const { run } = useAction();
  const [v, setV] = useState<string>(value === true ? "on" : value === false ? "off" : "");
  return (
    <label className="field"><span>Own API accounts</span>
      <Select value={v} onChange={(nv) => { setV(nv); void run("ok", async () => { await api.admin.updateUser(uid, { own_keys: nv === "on" ? true : nv === "off" ? false : null }); },
        nv === "on" ? "They can now connect their own API accounts in Settings" : nv === "off" ? "Hidden from them; any keys they saved aren't used" : "Following their plan"); }}
        options={[{ value: "", label: "Follow their plan" }, { value: "off", label: "Hidden (they pay with credits)" }, { value: "on", label: "Allowed (Settings → Your API connections)" }]} />
      <span className="hint">When allowed, runs on their own keys aren't charged from credit.</span>
    </label>
  );
}
