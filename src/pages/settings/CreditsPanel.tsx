import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { openExternal } from "../../lib/secure";
import { timeAgo } from "../../lib/format";
import { money } from "../../components/CreditPrompt";
import { Panel, Pill, Spinner, useAction, useLoad } from "../../components/ui";
import { Icon } from "../../components/Icon";

const MODE: Record<string, string> = {
  byok: "Your own API connections do the work at no charge from us. If something needs a service you haven't connected, it runs on ours and is paid from this credit; with no credit, you'll be asked to connect your key in Your API connections.",
  allowance: "Your plan includes its monthly allowances. If you go past one (for example more video clips or Maps grid scans), you can keep going and pay from credit; you'll always see the price first.",
  credits: "Everything that uses AI or data services is paid from your credit as you go: no API accounts to set up. You'll see the price before each run and are charged for what it actually uses.",
  free: "Nothing is charged to your credit.",
};

/** The customer's credit: balance, top-up and what each run cost. */
export function CreditsPanel() {
  const credit = useLoad(() => api.credit());
  const runs = useLoad(() => api.creditRuns());
  const { busy, run } = useAction();
  const [waiting, setWaiting] = useState(false);
  const [custom, setCustom] = useState("");
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => { void credit.reload(); }, 5000);
    const stop = setTimeout(() => setWaiting(false), 5 * 60000);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!runs.data?.enabled) return null;
  const c = credit.data;
  const topup = (d: number) => run("t" + d, async () => { const r = await api.topup(d); await openExternal(r.url); setWaiting(true); });
  const list = runs.data.runs ?? [];
  return (
    <Panel title="Credit" action={c ? <b style={{ fontSize: 18 }}>{money(c.balance)}</b> : <Spinner />}>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>{MODE[runs.data.mode] ?? MODE.allowance}</p>
        {c && (c.rates.topups ? (
          <div className="row wrap" style={{ gap: 6 }}>
            {c.rates.topupAmounts.map((a) => <button key={a} className="btn sm" disabled={!!busy} onClick={() => void topup(a)}>{busy === "t" + a ? <Spinner /> : <Icon name="plus" size={13} />}Add ${a}</button>)}
            <input className="input" style={{ width: 100 }} inputMode="numeric" placeholder={`$${c.rates.minTopup}+`} value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, ""))} />
            <button className="btn ghost sm" disabled={!!busy || Number(custom) < c.rates.minTopup} onClick={() => void topup(Number(custom))}>Add</button>
            {waiting && <span className="hint"><Spinner /> Finish paying in your browser…</span>}
          </div>
        ) : <div className="hint">Online top-ups aren't set up yet. Ask us to add credit to your account.</div>)}
        {list.length > 0 && (
          <div className="table-wrap" style={{ maxHeight: 340, overflow: "auto" }}>
            <table className="table compact">
              <thead><tr><th>What</th><th>Brand</th><th>Quoted</th><th>Charged</th><th>When</th></tr></thead>
              <tbody>{list.map((r) => (
                <tr key={r.id}>
                  <td>{r.note || r.action}</td>
                  <td className="hint">{r.brand ?? ""}</td>
                  <td className="hint">about {money(r.quote_cents)}</td>
                  <td>{r.status === "open" ? <Pill tone="warn">Running</Pill> : <b>{money(r.charged_cents)}</b>}</td>
                  <td className="hint">{timeAgo(r.created_at)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}
