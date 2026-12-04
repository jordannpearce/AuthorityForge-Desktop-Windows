import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { fmtDate, timeAgo } from "../../lib/format";
import type { PrevCheck, QueryIn, RankCheck, RankQuery, Suggestion, TrackSchedule, Visibility } from "../../lib/types";
import { CityPicker } from "../../components/BrandForm";
import { Empty, ErrorNote, Kpi, Modal, PageLoader, Pager, Panel, Pill, Progress, Select, Spinner, Switch, Tabs, errText, useAction, useLoad, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, Shot, type TabProps } from "./common";

const linesOf = (v: Visibility, kind: "serp" | "ai") =>
  v.queries.filter((q) => q.kind === kind).map((q) => (q.geo ? `${q.text} | ${q.geo}` : q.text)).join("\n");

const limitText = (qs: RankQuery[], max: number) => {
  const paused = qs.filter((q) => q.paused).length;
  return `${paused ? `${paused} paused · ` : ""}${!max || max >= 100000 ? "no limit" : `up to ${max.toLocaleString()}`}`;
};

function rankCell(c: RankCheck | undefined) {
  if (!c) return <span className="faint">Not run</span>;
  if (c.status === "queued" || c.status === "running") return <span className="row" style={{ gap: 6 }}><Spinner />{c.status === "queued" ? "Queued" : "Checking"}</span>;
  if (c.status === "failed") return <Pill tone="bad">{c.error ? "Failed" : "Failed"}</Pill>;
  if (c.found && c.rank) return <Pill tone={c.rank <= 3 ? "good" : c.rank <= 10 ? "warn" : undefined}>#{c.rank}</Pill>;
  return <Pill tone="bad">Not in top {c.scanned || 100}</Pill>;
}

