import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { openExternal } from "../../lib/secure";
import type { BrandBundle, BrandGoogle, GaReport, GscRow, SearchPerf, SiteAnalytics } from "../../lib/types";
import { Empty, ErrorNote, Kpi, PageLoader, Panel, Select, Spinner, useAction, useLoad, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext } from "./common";

/** Search & traffic: Google Search Console performance and Google Analytics for this brand. */

const n0 = (v: number | undefined) => Math.round(v ?? 0).toLocaleString("en-US");
const pct = (v: number | undefined) => `${((v ?? 0) * 100).toFixed(1)}%`;
const change = (cur: number, prev: number) => {
  if (!prev) return null;
  const d = (cur - prev) / prev;
  return <span style={{ color: d >= 0 ? "var(--good)" : "var(--bad)" }}>{d >= 0 ? "▲" : "▼"} {Math.abs(d * 100).toFixed(0)}%</span>;
};
const DAYS = [{ value: "7", label: "Last 7 days" }, { value: "28", label: "Last 28 days" }, { value: "90", label: "Last 3 months" }, { value: "180", label: "Last 6 months" }];

export default function Google({ b }: { b: BrandBundle; reload: () => void }) {
  const brandId = b.brand.id;
  const { data, error, loading, reload } = useLoad(() => api.brandGoogle(brandId, true), [brandId]);
  const [days, setDays] = useState(28);
  const [waiting, setWaiting] = useState(false);
  usePoll(waiting, async () => { await reload(); }, 5000);
  useEffect(() => { if (!waiting) return; const t = setTimeout(() => setWaiting(false), 180_000); return () => clearTimeout(t); }, [waiting]);
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data) return null;
  if (!data.enabled) return <Empty title="Search & traffic reports aren't set up on this server yet" />;
  return (
    <div className="stack-lg">
      <Connections brandId={brandId} data={data} reload={reload} onWaiting={() => setWaiting(true)} waiting={waiting} />
      {(data.gsc.connected || data.ga.connected) && (
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <Select value={String(days)} style={{ width: 180 }} onChange={(v) => setDays(Number(v))} options={DAYS} />
        </div>
      )}
      {data.gsc.connected && <SearchPanel brandId={brandId} days={days} />}
      {data.ga.connected && <AnalyticsPanel brandId={brandId} days={days} />}
    </div>
  );
}

