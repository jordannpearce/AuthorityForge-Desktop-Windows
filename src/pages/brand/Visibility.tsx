import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { fmtDate, timeAgo } from "../../lib/format";
import type { RankCheck, Visibility } from "../../lib/types";
import { CityPicker } from "../../components/BrandForm";
import { Empty, ErrorNote, Kpi, Modal, PageLoader, Panel, Pill, Progress, Spinner, Switch, useAction, useLoad, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, Shot, type TabProps } from "./common";

const linesOf = (v: Visibility, kind: "serp" | "ai") =>
  v.queries.filter((q) => q.kind === kind).map((q) => (q.geo ? `${q.text} | ${q.geo}` : q.text)).join("\n");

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
  const [open, setOpen] = useState<number | null>(null);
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

  const latest = useMemo(() => {
    const m = new Map<string, RankCheck>();
    for (const c of data?.latest ?? []) m.set(`${c.query_id}:${c.engine}`, c);
    return m;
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
        <Kpi label="Keywords" value={serp.length} sub={`up to ${data.limits.serp}`} />
        <Kpi label="Top 3 / Top 10" value={`${top3} / ${top10}`} sub={`of ${serpDone.length} checked`} />
        <Kpi label="AI prompts" value={ai.length} sub={`up to ${data.limits.ai}`} />
        <Kpi label="AI mentions" value={`${aiHit}/${aiDone.length}`} sub="mentioned or cited" />
        <Kpi label="Checks today" value={data.usage.today} sub={data.usage.cap ? `of ${data.usage.cap}` : "unlimited"} />
      </div>

      <Panel title="Run checks" action={can("edit_queries") && <button className="btn sm" onClick={() => setEditing(true)}><Icon name="edit" size={14} />Keywords, prompts & locations</button>}>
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

      <Panel title="Google rankings">
        {serp.length === 0 ? <Empty title="No keywords yet" action={can("edit_queries") && <button className="btn primary" onClick={() => setEditing(true)}>Add keywords</button>}>Add the searches customers use to find this business.</Empty> : (
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Keyword</th><th>Location</th><th>Rank</th><th>Ranking page</th><th>AI Overview</th><th>Maps pack</th><th>Checked</th><th /></tr></thead>
              <tbody>
                {serp.map((q) => {
                  const c = latest.get(`${q.id}:google`);
                  const isOpen = open === q.id;
                  return (
                    <Fragment key={q.id}>
                      <tr className="click" onClick={() => setOpen(isOpen ? null : q.id)}>
                        <td><b>{q.text}</b></td>
                        <td className="muted">{c?.geo_used || c?.geo || q.geo || "Default"}</td>
                        <td>{rankCell(c)}</td>
                        <td>{c?.result_url ? <Ext url={c.result_url} max={36} /> : <span className="faint">—</span>}</td>
                        <td>{c?.status === "done" ? (c.aio_present ? (c.aio_cited ? <Pill tone="good">Cited</Pill> : c.aio_mentioned ? <Pill tone="warn">Mentioned</Pill> : <Pill>Shown, not cited</Pill>) : <span className="faint">None</span>) : "—"}</td>
                        <td>{c?.status === "done" ? (c.maps_present ? (c.maps_rank ? <Pill tone="good">#{c.maps_rank}</Pill> : <Pill>Not in pack</Pill>) : <span className="faint">None</span>) : "—"}</td>
                        <td className="faint">{c?.finished_at ? timeAgo(c.finished_at) : ""}</td>
                        <td><div className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                          {can("run_visibility") && googleReady && <button className="btn ghost sm" title="Check this keyword now" disabled={!!busy || c?.status === "queued" || c?.status === "running"} onClick={(e) => { e.stopPropagation(); void start("serp", [q.id]); }}><Icon name="play" size={12} /></button>}
                          <button className="btn ghost sm" onClick={(e) => { e.stopPropagation(); setHist({ qid: q.id, text: q.text }); }}>History</button>
                        </div></td>
                      </tr>
                      {isOpen && c && <tr><td colSpan={8} style={{ background: "var(--raised)" }}><SerpDetail c={c} /></td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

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

      <Panel title="AI answer engines">
        {ai.length === 0 ? <Empty title="No prompts yet" action={can("edit_queries") && <button className="btn primary" onClick={() => setEditing(true)}>Add prompts</button>}>Add the questions people ask AI assistants, e.g. "best plumber in Oakland".</Empty> : (
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Prompt</th><th>Shows up in</th>{(engineList.length ? engineList : config?.engines ?? []).map((e) => <th key={e.id}>{e.label}</th>)}<th /></tr></thead>
              <tbody>
                {ai.map((q) => (
                  <Fragment key={q.id}>
                    <tr className="click" onClick={() => setOpen(open === -q.id ? null : -q.id)}>
                      <td><b>{q.text}</b>{q.geo && <div className="hint">{q.geo}</div>}</td>
                      <td>{(() => {
                        const cs = data.latest.filter((c) => c.query_id === q.id && c.kind === "ai" && c.status === "done");
                        const hits = cs.filter((c) => c.mentioned || c.cited);
                        if (!cs.length) return <span className="faint">—</span>;
                        return <div><b className={hits.length ? "good" : "bad"}>{hits.length} of {cs.length}</b>
                          {hits.length > 0 && <div className="hint">{hits.map((c) => config?.engines.find((e) => e.id === c.engine)?.label ?? c.engine).join(", ")}</div>}</div>;
                      })()}</td>
                      {(engineList.length ? engineList : config?.engines ?? []).map((e) => {
                        const c = latest.get(`${q.id}:${e.id}`);
                        return <td key={e.id}>{!c ? <span className="faint">—</span> : c.status !== "done" ? (c.status === "failed" ? <Pill tone="bad">Failed</Pill> : <Spinner />) :
                          c.cited ? <Pill tone="good">Cited{c.position ? ` #${c.position}` : ""}</Pill> : c.mentioned ? <Pill tone="warn">Mentioned</Pill> : <Pill tone="bad">Absent</Pill>}</td>;
                      })}
                      <td><div className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                        {can("run_visibility") && <button className="btn ghost sm" title="Check this prompt on the selected engines now" disabled={!!busy || !engines.length} onClick={(ev) => { ev.stopPropagation(); void start("ai", [q.id]); }}><Icon name="play" size={12} /></button>}
                        <button className="btn ghost sm" onClick={(ev) => { ev.stopPropagation(); setHist({ qid: q.id, text: q.text }); }}>History</button>
                      </div></td>
                    </tr>
                    {open === -q.id && (
                      <tr><td colSpan={99} style={{ background: "var(--raised)" }}>
                        <div className="stack">
                          {data.latest.filter((c) => c.query_id === q.id).map((c) => <AIDetail key={c.id} c={c} label={config?.engines.find((e) => e.id === c.engine)?.label ?? c.engine}
                            onAdd={can("edit_queries") ? (kind, texts) => run("add", async () => {
                              const cur = (kind === "serp" ? linesOf(data, "serp") : linesOf(data, "ai")).split("\n").filter(Boolean);
                              const have = new Set(cur.map((x) => x.split("|")[0].trim().toLowerCase()));
                              const add = texts.filter((t) => !have.has(t.toLowerCase()));
                              const next = [...cur, ...add];
                              setData(await api.saveQueries(id, { serp: kind === "serp" ? next : linesOf(data, "serp").split("\n").filter(Boolean), ai: kind === "ai" ? next : linesOf(data, "ai").split("\n").filter(Boolean) }));
                              return add.length;
                            }, (n) => n ? `Added ${n} ${kind === "serp" ? "Google keyword" : "AI prompt"}${n === 1 ? "" : "s"}` : "Already tracked") : undefined} />)}
                        </div>
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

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