export default function VisibilityTab({ b }: TabProps) {
  const id = b.brand.id;
  const { can, config } = useSession();
  const { data, setData, error, loading, reload } = useLoad(() => api.visibility(id), [id]);
  const { busy, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [engines, setEngines] = useState<string[]>([]);
  const [once, setOnce] = useState("");
  const [doGoogle, setDoGoogle] = useState(true);
  const [doAI, setDoAI] = useState(true);
  const [hist, setHist] = useState<{ qid: number; text: string } | null>(null);

  const ready = (config?.engines ?? []).filter((e) => e.ready);
  useEffect(() => {
    if (!engines.length && ready.length) setEngines(ready.map((e) => e.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);
  usePoll(!!data && data.pending > 0, async () => {
    const v = await api.visibility(id).catch(() => null);
    if (v) setData(v);
  }, 4000);

  const { latest, prev, byQuery } = useMemo(() => {
    const latest = new Map<string, RankCheck>();
    const byQuery = new Map<number, RankCheck[]>();
    for (const c of data?.latest ?? []) {
      latest.set(`${c.query_id}:${c.engine}`, c);
      if (c.query_id != null) byQuery.set(c.query_id, [...(byQuery.get(c.query_id) ?? []), c]);
    }
    const prev = new Map<string, PrevCheck>();
    for (const p of data?.previous ?? []) prev.set(`${p.query_id}:${p.engine}`, p);
    return { latest, prev, byQuery };
  }, [data]);

  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data) return null;

  const serp = data.queries.filter((q) => q.kind === "serp");
  const ai = data.queries.filter((q) => q.kind === "ai");
  const done = data.latest.filter((c) => c.status === "done");
  const serpDone = done.filter((c) => c.kind === "serp");
  const top3 = serpDone.filter((c) => c.rank && c.rank <= 3).length;
  const top10 = serpDone.filter((c) => c.rank && c.rank <= 10).length;
  const aiDone = done.filter((c) => c.kind === "ai");
  const aiHit = aiDone.filter((c) => c.mentioned || c.cited).length;
  const engineList = (config?.engines ?? []).filter((e) => engines.includes(e.id));

  const googleReady = !!config?.rankings;
  const useGoogle = doGoogle && googleReady && serp.length > 0;
  const useAI = doAI && ai.length > 0 && engines.length > 0;
  const estimate = (useGoogle ? serp.length : 0) + (useAI ? ai.length * engines.length : 0);
  const pendingGoogle = data.latest.filter((c) => c.kind === "serp" && (c.status === "queued" || c.status === "running")).length;
  const pendingAI = data.pending - pendingGoogle;

  async function start(kind: "serp" | "ai" | "all", queryIds?: number[]) {
    await run(queryIds ? `q${queryIds[0]}` : "run", async () => {
      const r = await api.runVisibility(id, { kind, engines, queryIds, location: once.trim() || undefined });
      setData(await api.visibility(id));
      return r;
    }, (r) => `${r.queued} check${r.queued === 1 ? "" : "s"} queued${r.skipped ? ` · ${r.skipped} already running` : ""}`);
  }

  return (
    <div className="stack-lg">
      <div className="kpis">
        <Kpi label="Keywords" value={serp.length.toLocaleString()} sub={limitText(serp, data.limits.serp)} />
        <Kpi label="Top 3 / Top 10" value={`${top3} / ${top10}`} sub={`of ${serpDone.length} checked`} />
        <Kpi label="AI prompts" value={ai.length.toLocaleString()} sub={limitText(ai, data.limits.ai)} />
        <Kpi label="AI mentions" value={`${aiHit}/${aiDone.length}`} sub="mentioned or cited" />
        <Kpi label="Checks today" value={data.usage.today} sub={data.usage.cap ? `of ${data.usage.cap}` : "unlimited"} />
      </div>

      <Panel title="Run checks" action={can("edit_queries") && <button className="btn sm" onClick={() => setEditing(true)}><Icon name="edit" size={14} />Bulk edit & locations</button>}>
        <div className="stack">
          <div className="row wrap" style={{ gap: 18 }}>
            <label className="row" style={{ gap: 8, fontSize: 13, opacity: googleReady && serp.length ? 1 : 0.5 }} title={googleReady ? "" : "Google checks aren't connected"}>
              <Switch on={doGoogle && googleReady} onChange={(v) => setDoGoogle(v)} label="Google keywords" />
              <span><b>Google keywords</b> <span className="faint">({serp.length})</span></span>
            </label>
            <label className="row" style={{ gap: 8, fontSize: 13, opacity: ai.length ? 1 : 0.5 }}>
              <Switch on={doAI} onChange={(v) => setDoAI(v)} label="AI prompts" />
              <span><b>AI prompts</b> <span className="faint">({ai.length} × {engines.length} engine{engines.length === 1 ? "" : "s"})</span></span>
            </label>
          </div>
          {doAI && (
            <div className="row wrap" style={{ gap: 6 }}>
              <span className="label" style={{ marginRight: 6 }}>AI engines</span>
              {(config?.engines ?? []).map((e) => (
                <button key={e.id} disabled={!e.ready} title={e.ready ? "" : "Not connected"} className={`chip ${engines.includes(e.id) ? "on" : ""}`}
                  onClick={() => setEngines((x) => (x.includes(e.id) ? x.filter((y) => y !== e.id) : [...x, e.id]))}>{e.label}</button>
              ))}
            </div>
          )}
          <div className="row wrap">
            <input className="input" style={{ maxWidth: 320 }} placeholder={`Location for this run (default: ${data.proxyGeo || "brand city"})`} value={once} onChange={(e) => setOnce(e.target.value)} />
            {can("run_visibility") && (
              <button className="btn primary" disabled={!!busy || estimate === 0} onClick={() => start(useGoogle && useAI ? "all" : useGoogle ? "serp" : "ai")}>
                {busy === "run" ? <Spinner /> : <Icon name="play" size={14} />}
                {useGoogle && useAI ? "Run Google + AI" : useGoogle ? "Run Google keywords" : useAI ? "Run AI prompts" : "Run checks"}{estimate ? ` (${estimate})` : ""}
              </button>
            )}
          </div>
          <div className="hint">Each keyword checks Google's top 100 from its location with screenshots of the results, AI Overview, Maps pack and landing page. Locations: <span className="code">City, ST</span> <span className="code">ST</span> <span className="code">94601</span> <span className="code">lat,lon,km</span> <span className="code">country:GB</span>.</div>
          {data.pending > 0 && <><Progress active /><div className="hint">{pendingGoogle > 0 && `${pendingGoogle} Google`}{pendingGoogle > 0 && pendingAI > 0 && " + "}{pendingAI > 0 && `${pendingAI} AI`} checks running — results fill in as they finish. You can start other checks meanwhile.</div></>}
        </div>
      </Panel>

      <SchedulePanel brandId={id} data={data} setData={setData} />

      <Tracker kind="serp" brandId={id} data={data} setData={setData} latest={latest} prev={prev} byQuery={byQuery} engineList={engineList}
        busy={busy} canRun={googleReady} start={start} onHist={setHist} />

      {aiDone.length > 0 && (
        <Panel title="Visibility by AI model">
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 10 }}>
            {(config?.engines ?? []).map((e) => {
              const cs = aiDone.filter((c) => c.engine === e.id);
              if (!cs.length) return null;
              const hit = cs.filter((c) => c.mentioned || c.cited).length;
              const cited = cs.filter((c) => c.cited).length;
              const model = cs.find((c) => c.ai_model)?.ai_model;
              return <Kpi key={e.id} label={e.label} value={`${hit}/${cs.length}`} sub={`${cited} cited${model ? ` · ${model}` : ""}`} />;
            })}
          </div>
          <div className="hint" style={{ marginTop: 8 }}>How many of your prompts each model names you in (mentioned or cited), from the latest run.</div>
        </Panel>
      )}

      <Tracker kind="ai" brandId={id} data={data} setData={setData} latest={latest} prev={prev} byQuery={byQuery} engineList={engineList}
        busy={busy} canRun={engines.length > 0} start={start} onHist={setHist} />

      <Suggestions brandId={id} data={data} setData={setData} />
      {editing && <QueryEditor brandId={id} v={data} onClose={() => setEditing(false)} onSaved={(v) => { setData(v); setEditing(false); }} />}
      {hist && <History brandId={id} qid={hist.qid} text={hist.text} onClose={() => setHist(null)} />}
    </div>
  );
}

function SerpDetail({ c }: { c: RankCheck }) {
  const [, setParams] = useSearchParams();
  const { config } = useSession();
  return (
    <div className="stack" style={{ padding: "6px 2px" }}>
      {config?.content && <div><button className="btn sm" onClick={() => setParams({ tab: "content", kw: c.query, ...(c.result_url ? { target: c.result_url } : {}) })}><Icon name="target" size={13} />Compare content with the top results</button></div>}
      {c.error && <div className="callout warn">{c.error}</div>}
      <div className="row wrap muted" style={{ gap: 16, fontSize: 12 }}>
        <span>Searched from <b>{c.geo_used || c.geo || "default"}</b>{c.geo_fallback ? " (fallback)" : ""}</span>
        {c.page_num && <span>Page {c.page_num}</span>}
        {c.http_status && <span>Landing page HTTP {c.http_status}</span>}
        {c.landing_url && <span>Landed on <Ext url={c.landing_url} max={40} /></span>}
      </div>
      <div className="shots">
        <Shot id={c.serp_shot} label="Search results" />
        <Shot id={c.page_shot} label="Landing page" />
        <Shot id={c.aio_shot} label="AI Overview" />
        <Shot id={c.maps_shot} label="Maps pack" />
      </div>
      {c.aio_excerpt && <div className="callout"><Icon name="sparkle" /><div className="selectable" style={{ fontSize: 13 }}>{c.aio_excerpt}</div></div>}
      {c.maps_names && c.maps_names.length > 0 && <div className="hint">Maps pack: {c.maps_names.join(" · ")}</div>}
      {c.top && c.top.length > 0 && (
        <div>
          <div className="label" style={{ marginBottom: 6 }}>Top results</div>
          <div className="list">{c.top.slice(0, 10).map((u, i) => <div key={i} className="list-item" style={{ padding: "6px 0" }}><span className="mono faint" style={{ width: 28 }}>#{i + 1}</span><Ext url={u} max={80} /></div>)}</div>
        </div>
      )}
    </div>
  );
}

function AIDetail({ c, label, onAdd }: { c: RankCheck; label: string; onAdd?: (kind: "serp" | "ai", texts: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [showSearched, setShowSearched] = useState(false);
  const fan = c.fanout ?? [];
  const sources = c.sources?.length ? c.sources : (c.citations ?? []).map((u) => ({ title: "", url: u, ours: false }));
  const toggle = (q: string) => setPicked((p) => (p.includes(q) ? p.filter((x) => x !== q) : [...p, q]));
  return (
    <div className="panel" style={{ padding: 14 }}>
      <div className="row between wrap">
        <div className="row" style={{ gap: 8 }}>
          <b>{label}</b>{c.ai_model && <span className="chip">{c.ai_model}</span>}
          {c.status === "done" && (c.cited ? <Pill tone="good">Cited{c.position ? ` #${c.position}` : ""}</Pill> : c.mentioned ? <Pill tone="warn">Mentioned</Pill> : <Pill tone="bad">Not named</Pill>)}
        </div>
        <span className="faint">{c.finished_at ? timeAgo(c.finished_at) : c.status}</span>
      </div>
      {c.error && <div className="hint bad">{c.error}</div>}
      {c.excerpt && <p className="selectable" style={{ fontSize: 13, margin: "8px 0" }}>{c.excerpt}</p>}
      {sources.length > 0 && (
        <div style={{ marginTop: 6 }}>
          <div className="label" style={{ marginBottom: 4 }}>Sources it cited ({sources.length})</div>
          <div className="list">{sources.slice(0, 15).map((s, i) => (
            <div key={i} className="list-item" style={{ padding: "4px 0" }}>
              <span className="mono faint" style={{ width: 24 }}>{i + 1}</span>
              <div style={{ minWidth: 0, flex: 1 }}>{s.title && <div className="truncate" style={{ fontSize: 13 }}>{s.title}</div>}<Ext url={s.url} max={70} /></div>
              {s.ours && <Pill tone="good">You</Pill>}
            </div>
          ))}</div>
        </div>
      )}
      {fan.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className="label" style={{ marginBottom: 4 }}>Fan-out searches ({fan.length})</div>
          <div className="hint" style={{ marginBottom: 6 }}>What {label} searched the web for while answering. Ranking for these is how you get pulled into its answer.</div>
          <div className="row wrap" style={{ gap: 6 }}>
            {fan.map((q) => <button key={q} className={`chip ${picked.includes(q) ? "on" : ""}`} onClick={() => toggle(q)}>{q}</button>)}
          </div>
          {onAdd && (
            <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
              <button className="btn sm" onClick={() => setPicked(picked.length === fan.length ? [] : fan)}>{picked.length === fan.length ? "Clear" : "Select all"}</button>
              <button className="btn sm" disabled={!picked.length} onClick={() => { onAdd("serp", picked); setPicked([]); }}><Icon name="search" size={12} />Track on Google</button>
              <button className="btn sm" disabled={!picked.length} onClick={() => { onAdd("ai", picked); setPicked([]); }}><Icon name="sparkle" size={12} />Add as AI prompts</button>
            </div>
          )}
        </div>
      )}
      {(c.searched ?? []).length > 0 && (
        <div style={{ marginTop: 10 }}>
          <button className="btn ghost sm" style={{ marginLeft: -8 }} onClick={() => setShowSearched((v) => !v)}>
            {showSearched ? "Hide" : "Show"} the {c.searched!.length} pages its search returned{c.searched!.some((x) => x.ours) ? " (includes you)" : ""}
          </button>
          {showSearched && <div className="list">{c.searched!.map((s, i) => (
            <div key={i} className="list-item" style={{ padding: "4px 0", alignItems: "flex-start" }}>
              <div style={{ minWidth: 0, flex: 1 }}><div className="truncate" style={{ fontSize: 13 }}>{s.title}</div><Ext url={s.url} max={70} />{s.snippet && <div className="hint">{s.snippet}</div>}</div>
              {s.ours && <Pill tone="good">You</Pill>}
            </div>
          ))}</div>}
        </div>
      )}
      <div style={{ maxWidth: 360, marginTop: 8 }}><Shot id={c.page_shot} label="Cited page" /></div>
    </div>
  );
}

function QueryEditor({ brandId, v, onClose, onSaved }: { brandId: number; v: Visibility; onClose: () => void; onSaved: (v: Visibility) => void }) {
  const { busy, run } = useAction();
  const [serp, setSerp] = useState(linesOf(v, "serp"));
  const [ai, setAi] = useState(linesOf(v, "ai"));
  const [cities, setCities] = useState<string[]>(v.serviceCities ?? []);
  const [loc, setLoc] = useState(v.proxyLocation ?? "");
  const split = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
  return (
    <Modal wide title={<>Keywords, prompts & <span className="serif">locations</span></>} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy} onClick={() => run("save", async () => onSaved(await api.saveQueries(brandId, { serp: split(serp), ai: split(ai), serviceCities: cities, proxyLocation: loc })), "Saved")}>{busy ? <Spinner /> : "Save"}</button>
    </>}>
      <div className="stack-lg">
        <div className="grid cols-2">
          <label className="field"><span>Google keywords ({split(serp).length}/{v.limits.serp}) — one per line</span>
            <textarea className="input" style={{ minHeight: 200 }} value={serp} onChange={(e) => setSerp(e.target.value)} placeholder={"plumber oakland\nwater heater repair | Berkeley, CA\nemergency plumber | 37.80,-122.27,5"} />
          </label>
          <label className="field"><span>AI prompts ({split(ai).length}/{v.limits.ai}) — one per line</span>
            <textarea className="input" style={{ minHeight: 200 }} value={ai} onChange={(e) => setAi(e.target.value)} placeholder={"best plumber in Oakland\nwho fixes tankless water heaters near 94601 | 94601"} />
          </label>
        </div>
        <div className="hint">Add <span className="code">| location</span> after a line to check it from somewhere specific: <span className="code">Oakland, CA</span>, <span className="code">CA</span>, <span className="code">94601</span>, GPS <span className="code">37.80,-122.27,5</span> (km radius) or <span className="code">country:GB</span>. Keywords that name one of your service cities run from that city automatically.</div>
        <div>
          <div className="label" style={{ marginBottom: 8 }}>Service cities</div>
          <CityPicker value={cities} onChange={setCities} />
        </div>
        <label className="field"><span>Default location</span>
          <input className="input" value={loc} onChange={(e) => setLoc(e.target.value)} placeholder="Blank = the brand's city" />
        </label>
      </div>
    </Modal>
  );
}

function History({ brandId, qid, text, onClose }: { brandId: number; qid: number; text: string; onClose: () => void }) {
  const { data, loading } = useLoad(() => api.history(brandId, qid), [qid]);
  return (
    <Modal wide title={<>History · <span className="serif">{text}</span></>} onClose={onClose}>
      {loading ? <PageLoader /> : !data?.checks.length ? <p className="muted">No checks yet.</p> : (
        <div className="table-wrap" style={{ maxHeight: 460, overflow: "auto" }}>
          <table className="table compact">
            <thead><tr><th>Date</th><th>Engine</th><th>Location</th><th>Result</th><th>URL</th></tr></thead>
            <tbody>{data.checks.map((c) => (
              <tr key={c.id}>
                <td>{fmtDate(c.created_at)}</td><td>{c.engine === "google" ? "Google" : c.engine}</td><td className="muted">{c.geo_used || c.geo}</td>
                <td>{c.kind === "serp" ? rankCell(c) : c.status !== "done" ? c.status : c.cited ? <Pill tone="good">Cited</Pill> : c.mentioned ? <Pill tone="warn">Mentioned</Pill> : <Pill tone="bad">Absent</Pill>}</td>
                <td>{c.result_url ? <Ext url={c.result_url} max={36} /> : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

/* ---------------- tracker ---------------- */

type TrackerProps = {
  kind: "serp" | "ai"; brandId: number; data: Visibility; setData: (v: Visibility) => void;
  latest: Map<string, RankCheck>; prev: Map<string, PrevCheck>; byQuery: Map<number, RankCheck[]>;
  engineList: { id: string; label: string }[]; busy: string | null; canRun: boolean;
  start: (kind: "serp" | "ai", ids?: number[]) => Promise<unknown>; onHist: (h: { qid: number; text: string }) => void;
};

const PAGE = 50;
const SOURCE_LABEL: Record<string, string> = { fanout: "Fan-out", prompts: "Suggested", ideas: "Keyword idea", manual: "" };

const rankOf = (c?: { found: boolean | null; rank: number | null } | null) => (c && c.found && c.rank ? c.rank : null);

function rankChange(c: RankCheck | undefined, p: PrevCheck | undefined) {
  if (!c || c.status !== "done" || !p) return null;
  const now = rankOf(c), before = rankOf(p);
  if (now && before) return before - now; // positive = moved up
  if (now && !before) return "new" as const;
  if (!now && before) return "lost" as const;
  return null;
}

function ChangeCell({ d }: { d: ReturnType<typeof rankChange> }) {
  if (d === null) return <span className="faint">—</span>;
  if (d === "new") return <span className="good">New</span>;
  if (d === "lost") return <span className="bad">Lost</span>;
  if (d === 0) return <span className="faint">=</span>;
  return <b className={d > 0 ? "good" : "bad"}>{d > 0 ? "▲" : "▼"} {Math.abs(d)}</b>;
}

function aiHits(cs: RankCheck[]) {
  const done = cs.filter((c) => c.kind === "ai" && c.status === "done");
  return { done, hits: done.filter((c) => c.mentioned || c.cited) };
}

function Tracker({ kind, brandId, data, setData, latest, prev, byQuery, engineList, busy, canRun, start, onHist }: TrackerProps) {
  const { can, config } = useSession();
  const { busy: acting, run } = useAction();
  const [q, setQ] = useState("");
  const [grp, setGrp] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("added");
  const [offset, setOffset] = useState(0);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [moveTo, setMoveTo] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const isSerp = kind === "serp";
  const all = useMemo(() => data.queries.filter((x) => x.kind === kind), [data, kind]);
  const groups = useMemo(() => [...new Set(all.map((x) => x.grp || "").filter(Boolean))].sort(), [all]);
  const cols = useMemo(() => {
    const seen = new Set(data.latest.filter((c) => c.kind === "ai").map((c) => c.engine));
    const list = (config?.engines ?? []).filter((e) => seen.has(e.id) || engineList.some((x) => x.id === e.id));
    return list.length ? list : (config?.engines ?? []).filter((e) => e.ready);
  }, [data, config, engineList]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let r = all.filter((x) => (!needle || x.text.toLowerCase().includes(needle) || (x.geo || "").toLowerCase().includes(needle))
      && (!grp || (grp === "~none" ? !x.grp : x.grp === grp)));
    const g = (x: RankQuery) => latest.get(`${x.id}:google`);
    const ai = (x: RankQuery) => aiHits(byQuery.get(x.id) ?? []);
    r = r.filter((x) => {
      switch (status) {
        case "active": return !x.paused;
        case "paused": return !!x.paused;
        case "top3": return (rankOf(g(x)) ?? 999) <= 3;
        case "top10": return (rankOf(g(x)) ?? 999) <= 10;
        case "top100": return !!rankOf(g(x));
        case "missing": return g(x)?.status === "done" && !rankOf(g(x));
        case "up": { const d = rankChange(g(x), prev.get(`${x.id}:google`)); return d === "new" || (typeof d === "number" && d > 0); }
        case "down": { const d = rankChange(g(x), prev.get(`${x.id}:google`)); return d === "lost" || (typeof d === "number" && d < 0); }
        case "named": return ai(x).hits.length > 0;
        case "absent": { const a = ai(x); return a.done.length > 0 && a.hits.length === 0; }
        case "unchecked": return isSerp ? !g(x) : ai(x).done.length === 0;
        default: return true;
      }
    });
    const by = (f: (x: RankQuery) => number) => [...r].sort((a, b) => f(a) - f(b));
    switch (sort) {
      case "rank": return by((x) => rankOf(g(x)) ?? 1000);
      case "change": return by((x) => { const d = rankChange(g(x), prev.get(`${x.id}:google`)); return d === "new" ? -500 : d === "lost" ? 500 : typeof d === "number" ? -d : 0; });
      case "volume": return by((x) => -(x.volume ?? -1));
      case "shows": return by((x) => -ai(x).hits.length);
      case "az": return [...r].sort((a, b) => a.text.localeCompare(b.text));
      case "oldest": return r;
      default: return [...r].reverse();
    }
  }, [all, q, grp, status, sort, latest, prev, byQuery, isSerp]);

  useEffect(() => setOffset(0), [q, grp, status, sort]);
  useEffect(() => { setSel(new Set()); setConfirmDel(false); setMoveTo(null); }, [data]);
  const page = rows.slice(offset, offset + PAGE);
  const pageAll = page.length > 0 && page.every((x) => sel.has(x.id));
  const toggle = (qid: number) => setSel((s) => { const n = new Set(s); if (n.has(qid)) n.delete(qid); else n.add(qid); return n; });
  const ids = [...sel];
  const bulk = (action: "delete" | "pause" | "resume" | "group", group?: string) =>
    run("bulk", async () => { setData(await api.bulkQueries(brandId, ids, action, group)); return ids.length; },
      (n) => `${action === "delete" ? "Removed" : action === "pause" ? "Paused" : action === "resume" ? "Resumed" : "Moved"} ${n}`);
  const label = isSerp ? "keyword" : "prompt";
  const editable = can("edit_queries");

  const statusOpts = isSerp
    ? [["all", "All keywords"], ["top3", "Top 3"], ["top10", "Top 10"], ["top100", "Top 100"], ["missing", "Not ranking"], ["up", "Moved up"], ["down", "Moved down"], ["unchecked", "Not checked yet"], ["active", "Active"], ["paused", "Paused"]]
    : [["all", "All prompts"], ["named", "Named by AI"], ["absent", "Not named"], ["unchecked", "Not checked yet"], ["active", "Active"], ["paused", "Paused"]];
  const sortOpts = isSerp
    ? [["added", "Newest first"], ["oldest", "Oldest first"], ["rank", "Best rank"], ["change", "Biggest change"], ["volume", "Search volume"], ["az", "A–Z"]]
    : [["added", "Newest first"], ["oldest", "Oldest first"], ["shows", "Most models"], ["volume", "AI search volume"], ["az", "A–Z"]];

  return (
    <Panel title={<span>{isSerp ? "Google rank tracker" : "AI prompt tracker"} <span className="faint" style={{ fontWeight: 400 }}>({all.length.toLocaleString()})</span></span>}
      action={editable && <button className="btn sm primary" onClick={() => setAdding(true)}><Icon name="plus" size={14} />Add {label}s</button>}>
      {all.length === 0 ? (
        <Empty title={isSerp ? "No keywords yet" : "No prompts yet"} action={editable && <button className="btn primary" onClick={() => setAdding(true)}>Add {label}s</button>}>
          {isSerp ? "Paste as many searches as you like — one per line. Each one checks Google's top 100 from its location." : "Paste the questions people ask AI assistants, e.g. \"best plumber in Oakland\". Or pick from the suggestions below."}
        </Empty>
      ) : (
        <div className="stack">
          <div className="row wrap" style={{ gap: 8 }}>
            <input className="input" style={{ maxWidth: 260 }} placeholder={`Search ${label}s or locations`} value={q} onChange={(e) => setQ(e.target.value)} />
            {groups.length > 0 && <Select value={grp} onChange={setGrp} style={{ maxWidth: 200 }} options={[{ value: "", label: "All groups" }, ...groups.map((g) => ({ value: g, label: g })), { value: "~none", label: "No group" }]} />}
            <Select value={status} onChange={setStatus} style={{ maxWidth: 180 }} options={statusOpts.map(([value, label]) => ({ value, label }))} />
            <Select value={sort} onChange={setSort} style={{ maxWidth: 180 }} options={sortOpts.map(([value, label]) => ({ value, label }))} />
            {rows.length !== all.length && <span className="hint">{rows.length.toLocaleString()} match</span>}
          </div>

          {sel.size > 0 && (
            <div className="callout row wrap" style={{ gap: 8, alignItems: "center" }}>
              <b>{sel.size.toLocaleString()} selected</b>
              {sel.size < rows.length && <button className="btn ghost sm" onClick={() => setSel(new Set(rows.map((x) => x.id)))}>Select all {rows.length.toLocaleString()} matching</button>}
              <button className="btn ghost sm" onClick={() => setSel(new Set())}>Clear</button>
              <span style={{ flex: 1 }} />
              {can("run_visibility") && canRun && <button className="btn sm" disabled={!!busy} onClick={() => void start(kind, ids)}><Icon name="play" size={12} />Check now{!isSerp ? ` (${ids.length * engineList.length})` : ""}</button>}
              {editable && <>
                <button className="btn sm" disabled={!!acting} onClick={() => bulk("pause")}>Pause</button>
                <button className="btn sm" disabled={!!acting} onClick={() => bulk("resume")}>Resume</button>
                {moveTo === null ? <button className="btn sm" onClick={() => setMoveTo("")}><Icon name="layers" size={12} />Group</button> : (
                  <span className="row" style={{ gap: 4 }}>
                    <input className="input" list={`grp-${kind}`} style={{ width: 160, height: 30 }} autoFocus placeholder="Group name (blank = none)" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && bulk("group", moveTo)} />
                    <button className="btn sm primary" disabled={!!acting} onClick={() => bulk("group", moveTo)}>Move</button>
                  </span>
                )}
                {confirmDel ? <button className="btn sm danger" disabled={!!acting} onClick={() => bulk("delete")}>Delete {sel.size.toLocaleString()} and their history</button>
                  : <button className="btn sm" onClick={() => setConfirmDel(true)}><Icon name="trash" size={12} />Delete</button>}
              </>}
              <datalist id={`grp-${kind}`}>{groups.map((g) => <option key={g} value={g} />)}</datalist>
            </div>
          )}

          <div className="table-wrap">
            <table className="table compact">
              <thead><tr>
                <th style={{ width: 28 }}><input type="checkbox" checked={pageAll} onChange={() => setSel((s) => { const n = new Set(s); page.forEach((x) => (pageAll ? n.delete(x.id) : n.add(x.id))); return n; })} /></th>
                <th>{isSerp ? "Keyword" : "Prompt"}</th>
                {isSerp ? <><th>Location</th><th>Rank</th><th>Change</th><th>Volume</th><th>Ranking page</th><th>AI Overview</th><th>Maps</th><th>Checked</th></>
                  : <><th>Shows up in</th>{cols.map((e) => <th key={e.id}>{e.label}</th>)}<th>Change</th></>}
                <th />
              </tr></thead>
              <tbody>
                {page.map((x) => {
                  const isOpen = open === x.id;
                  const c = latest.get(`${x.id}:google`);
                  const cs = byQuery.get(x.id) ?? [];
                  const { done, hits } = aiHits(cs);
                  const prevHits = cols.filter((e) => { const p = prev.get(`${x.id}:${e.id}`); return p && (p.mentioned || p.cited); }).length;
                  const hadPrev = cols.some((e) => prev.has(`${x.id}:${e.id}`));
                  const running = cs.some((k) => k.status === "queued" || k.status === "running");
                  return (
                    <Fragment key={x.id}>
                      <tr className="click" style={x.paused ? { opacity: 0.55 } : undefined} onClick={() => setOpen(isOpen ? null : x.id)}>
                        <td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={sel.has(x.id)} onChange={() => toggle(x.id)} /></td>
                        <td>
                          <b>{x.text}</b>
                          <div className="row wrap" style={{ gap: 4, marginTop: 2 }}>
                            {x.grp && <span className="chip" style={{ fontSize: 11, padding: "0 6px" }}>{x.grp}</span>}
                            {x.paused && <Pill>Paused</Pill>}
                            {x.source && SOURCE_LABEL[x.source] && <span className="hint">{SOURCE_LABEL[x.source]}</span>}
                            {!isSerp && x.geo && <span className="hint">{x.geo}</span>}
                          </div>
                        </td>
                        {isSerp ? <>
                          <td className="muted">{c?.geo_used || c?.geo || x.geo || "Default"}</td>
                          <td>{rankCell(c)}</td>
                          <td><ChangeCell d={rankChange(c, prev.get(`${x.id}:google`))} /></td>
                          <td className="muted">{x.volume != null ? x.volume.toLocaleString() : "—"}</td>
                          <td>{c?.result_url ? <Ext url={c.result_url} max={32} /> : <span className="faint">—</span>}</td>
                          <td>{c?.status === "done" ? (c.aio_present ? (c.aio_cited ? <Pill tone="good">Cited</Pill> : c.aio_mentioned ? <Pill tone="warn">Mentioned</Pill> : <Pill>Not cited</Pill>) : <span className="faint">None</span>) : "—"}</td>
                          <td>{c?.status === "done" ? (c.maps_present ? (c.maps_rank ? <Pill tone="good">#{c.maps_rank}</Pill> : <Pill>Not in pack</Pill>) : <span className="faint">None</span>) : "—"}</td>
                          <td className="faint">{c?.finished_at ? timeAgo(c.finished_at) : ""}</td>
                        </> : <>
                          <td>{!done.length ? (running ? <Spinner /> : <span className="faint">—</span>) : <div><b className={hits.length ? "good" : "bad"}>{hits.length} of {done.length}</b>
                            {hits.length > 0 && <div className="hint">{hits.map((k) => config?.engines.find((e) => e.id === k.engine)?.label ?? k.engine).join(", ")}</div>}
                            {x.volume != null && <div className="hint">{x.volume.toLocaleString()} AI searches/mo</div>}</div>}</td>
                          {cols.map((e) => {
                            const k = latest.get(`${x.id}:${e.id}`);
                            return <td key={e.id}>{!k ? <span className="faint">—</span> : k.status !== "done" ? (k.status === "failed" ? <Pill tone="bad">Failed</Pill> : <Spinner />) :
                              k.cited ? <Pill tone="good">Cited{k.position ? ` #${k.position}` : ""}</Pill> : k.mentioned ? <Pill tone="warn">Mentioned</Pill> : <Pill tone="bad">Absent</Pill>}</td>;
                          })}
                          <td>{hadPrev && done.length ? (hits.length === prevHits ? <span className="faint">=</span> : <b className={hits.length > prevHits ? "good" : "bad"}>{hits.length > prevHits ? "▲" : "▼"} {Math.abs(hits.length - prevHits)}</b>) : <span className="faint">—</span>}</td>
                        </>}
                        <td><div className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                          {can("run_visibility") && canRun && <button className="btn ghost sm" title={`Check this ${label} now`} disabled={!!busy || running} onClick={(e) => { e.stopPropagation(); void start(kind, [x.id]); }}><Icon name="play" size={12} /></button>}
                          <button className="btn ghost sm" onClick={(e) => { e.stopPropagation(); onHist({ qid: x.id, text: x.text }); }}>History</button>
                        </div></td>
                      </tr>
                      {isOpen && isSerp && c && <tr><td colSpan={99} style={{ background: "var(--raised)" }}><SerpDetail c={c} /></td></tr>}
                      {isOpen && !isSerp && cs.length > 0 && (
                        <tr><td colSpan={99} style={{ background: "var(--raised)" }}>
                          <div className="stack">
                            {cs.map((k) => <AIDetail key={k.id} c={k} label={config?.engines.find((e) => e.id === k.engine)?.label ?? k.engine}
                              onAdd={editable ? (to, texts) => run("add", async () => {
                                const before = data.queries.filter((y) => y.kind === to).length;
                                const v = await api.addQueries(brandId, to, texts.map((t) => ({ text: t, source: "fanout", group: "Fan-out" })));
                                setData(v);
                                return v.queries.filter((y) => y.kind === to).length - before;
                              }, (n) => n ? `Added ${n} ${to === "serp" ? "Google keyword" : "AI prompt"}${n === 1 ? "" : "s"}` : "Already tracked") : undefined} />)}
                          </div>
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager total={rows.length} limit={PAGE} offset={offset} onChange={setOffset} />
        </div>
      )}
      {adding && <AddQueries kind={kind} brandId={brandId} data={data} groups={groups} onClose={() => setAdding(false)} onDone={(v) => { setData(v); setAdding(false); }} />}
    </Panel>
  );
}

function AddQueries({ kind, brandId, data, groups, onClose, onDone }: { kind: "serp" | "ai"; brandId: number; data: Visibility; groups: string[]; onClose: () => void; onDone: (v: Visibility) => void }) {
  const { busy, run } = useAction();
  const [text, setText] = useState("");
  const [group, setGroup] = useState("");
  const [geo, setGeo] = useState("");
  const isSerp = kind === "serp";
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const have = new Set(data.queries.filter((q) => q.kind === kind).map((q) => `${q.text.toLowerCase()}|${(q.geo || "").toLowerCase()}`));
  const items: QueryIn[] = lines.map((l) => {
    const [t, g] = l.split("|").map((x) => x.trim());
    return { text: t.replace(/^[-*•\d.)\s]+(?=\S)/, "").replace(/^"(.*)"$/, "$1"), geo: g || geo.trim(), group: group.trim(), source: "manual" };
  }).filter((x) => x.text);
  const fresh = items.filter((x, i) => !have.has(`${x.text.toLowerCase()}|${(x.geo || "").toLowerCase()}`) && items.findIndex((y) => y.text.toLowerCase() === x.text.toLowerCase() && y.geo === x.geo) === i);
  return (
    <Modal wide title={<>Add {isSerp ? "Google" : "AI"} <span className="serif">{isSerp ? "keywords" : "prompts"}</span></>} onClose={onClose} footer={<>
      <span className="hint" style={{ marginRight: "auto" }}>{fresh.length.toLocaleString()} new{items.length - fresh.length > 0 ? ` · ${items.length - fresh.length} already tracked or repeated` : ""}</span>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy || !fresh.length} onClick={() => run("add", async () => {
        let v = data;
        for (let i = 0; i < fresh.length; i += 2000) v = await api.addQueries(brandId, kind, fresh.slice(i, i + 2000));
        onDone(v);
        return fresh.length;
      }, (n) => `Added ${n.toLocaleString()} ${isSerp ? "keyword" : "prompt"}${n === 1 ? "" : "s"}`)}>{busy ? <Spinner /> : `Add ${fresh.length.toLocaleString()}`}</button>
    </>}>
      <div className="stack">
        <label className="field"><span>One per line — paste as many as you like</span>
          <textarea className="input" style={{ minHeight: 240 }} autoFocus value={text} onChange={(e) => setText(e.target.value)}
            placeholder={isSerp ? "plumber oakland\nwater heater repair | Berkeley, CA\nemergency plumber | 94601" : "best plumber in Oakland\nwho installs tankless water heaters near me\nis [brand] a good plumber"} />
        </label>
        <div className="grid cols-2">
          <label className="field"><span>Group (optional)</span>
            <input className="input" list="add-groups" value={group} onChange={(e) => setGroup(e.target.value)} placeholder={isSerp ? "e.g. Water heaters, Berkeley" : "e.g. Comparisons, Near me"} />
            <datalist id="add-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
          </label>
          <label className="field"><span>Location for these (optional)</span>
            <input className="input" value={geo} onChange={(e) => setGeo(e.target.value)} placeholder={`Default: ${data.proxyGeo || "brand city"}`} />
          </label>
        </div>
        <div className="hint">Add <span className="code">| location</span> after a line to check that one from somewhere else: <span className="code">Oakland, CA</span> <span className="code">CA</span> <span className="code">94601</span> <span className="code">37.80,-122.27,5</span> <span className="code">country:GB</span>. Lists, bullets and numbering are cleaned up for you.</div>
      </div>
    </Modal>
  );
}

function SchedulePanel({ brandId, data, setData }: { brandId: number; data: Visibility; setData: (v: Visibility) => void }) {
  const { can, config } = useSession();
  const { busy, run } = useAction();
  const tz = Math.round(new Date().getTimezoneOffset() / 60); // local = utc - tz
  const cur: TrackSchedule = data.schedule ?? { every: "off", kind: "all", engines: [], hour: 9 };
  const [s, setS] = useState<TrackSchedule>({ ...cur, engines: cur.engines ?? [] });
  useEffect(() => { const c = data.schedule ?? { every: "off", kind: "all", engines: [], hour: 9 }; setS({ ...c, engines: c.engines ?? [] }); }, [data.schedule]);
  const ready = (config?.engines ?? []).filter((e) => e.ready);
  const localHour = (((s.hour - tz) % 24) + 24) % 24;
  const activeSerp = data.queries.filter((q) => q.kind === "serp" && !q.paused).length;
  const activeAI = data.queries.filter((q) => q.kind === "ai" && !q.paused).length;
  const engs = s.engines.length ? s.engines.length : ready.length;
  const perRun = (s.kind !== "ai" && config?.rankings ? activeSerp : 0) + (s.kind !== "serp" ? activeAI * engs : 0);
  const changed = JSON.stringify({ ...cur, engines: cur.engines ?? [] }) !== JSON.stringify(s);
  const hourLabel = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}`;
  return (
    <Panel title="Automatic tracking">
      <div className="stack">
        <div className="row wrap" style={{ gap: 8 }}>
          <Select value={s.every} onChange={(v) => setS({ ...s, every: v as TrackSchedule["every"] })} style={{ maxWidth: 160 }}
            options={[{ value: "off", label: "Off — run by hand" }, { value: "daily", label: "Every day" }, { value: "weekly", label: "Every week" }]} />
          {s.every !== "off" && <>
            <span className="muted">at</span>
            <Select value={String(localHour)} onChange={(v) => setS({ ...s, hour: (((Number(v) + tz) % 24) + 24) % 24 })} style={{ maxWidth: 120 }}
              options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: hourLabel(h) }))} />
            <Select value={s.kind} onChange={(v) => setS({ ...s, kind: v as TrackSchedule["kind"] })} style={{ maxWidth: 200 }}
              options={[{ value: "all", label: "Google keywords + AI prompts" }, { value: "serp", label: "Google keywords only" }, { value: "ai", label: "AI prompts only" }]} />
          </>}
          {can("run_visibility") && <button className="btn primary sm" disabled={!!busy || !changed} onClick={() => run("sched", async () => setData(await api.saveSchedule(brandId, s)), s.every === "off" ? "Automatic tracking off" : "Schedule saved")}>{busy ? <Spinner /> : "Save"}</button>}
        </div>
        {s.every !== "off" && s.kind !== "serp" && (
          <div className="row wrap" style={{ gap: 6 }}>
            <span className="label" style={{ marginRight: 6 }}>AI engines</span>
            {(config?.engines ?? []).map((e) => {
              const on = s.engines.length ? s.engines.includes(e.id) : e.ready;
              return <button key={e.id} disabled={!e.ready} className={`chip ${on ? "on" : ""}`}
                onClick={() => { const base = s.engines.length ? s.engines : ready.map((r) => r.id); setS({ ...s, engines: on ? base.filter((x) => x !== e.id) : [...base, e.id] }); }}>{e.label}</button>;
            })}
          </div>
        )}
        <div className="hint">
          {s.every === "off" ? "Turn this on to re-check every active keyword and prompt automatically and see how rankings move over time." :
            `About ${perRun.toLocaleString()} checks per run (paused items are skipped).${data.usage.cap ? ` Your daily limit is ${data.usage.cap.toLocaleString()} checks — anything over it waits for the next run.` : ""}`}
          {data.lastTrackedAt && <> Last automatic run {timeAgo(data.lastTrackedAt)}{data.trackNote ? ` — ${data.trackNote}` : ""}.</>}
        </div>
      </div>
    </Panel>
  );
}

type SugTab = "prompts" | "fanout" | "keywords";

function Suggestions({ brandId, data, setData }: { brandId: number; data: Visibility; setData: (v: Visibility) => void }) {
  const { can } = useSession();
  const { busy, run } = useAction();
  const [tab, setTab] = useState<SugTab>("prompts");
  const [items, setItems] = useState<Partial<Record<SugTab, Suggestion[]>>>({});
  const [err, setErr] = useState<Partial<Record<SugTab, string>>>({});
  const [loading, setLoading] = useState<SugTab | null>(null);
  const [seeds, setSeeds] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");

  const load = async (t: SugTab, opts?: { seeds?: string[]; refresh?: boolean }) => {
    setLoading(t); setErr((e) => ({ ...e, [t]: "" }));
    try {
      const r = await api.suggest(brandId, t, opts?.seeds, opts?.refresh);
      setItems((x) => ({ ...x, [t]: r.items }));
    } catch (e) {
      setErr((x) => ({ ...x, [t]: errText(e) }));
    } finally { setLoading(null); }
  };
  useEffect(() => { setSel(new Set()); setFilter(""); if (!items[tab] && !err[tab]) void load(tab); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tab]);

  const tracked = useMemo(() => new Set(data.queries.map((q) => `${q.kind}:${q.text.toLowerCase()}`)), [data]);
  const list = (items[tab] ?? []).filter((s) => !filter || s.text.toLowerCase().includes(filter.toLowerCase()));
  const toggle = (t: string) => setSel((s) => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; });
  const add = (kind: "serp" | "ai") => run("add", async () => {
    const pick = (items[tab] ?? []).filter((s) => sel.has(s.text) && !tracked.has(`${kind}:${s.text.toLowerCase()}`));
    if (!pick.length) return 0;
    const v = await api.addQueries(brandId, kind, pick.map((s) => ({ text: s.text, source: tab === "keywords" ? "ideas" : tab, volume: s.volume ?? null,
      group: tab === "prompts" ? "Suggested prompts" : tab === "fanout" ? "Fan-out" : "Keyword ideas" })));
    setData(v); setSel(new Set());
    return pick.length;
  }, (n) => n ? `Now tracking ${n} ${kind === "serp" ? "on Google" : "as AI prompts"}` : "Already tracked");
  const editable = can("edit_queries");
  const intro: Record<SugTab, string> = {
    prompts: "Real questions people ask AI (Google AI Overviews and ChatGPT) about what this business does, with how often they're asked, which brands the answers name, and whether you're already in them.",
    fanout: "The web searches the AI models ran while answering your tracked prompts. Ranking on Google for these is how you get pulled into their answers — track them as keywords.",
    keywords: "Related Google searches with monthly search volume, built from this brand's services, cities and current keywords.",
  };
  const shown = list.slice(0, 300);
  const allOn = shown.length > 0 && shown.every((s) => sel.has(s.text));

  return (
    <Panel title="Find more to track">
      <div className="stack">
        <Tabs<SugTab> value={tab} onChange={setTab} tabs={[
          { id: "prompts", label: "Recommended AI prompts" },
          { id: "fanout", label: "Fan-out searches" },
          { id: "keywords", label: "Keyword ideas" },
        ]} />
        <div className="hint">{intro[tab]}</div>
        {tab !== "fanout" && (
          <div className="row wrap" style={{ gap: 8 }}>
            <input className="input" style={{ maxWidth: 360 }} value={seeds} onChange={(e) => setSeeds(e.target.value)}
              placeholder="Topics to search, comma separated (blank = brand's services)" onKeyDown={(e) => e.key === "Enter" && void load(tab, { seeds: seeds.split(",").map((x) => x.trim()).filter(Boolean), refresh: true })} />
            <button className="btn sm" disabled={!!loading} onClick={() => void load(tab, { seeds: seeds.split(",").map((x) => x.trim()).filter(Boolean), refresh: true })}>
              {loading === tab ? <Spinner /> : <Icon name="search" size={12} />}Find
            </button>
          </div>
        )}
        {loading === tab && !items[tab] ? <Progress active /> : err[tab] ? <ErrorNote text={err[tab]!} onRetry={() => void load(tab)} /> : !(items[tab] ?? []).length ? (
          <Empty title="Nothing to suggest yet">{tab === "fanout" ? "Run your AI prompts first — the searches each model makes show up here." : "Try a few topics above, e.g. the services this business offers."}</Empty>
        ) : (
          <>
            <div className="row wrap" style={{ gap: 8 }}>
              <input className="input" style={{ maxWidth: 240 }} placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
              <span className="hint">{list.length.toLocaleString()} suggestion{list.length === 1 ? "" : "s"}{sel.size ? ` · ${sel.size} selected` : ""}</span>
              <span style={{ flex: 1 }} />
              {editable && <>
                <button className="btn sm" disabled={!sel.size || !!busy} onClick={() => add("ai")}><Icon name="sparkle" size={12} />Track as AI prompts</button>
                <button className="btn sm" disabled={!sel.size || !!busy} onClick={() => add("serp")}><Icon name="search" size={12} />Track on Google</button>
              </>}
              {tab !== "fanout" ? null : <button className="btn ghost sm" disabled={!!loading} onClick={() => void load(tab)}><Icon name="refresh" size={12} />Refresh</button>}
            </div>
            <div className="table-wrap" style={{ maxHeight: 520, overflow: "auto" }}>
              <table className="table compact">
                <thead><tr>
                  <th style={{ width: 28 }}>{editable && <input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(shown.map((s) => s.text)))} />}</th>
                  <th>{tab === "keywords" ? "Keyword" : tab === "fanout" ? "Search" : "Prompt"}</th>
                  <th>{tab === "prompts" ? "AI searches/mo" : tab === "keywords" ? "Searches/mo" : "Models"}</th>
                  <th>{tab === "prompts" ? "Where" : tab === "fanout" ? "From your prompts" : "Details"}</th>
                  {tab === "prompts" && <th>Brands named</th>}
                  <th />
                </tr></thead>
                <tbody>{shown.map((s) => {
                  const inSerp = tracked.has(`serp:${s.text.toLowerCase()}`), inAI = tracked.has(`ai:${s.text.toLowerCase()}`);
                  return (
                    <tr key={s.text} className="click" onClick={() => editable && toggle(s.text)}>
                      <td>{editable && <input type="checkbox" checked={sel.has(s.text)} onChange={() => toggle(s.text)} onClick={(e) => e.stopPropagation()} />}</td>
                      <td className="selectable"><b>{s.text}</b></td>
                      <td className="muted">{tab === "fanout" ? (s.models ?? []).join(", ") : s.volume != null ? s.volume.toLocaleString() : "—"}</td>
                      <td className="muted" style={{ maxWidth: 320 }}>{tab === "prompts" ? s.platform : tab === "fanout" ? <span className="hint">{(s.from ?? []).slice(0, 3).join(" · ")}{(s.from ?? []).length > 3 ? ` +${(s.from ?? []).length - 3}` : ""}</span> : s.extra}</td>
                      {tab === "prompts" && <td style={{ maxWidth: 280 }}>{s.you && <Pill tone="good">You</Pill>} <span className="hint">{(s.brands ?? []).slice(0, 5).join(", ")}</span></td>}
                      <td>{(inSerp || inAI) && <span className="hint">Tracking{inSerp && inAI ? " both" : inSerp ? " on Google" : " as prompt"}</span>}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            {list.length > shown.length && <div className="hint">Showing the top {shown.length} — filter to narrow down.</div>}
          </>
        )}
      </div>
    </Panel>
  );
}