function Connections({ brandId, data, reload, onWaiting, waiting }: { brandId: number; data: BrandGoogle; reload: () => Promise<void>; onWaiting: () => void; waiting: boolean }) {
  const { can } = useSession();
  const { busy, run } = useAction();
  const connect = (k: "gsc" | "ga") => run("c" + k, async () => { const r = await api.brandGoogleConnect(brandId, k); await openExternal(r.url); onWaiting(); });
  const row = (k: "gsc" | "ga", label: string, on: boolean, name: string) => {
    const others = data.accounts.filter((a) => a.type === k);
    return (
      <div className="list-item" style={{ alignItems: "center" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{label}</b>
          <div className="hint">{on ? <>Connected · <span className="selectable">{name}</span></> : others.length > 0 ? `Pick the ${k === "gsc" ? "site" : "property"} for this brand` : "Not connected"}</div>
        </div>
        {(on ? others.length > 1 : others.length > 0) && can("manage_brands") && (
          <Select value={others.find((a) => a.name === name || a.id.endsWith("|" + name))?.id ?? ""} style={{ width: 280 }} onChange={(v) => v && void run("u" + k, async () => { await api.googleUse(brandId, k, v); await reload(); }, on ? "Switched" : "Connected")}
            options={[...(on ? [] : [{ value: "", label: k === "gsc" ? "Choose a site…" : "Choose a property…" }]), ...others.map((a) => ({ value: a.id, label: a.platform && data.gscRoute === "direct" ? `${a.name} (${a.platform})` : a.name }))]} />
        )}
        {can("manage_brands") && (on
          ? <button className="btn ghost sm" disabled={!!busy} onClick={() => { if (window.confirm(`Disconnect ${label} from this brand?`)) void run("d" + k, async () => { await api.googleDisconnect(brandId, k); await reload(); }, "Disconnected"); }}><Icon name="trash" size={13} /></button>
          : <button className="btn sm" disabled={!!busy} onClick={() => void connect(k)}>{busy === "c" + k ? <Spinner /> : <Icon name="plus" size={13} />}Connect</button>)}
      </div>
    );
  };
  return (
    <Panel title="Google connections">
      <p className="muted" style={{ marginTop: 0 }}>Sign in with the Google account that manages this business's website, then pick the site and the Analytics property.</p>
      <div className="list">
        {row("gsc", "Google Search Console", data.gsc.connected, data.gsc.site)}
        {row("ga", "Google Analytics (GA4)", data.ga.connected, data.ga.property)}
      </div>
      {waiting && <div className="hint" style={{ marginTop: 8 }}><Spinner /> Finish signing in in your browser — it shows up here when done.</div>}
    </Panel>
  );
}

function Trend({ points, label }: { points: { x: string; y: number }[]; label: string }) {
  if (points.length < 2) return null;
  const max = Math.max(...points.map((p) => p.y), 1);
  const w = 100 / (points.length - 1);
  const d = points.map((p, i) => `${i ? "L" : "M"}${(i * w).toFixed(2)},${(40 - (p.y / max) * 36).toFixed(2)}`).join(" ");
  return (
    <div>
      <div className="label" style={{ marginBottom: 4 }}>{label}</div>
      <svg viewBox="0 0 100 42" preserveAspectRatio="none" style={{ width: "100%", height: 90 }}>
        <path d={`${d} L100,42 L0,42 Z`} fill="var(--accent-soft)" stroke="none" />
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="row between hint"><span>{points[0].x}</span><span>{points[points.length - 1].x}</span></div>
    </div>
  );
}

function SearchPanel({ brandId, days }: { brandId: number; days: number }) {
  const { data, error, loading, reload } = useLoad(() => api.searchPerf(brandId, days), [brandId, days]);
  const [view, setView] = useState<"queries" | "pages">("queries");
  if (loading && !data) return <Panel title="Google search"><Spinner /></Panel>;
  if (error && !data) return <Panel title="Google search"><ErrorNote text={error} onRetry={reload} /></Panel>;
  if (!data) return null;
  const p: SearchPerf = data;
  const rows: GscRow[] = (view === "queries" ? p.queries : p.pages) ?? [];
  return (
    <Panel title={<span>Google search <span className="faint" style={{ fontWeight: 400 }}>· {p.site} · {p.from} – {p.to}</span></span>}>
      <div className="grid cols-4" style={{ marginBottom: 14 }}>
        <Kpi label="Clicks" value={n0(p.total.clicks)} sub={change(p.total.clicks, p.previous.clicks)} />
        <Kpi label="Impressions" value={n0(p.total.impressions)} sub={change(p.total.impressions, p.previous.impressions)} />
        <Kpi label="Click-through" value={pct(p.total.ctr)} />
        <Kpi label="Avg position" value={(p.total.position || 0).toFixed(1)} sub={p.previous.position ? `was ${p.previous.position.toFixed(1)}` : undefined} />
      </div>
      <Trend label="Clicks per day" points={(p.trend ?? []).map((r) => ({ x: r.keys?.[0] ?? "", y: r.clicks }))} />
      <div className="segmented" style={{ margin: "14px 0 10px" }}>
        <button className={view === "queries" ? "on" : ""} onClick={() => setView("queries")}>Searches</button>
        <button className={view === "pages" ? "on" : ""} onClick={() => setView("pages")}>Pages</button>
      </div>
      {rows.length === 0 ? <Empty title="No search data for these dates" /> : (
        <div className="table-wrap" style={{ maxHeight: 460 }}>
          <table className="table compact">
            <thead><tr><th>{view === "queries" ? "Search" : "Page"}</th><th className="num">Clicks</th><th className="num">Impressions</th><th className="num">CTR</th><th className="num">Position</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i}>
                <td style={{ maxWidth: 460 }}>{view === "pages" ? <Ext url={r.keys?.[0] ?? ""} max={70} /> : <span className="selectable">{r.keys?.[0]}</span>}</td>
                <td className="num">{n0(r.clicks)}</td><td className="num">{n0(r.impressions)}</td><td className="num">{pct(r.ctr)}</td>
                <td className="num" style={{ color: r.position <= 3 ? "var(--good)" : r.position <= 10 ? undefined : "var(--text-3)" }}>{r.position.toFixed(1)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

const gaNum = (r: GaReport | undefined, m: string) => Number(r?.rows?.[0]?.[m] ?? 0);

function AnalyticsPanel({ brandId, days }: { brandId: number; days: number }) {
  const { data, error, loading, reload } = useLoad(() => api.siteAnalytics(brandId, days), [brandId, days]);
  if (loading && !data) return <Panel title="Website traffic"><Spinner /></Panel>;
  if (error && !data) return <Panel title="Website traffic"><ErrorNote text={error} onRetry={reload} /></Panel>;
  if (!data) return null;
  const a: SiteAnalytics = data;
  const k = (m: string) => ({ cur: gaNum(a.total, m), prev: gaNum(a.previous, m) });
  const users = k("activeUsers"), sessions = k("sessions"), views = k("screenPageViews"), eng = k("engagementRate"), dur = k("averageSessionDuration");
  const trend = (a.trend?.rows ?? []).slice().sort((x, y) => String(x.date).localeCompare(String(y.date)))
    .map((r) => ({ x: String(r.date).replace(/^(\d{4})(\d{2})(\d{2})$/, "$2/$3"), y: Number(r.activeUsers) || 0 }));
  return (
    <Panel title={<span>Website traffic <span className="faint" style={{ fontWeight: 400 }}>· {a.property}</span></span>}
      action={a.realtime != null && <span className="chip on"><span className="dot" style={{ background: "var(--good)" }} /> {n0(a.realtime)} on the site now</span>}>
      <div className="grid cols-4" style={{ marginBottom: 14 }}>
        <Kpi label="Visitors" value={n0(users.cur)} sub={change(users.cur, users.prev)} />
        <Kpi label="Visits" value={n0(sessions.cur)} sub={change(sessions.cur, sessions.prev)} />
        <Kpi label="Page views" value={n0(views.cur)} sub={change(views.cur, views.prev)} />
        <Kpi label="Engaged" value={pct(eng.cur)} sub={`${Math.round(dur.cur / 60)}m ${String(Math.round(dur.cur % 60)).padStart(2, "0")}s avg visit`} />
      </div>
      <Trend label="Visitors per day" points={trend} />
      <div className="grid cols-2" style={{ marginTop: 14, gap: 16 }}>
        <div>
          <div className="label" style={{ marginBottom: 6 }}>Top pages</div>
          <table className="table compact"><tbody>{(a.pages?.rows ?? []).map((r, i) => (
            <tr key={i}><td className="truncate" style={{ maxWidth: 320 }} title={String(r.pagePath)}>{String(r.pagePath)}</td><td className="num">{n0(Number(r.screenPageViews))} views</td></tr>
          ))}</tbody></table>
        </div>
        <div>
          <div className="label" style={{ marginBottom: 6 }}>Where visitors come from</div>
          <table className="table compact"><tbody>{(a.sources?.rows ?? []).map((r, i) => (
            <tr key={i}><td className="truncate" style={{ maxWidth: 320 }}>{String(r.sessionSourceMedium)}</td><td className="num">{n0(Number(r.sessions))} visits</td></tr>
          ))}</tbody></table>
        </div>
      </div>
    </Panel>
  );
}
