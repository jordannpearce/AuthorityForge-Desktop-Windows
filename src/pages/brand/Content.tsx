import { AuthorityView } from "./Authority";
import { Fragment, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { cap, fmtInt, timeAgo } from "../../lib/format";
import type { Activity, Compare, CrawlPage, CrawlRun, PageContent, Semantic } from "../../lib/types";
import { Bar, Empty, Kpi, Pager, Panel, Pill, Progress, Select, Spinner, Switch, Tri, useAction, useLoad, usePoll } from "../../components/ui";
import { UsageNote } from "../../components/UsageNote";
import { Icon } from "../../components/Icon";
import { ErrorBoundary } from "../../components/ErrorBoundary";
import { Ext, type TabProps } from "./common";
import Writer, { EngineSelect, type WriterPrefill } from "./Writer";

const LIMIT = 50;
const SCORE_KEYS: [keyof PageContent, string][] = [["quality", "Quality"], ["helpfulness", "Helpfulness"], ["trust", "Trust"], ["readability", "Readability"], ["local", "Local relevance"]];
const tone = (n: number | null | undefined) => (n === null || n === undefined ? undefined : n >= 70 ? "good" : n >= 45 ? "warn" : "bad") as "good" | "warn" | "bad" | undefined;

function Dist({ title, m }: { title: string; m?: Record<string, number> }) {
  const e = Object.entries(m ?? {}).filter(([k]) => k).sort((a, z) => z[1] - a[1]);
  if (!e.length) return null;
  const max = e[0][1] || 1;
  return (
    <div>
      <div className="label" style={{ marginBottom: 8 }}>{title}</div>
      {e.map(([k, v]) => (
        <div key={k} style={{ marginBottom: 6 }}>
          <div className="row between" style={{ fontSize: 12 }}><span>{cap(k)}</span><span className="mono">{fmtInt(v)}</span></div>
          <div className="bar"><i style={{ width: `${(v / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

const SEMANTIC_HINT = "Optional, billable: also judges up to 3 known entities, up to 3 claims (supported on the page — not external fact-checking), up to 2 experience passages, and up to 2 existing editorial internal links plus 1 proposed link to an already-crawled page. Shares the page request (more questions, no extra requests). Advisory only — scores don't change.";

const pctTxt = (v: number) => `${Math.round(v * 100)}%`;
const REC_TONE: Record<string, "good" | "warn" | "bad" | undefined> = { keep: "good", add: "good", review: "warn", skip: undefined, use: "good" };

export function ActivityLine({ a }: { a?: Activity | null }) {
  if (!a) return null;
  return (
    <div className="hint mono" style={{ fontSize: 11 }}>
      Activity: {fmtInt(a.requests)} model requests · {fmtInt(a.questions)} questions · {(a.bytes / 1024).toFixed(0)} KB sent · {fmtInt(a.cacheHits)} served from cache · {(a.ms / 1000).toFixed(1)}s
    </div>
  );
}

export function SemanticView({ s }: { s: Semantic }) {
  return (
    <div className="grid cols-2" style={{ gap: 18 }}>
      <div className="stack" style={{ gap: 12 }}>
        {s.entities.length > 0 && <div>
          <div className="label" style={{ marginBottom: 6 }}>Entities</div>
          {s.entities.map((e) => <div key={e.name} className="row" style={{ gap: 8, fontSize: 13, padding: "2px 0" }}><Icon name={e.clear >= 0.5 ? "check" : "x"} size={14} className={e.clear >= 0.5 ? "good" : "bad"} /><span style={{ flex: 1 }}>{e.name}</span><span className="mono faint">{pctTxt(e.clear)}</span></div>)}
        </div>}
        {s.claims.length > 0 && <div>
          <div className="label" style={{ marginBottom: 6 }}>Claims — supported on the page?</div>
          {s.claims.map((c, i) => <div key={i} style={{ fontSize: 13, padding: "4px 0" }}><Pill tone={c.supported >= 0.5 ? "good" : "warn"}>{c.supported >= 0.5 ? "Supported" : "Unsupported"} {pctTxt(c.supported)}</Pill> <span className="muted selectable">“{c.text}”</span></div>)}
        </div>}
        {s.experience.length > 0 && <div>
          <div className="label" style={{ marginBottom: 6 }}>Experience passages</div>
          {s.experience.map((e, i) => (
            <div key={i} style={{ fontSize: 13, padding: "4px 0" }}>
              <div className="muted selectable">“{e.text}”</div>
              <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
                <span className="chip">Detail {e.detail}</span><span className="chip">First-hand {pctTxt(e.firstHand)}</span>
                <span className="chip">Applicable {pctTxt(e.applicable)}</span><span className="chip">Specific {pctTxt(e.specific)}</span>
              </div>
            </div>
          ))}
        </div>}
        {!s.entities.length && !s.claims.length && !s.experience.length && <div className="hint">No entities, claims or experience passages found to review.</div>}
      </div>
      <div>
        <div className="label" style={{ marginBottom: 6 }}>Internal links</div>
        {s.links.length === 0 ? <div className="hint">No editorial internal links or link opportunities found.</div> : s.links.map((l, i) => (
          <div key={i} style={{ padding: "6px 0", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
            <div className="row between"><span><Pill>{l.kind === "proposed" ? "Proposed" : "Existing"}</Pill> → <b>{l.toTitle || l.to}</b></span><Pill tone={REC_TONE[l.recommend]}>{cap(l.recommend)}</Pill></div>
            {l.context && <div className="hint selectable" style={{ marginTop: 4 }}>“{l.context}”{l.kind === "existing" && <> · anchor <span className="code">{l.anchor}</span></>}</div>}
            {l.assessed ? <div className="hint mono">on-topic {pctTxt(l.onTopic)} · adds info {pctTxt(l.addsInfo)} · helps reader {pctTxt(l.helpful)}</div> : <div className="hint">{l.note}</div>}
            <Ext url={l.to} max={60} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Content({ b }: TabProps) {
  const id = b.brand.id;
  const { can, config } = useSession();
  const { busy, run } = useAction();
  const [params, setParams] = useSearchParams();
  const [crawl, setCrawl] = useState<CrawlRun | null>(null);
  const [f, setF] = useState({ cflag: "", ptype: "", intent: "", sort: "content", q: "" });
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [semantic, setSemantic] = useState(false);
  const [engine, setEngine] = useState("");
  const [writeFor, setWriteFor] = useState<WriterPrefill | null>(null);
  const [prefill, setPrefill] = useState<{ keyword: string; target: string } | null>(params.get("kw") || params.get("target") ? { keyword: params.get("kw") ?? "", target: params.get("target") ?? "" } : null);

  const refresh = async () => { const r = await api.crawl(id).catch(() => null); if (r) setCrawl(r.crawl); };
  useEffect(() => { void refresh(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const running = crawl?.content_status === "running";
  usePoll(running, refresh, 3000);
  const flags = config?.contentFlags ?? [];

  const pages = useLoad(() => (crawl?.content_summary ? api.crawlPages(id, { ...f, limit: LIMIT, offset }) : Promise.resolve(null)), [id, f, offset, crawl?.content_status]);
  const s = crawl?.content_summary;
  const set = (k: keyof typeof f, v: string) => { setOffset(0); setF((x) => ({ ...x, [k]: v })); };
  const canRun = can("run_scans") && !!config?.content;

  const compareFrom = (p: CrawlPage) => {
    setPrefill({ keyword: "", target: p.url });
    setParams({ tab: "content" }, { replace: true });
    document.getElementById("compare-panel")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="stack-lg">
      {!config?.content && <div className="callout warn"><Icon name="alert" />Content analysis isn't connected yet.</div>}

      <Panel title="Content audit" action={canRun && (
        <div className="row">
        <EngineSelect value={engine} onChange={setEngine} />
        <label className="row" style={{ gap: 8, fontSize: 13 }} title={SEMANTIC_HINT}><Switch on={semantic} onChange={setSemantic} label="Semantic review" />Semantic review</label>
        <button className="btn primary" disabled={!!busy || running || !crawl || crawl.status === "running"} title={crawl ? "" : "Crawl the site first"}
          onClick={() => run("audit", async () => { const r = await api.startContentAudit(id, semantic, engine || undefined); setCrawl((c) => (c ? { ...c, ...r.crawl } : c)); }, "Content analysis started")}>
          {running ? <><Spinner /> Analyzing…</> : <><Icon name="sparkle" size={14} />{s ? "Re-analyze content" : "Analyze every page"}</>}
        </button>
        </div>
      )}>
        {canRun && crawl && <UsageNote brandId={id} kind="audit" refresh={crawl.content_status} />}
        {!crawl ? <Empty title="Crawl the site first">Run a site crawl, then analyze the copy on every page it found.</Empty> :
          !s && !running && crawl.content_status !== "failed" ? (
            <Empty title="No content analysis yet">Reads every crawled page and judges its copy: quality, helpfulness, trust, readability and local relevance, what search intent and page type it serves, and flags like thin or boilerplate copy, missing calls to action, missing local proof, FAQs, outdated info and typos.</Empty>
          ) : (
            <div className="stack">
              {running && <><Progress value={crawl.content_total ? ((crawl.content_progress ?? 0) / crawl.content_total) * 100 : 0} active />
                <div className="hint">{fmtInt(crawl.content_progress)} of {fmtInt(crawl.content_total)} pages analyzed</div></>}
              {crawl.content_status === "failed" && <div className="callout bad"><Icon name="alert" />{crawl.content_error || "The analysis stopped."}</div>}
              {s && s.pages > 0 && (
                <>
                  <div className="kpis">
                    <Kpi label="Content score" value={s.score ?? "—"} sub={`average of ${fmtInt(s.pages)} pages`} />
                    <Kpi label="Weak pages" value={fmtInt(s.lowPages)} sub="scoring under 50" />
                    {SCORE_KEYS.map(([k, l]) => <Kpi key={k} label={l} value={s.averages?.[k as keyof NonNullable<typeof s.averages>] ?? "—"} />)}
                  </div>
                  <div className="grid cols-3" style={{ marginTop: 6 }}>
                    <Dist title="Search intent" m={s.intents} />
                    <Dist title="Page types" m={s.pageTypes} />
                    <div>
                      <div className="label" style={{ marginBottom: 8 }}>Flags across pages</div>
                      {flags.map((fl) => {
                        const n = s.flags?.[fl.Key] ?? 0;
                        return (
                          <button key={fl.Key} className="row between click" style={{ width: "100%", fontSize: 12, padding: "3px 0", background: "none", border: 0, color: "inherit", cursor: "pointer" }} onClick={() => set("cflag", fl.Key)}>
                            <span className={!fl.Good && n ? "warn" : fl.Good && n < s.pages / 2 ? "muted" : ""}>{fl.Label}</span><span className="mono">{n}/{s.pages}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {s.semanticTotals && (() => {
                    const t = s.semanticTotals;
                    return (
                      <div className="kpis">
                        <Kpi label="Claims supported" value={`${fmtInt(t.claimsSupported)}/${fmtInt(t.claims)}`} sub="on the page itself" />
                        <Kpi label="Entities clear" value={`${fmtInt(t.entitiesClear)}/${fmtInt(t.entities)}`} />
                        <Kpi label="Experience detail" value={t.experience ? t.experienceDetail : "—"} sub={`${fmtInt(t.experienceFirstHand)} of ${fmtInt(t.experience)} first-hand`} />
                        <Kpi label="Links to keep" value={fmtInt(t.linksKeep)} sub={`${fmtInt(t.linksReview)} to review`} />
                        <Kpi label="Links to add" value={fmtInt(t.linksAdd)} sub="proposed, judged helpful" />
                      </div>
                    );
                  })()}
                  {s.failed > 0 && <div className="hint">{s.failed} pages couldn't be read or analyzed.</div>}
                  <ActivityLine a={s.activity} />
                </>
              )}
            </div>
          )}
      </Panel>

      {s && s.pages > 0 && (
        <Panel title="Pages by content">
          <div className="toolbar">
            <input className="input" placeholder="Search URL or title" value={f.q} onChange={(e) => set("q", e.target.value)} />
            <Select value={f.cflag} onChange={(v) => set("cflag", v)} options={[{ value: "", label: "Any flag" }, ...flags.map((x) => ({ value: x.Key, label: x.Label }))]} />
            <Select value={f.ptype} onChange={(v) => set("ptype", v)} options={[{ value: "", label: "Any page type" }, ...Object.keys(s.pageTypes ?? {}).map((k) => ({ value: k, label: cap(k) }))]} />
            <Select value={f.intent} onChange={(v) => set("intent", v)} options={[{ value: "", label: "Any intent" }, ...Object.keys(s.intents ?? {}).map((k) => ({ value: k, label: cap(k) }))]} />
            <Select value={f.sort} onChange={(v) => set("sort", v)} options={[{ value: "content", label: "Weakest content first" }, { value: "-content", label: "Strongest first" }, { value: "", label: "By depth" }]} />
          </div>
          {pages.loading && !pages.data ? <Spinner /> : (
            <>
              <div className="table-wrap">
                <table className="table compact">
                  <thead><tr><th>Page</th><th className="num">Content</th><th className="num">Quality</th><th className="num">Helpful</th><th className="num">Trust</th><th>Intent</th><th>Type</th><th>Issues</th></tr></thead>
                  <tbody>{(pages.data?.items ?? []).map((p) => {
                    const c = p.content;
                    const bad = c && !c.error ? flags.filter((x) => (x.Good ? (c.flags[x.Key] ?? 0) < 0.5 : (c.flags[x.Key] ?? 0) >= 0.5)) : [];
                    return (
                      <Fragment key={p.id}>
                        <tr className="click" onClick={() => setOpen(open === p.id ? null : p.id)}>
                          <td style={{ maxWidth: 320 }}><div className="truncate" style={{ fontSize: 13 }}>{p.title || "Untitled"}</div><span className="url">{p.url.replace(/^https?:\/\/[^/]+/, "") || "/"}</span></td>
                          <td className="num">{c?.error ? <span className="faint">—</span> : <Pill tone={tone(p.content_score)}>{p.content_score ?? "—"}</Pill>}</td>
                          <td className="num">{c?.quality ?? "—"}</td><td className="num">{c?.helpfulness ?? "—"}</td><td className="num">{c?.trust ?? "—"}</td>
                          <td>{c?.intent ? cap(c.intent) : "—"}</td><td>{c?.pageType ? cap(c.pageType) : "—"}</td>
                          <td>{c?.error ? <span className="hint">{c.error}</span> : <span className="mono">{bad.length}</span>}</td>
                        </tr>
                        {open === p.id && c && !c.error && (
                          <tr><td colSpan={8} style={{ background: "var(--raised)" }}>
                            <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.3fr)", gap: 24, padding: 6 }}>
                              <div className="stack" style={{ gap: 10 }}>
                                {SCORE_KEYS.map(([k, l]) => <div key={k}><div className="row between" style={{ fontSize: 12 }}><span>{l}</span><span className="mono">{c[k] as number}</span></div><Bar value={c[k] as number} /></div>)}
                                <div className="hint">{fmtInt(c.words)} words · confidence {Math.round((c.confidence ?? 0) * 100)}%</div>
                                <div className="row"><Ext url={p.url} max={50} /></div>
                                {canRun && <div><button className="btn sm" onClick={() => compareFrom(p)}><Icon name="target" size={13} />Compare with top results</button></div>}
                              </div>
                              <div>
                                <div className="label" style={{ marginBottom: 6 }}>Content checks</div>
                                {flags.map((x) => {
                                  const v = c.flags[x.Key] ?? 0;
                                  const ok = x.Good ? v >= 0.5 : v < 0.5;
                                  return <div key={x.Key} className="row" style={{ gap: 8, fontSize: 13, padding: "3px 0" }}><Icon name={ok ? "check" : "x"} size={14} className={ok ? "good" : "bad"} /><span style={{ flex: 1 }}>{x.Label}</span><span className="mono faint">{Math.round(v * 100)}%</span></div>;
                                })}
                              </div>
                            </div>
                            {c.semantic && <div style={{ padding: "14px 6px 6px", borderTop: "1px solid var(--border)", marginTop: 10 }}><div className="label" style={{ marginBottom: 10 }}>Semantic review</div><SemanticView s={c.semantic} /></div>}
                          </td></tr>
                        )}
                      </Fragment>
                    );
                  })}</tbody>
                </table>
              </div>
              <Pager total={pages.data?.total ?? 0} limit={LIMIT} offset={offset} onChange={setOffset} />
            </>
          )}
        </Panel>
      )}

      <ComparePanel brandId={id} canRun={canRun} prefill={prefill} onWrite={(w) => setWriteFor({ ...w, nonce: Date.now() })} />
      <ErrorBoundary area="content writer"><Writer brandId={id} brandName={b.brand.name} prefill={writeFor} /></ErrorBoundary>
    </div>
  );
}

// ---------------- page vs top results ----------------

type WriteAsk = Omit<WriterPrefill, "nonce">;

function ComparePanel({ brandId, canRun, prefill, onWrite }: { brandId: number; canRun: boolean; prefill: { keyword: string; target: string } | null; onWrite: (w: WriteAsk) => void }) {
  const [engine, setEngine] = useState("");
  const { busy, run } = useAction();
  const list = useLoad(() => api.compares(brandId), [brandId]);
  const vis = useLoad(() => api.visibility(brandId).catch(() => null), [brandId]);
  const urls = useLoad(() => api.crawlPages(brandId, { limit: 500, sort: "" }).catch(() => null), [brandId]);
  const [form, setForm] = useState({ keyword: "", location: "", target: "", depth: "20", semantic: false, authority: false });
  const { config: cfg } = useSession();
  const authReady = cfg?.authority ?? {};
  const authAny = !!(authReady.entities || authReady.phrases || authReady.grammar || authReady.semantic);
  const [sel, setSel] = useState<number | null>(null);
  const [cur, setCur] = useState<Compare | null>(null);

  useEffect(() => { if (prefill) setForm((x) => ({ ...x, keyword: prefill.keyword || x.keyword, target: prefill.target || x.target })); }, [prefill]);
  const items = list.data?.compares ?? [];
  useEffect(() => { if (sel === null && items.length) setSel(items[0].id); }, [items, sel]);
  const load = async (cid: number) => { const r = await api.compare(brandId, cid).catch(() => null); if (r) setCur(r.compare); };
  useEffect(() => { if (sel) void load(sel); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const running = cur?.status === "running";
  usePoll(running, async () => { if (sel) { await load(sel); } }, 3000);
  useEffect(() => { if (cur && cur.status !== "running") void list.reload(); }, [cur?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const keywords = (vis.data?.queries ?? []).filter((q) => q.kind === "serp");
  const pageUrls = urls.data?.items.filter((p) => p.status >= 200 && p.status < 300).map((p) => p.url) ?? [];

  return (
    <Panel title="Compare with the top results" action={null}>
      <div id="compare-panel" className="stack">
        <p className="muted" style={{ margin: 0 }}>Pick a keyword and the page on your site that should rank for it. We read Google's top results, judge every page on the same rubric, find the subtopics the competitors share, and check whether your page covers each one.</p>
        {canRun && (
          <div className="grid" style={{ gridTemplateColumns: "1.3fr 1fr 1.6fr 120px auto", gap: 10, alignItems: "end" }}>
            <label className="field"><span>Keyword</span>
              <input className="input" list="cmp-kw" value={form.keyword} onChange={(e) => setForm({ ...form, keyword: e.target.value })} placeholder="plumber oakland" />
              <datalist id="cmp-kw">{keywords.map((k) => <option key={k.id} value={k.text} />)}</datalist>
            </label>
            <label className="field"><span>Location (optional)</span>
              <input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Oakland, CA · 94601 · lat,lon,km" />
            </label>
            <label className="field"><span>Your page (blank = the page that ranks)</span>
              <input className="input" list="cmp-urls" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} placeholder="https://…" />
              <datalist id="cmp-urls">{pageUrls.map((u) => <option key={u} value={u} />)}</datalist>
            </label>
            <label className="field"><span>Compare with</span>
              <Select value={form.depth} onChange={(v) => setForm({ ...form, depth: v })} options={["10", "20", "30", "50", "100"].map((d) => ({ value: d, label: `Top ${d}` }))} />
            </label>
            <button className="btn primary" style={{ height: 40 }} disabled={!!busy || running || !form.keyword.trim()} onClick={() => run("cmp", async () => {
              const r = await api.startCompare(brandId, { keyword: form.keyword, location: form.location || undefined, target: form.target || undefined, depth: Number(form.depth), semantic: form.semantic, authority: form.authority || undefined, engine: engine || undefined });
              await list.reload();
              setSel(r.compare.id);
              setCur(r.compare);
            }, "Comparison started")}>{running ? <Spinner /> : <><Icon name="target" size={14} />Compare</>}</button>
          </div>
        )}

        {canRun && <UsageNote brandId={brandId} kind="compare" refresh={list.data} />}
        {canRun && <div className="row" style={{ gap: 14, alignItems: "flex-start" }}><EngineSelect value={engine} onChange={setEngine} /><label className="row" style={{ gap: 8, fontSize: 13 }}><Switch on={form.semantic} onChange={(v) => setForm({ ...form, semantic: v })} label="Semantic review" />
          <span>Semantic review <span className="hint">— optional, billable: your page's entities, claims, experience and internal links, plus up to 16 competitor terms judged for offering & audience fit and intent labels for up to 6 "People also ask" questions (one extra request).</span></span></label>
          <label className="row" style={{ gap: 8, fontSize: 13 }} title={authAny ? undefined : "None of the Authority Content analysis services are connected yet. If your plan includes your own API connections, add them in Settings."}><Switch on={form.authority} onChange={(v) => setForm({ ...form, authority: v })} label="Authority Content" disabled={!authAny} />
          <span>Authority Content <span className="hint">— deep analysis of your page and every page in the {form.depth === "10" ? "top 10" : `top ${form.depth}`}: entities (NER) &amp; salience, key phrases, topics, sentiment, syntax, spelling &amp; grammar, BERT relevance and MUVERA passage coverage, then a prioritised action list. More results = longer run and higher cost.</span></span></label></div>}
        {items.length > 0 && (
          <div className="subtabs">{items.slice(0, 12).map((c) => (
            <button key={c.id} className={`chip ${sel === c.id ? "on" : ""}`} onClick={() => setSel(c.id)}>
              {c.keyword}{c.geo ? ` · ${c.geo}` : ""} {c.status === "done" && c.target_score !== null && c.target_score !== undefined ? <span className="faint">{Math.round(c.target_score)} vs {Math.round(c.average_score ?? 0)}</span> : c.status === "running" ? <Spinner /> : c.status === "failed" ? <span className="bad">failed</span> : null}
            </button>
          ))}</div>
        )}

        {!cur ? (items.length === 0 && <Empty title="No comparisons yet" />) : <ErrorBoundary area="comparison"><CompareView c={cur} brandId={brandId} onWrite={onWrite} /></ErrorBoundary>}
      </div>
    </Panel>
  );
}

function CompareView({ c, brandId, onWrite }: { c: Compare; brandId: number; onWrite: (w: WriteAsk) => void }) {
  const { config, can } = useSession();
  const canWrite = !!(config?.writers?.claude || config?.writers?.gemini);
  if (c.status === "running") {
    const label = c.phase === "search" ? "Reading Google's results…" : c.phase === "fetch" ? `Loading ${c.total} pages…` : c.phase === "authority" ? `Authority Content · ${c.step || "analyzing"}…` : `Analyzing pages · ${c.progress} of ${c.total}`;
    return <div className="stack"><Progress value={c.phase === "analyze" && c.total ? (c.progress / c.total) * 100 : 0} active /><div className="hint">{label}</div></div>;
  }
  if (c.status === "failed") return <div className="callout bad"><Icon name="alert" />{c.error || "The comparison failed."}</div>;
  const s = c.summary;
  if (!s) return null;
  const comp = s.metrics.find((m) => m.key === "composite");
  const pages = [...(c.pages ?? [])].sort((a, z) => (a.target ? -1 : z.target ? 1 : (a.rank || 999) - (z.rank || 999)));
  const gaps = c.gaps ?? [];
  return (
    <div className="stack-lg">
      <div className="kpis">
        <Kpi label="Your content score" value={comp?.target ?? "—"} sub={`competitors average ${comp?.average ?? "—"} · top 10 ${comp?.top10 ?? "—"}`} />
        <Kpi label="Beats" value={`${comp?.percentile ?? 0}%`} sub={`of ${s.competitors} competing pages`} />
        <Kpi label="Your rank" value={s.targetRank ? `#${s.targetRank}` : "Not in results"} sub={`${s.searched} results read${s.location ? ` · ${s.location}` : ""}`} />
        <Kpi label="Missing subtopics" value={gaps.filter((g) => g.competitors >= 0.3 && g.target < 0.5).length} sub={`of ${gaps.length} shared by competitors`} />
        <Kpi label="Intent" value={<span style={{ fontSize: 15 }}>{cap(s.targetIntent || "—")}</span>} sub={s.dominantIntent ? `competitors: ${s.dominantIntent}` : undefined} />
      </div>
      <div className="hint">Your page: <Ext url={s.targetUrl} max={90} /> · compared {timeAgo(c.finished_at ?? c.created_at)}</div>
      {canWrite && (
        <div className="row wrap" style={{ gap: 8 }}>
          {([["brief", "Write a content brief"], ["sections", "Write the missing sections"], ["improve", "Rewrite this page"], ["faq", "Write FAQs"], ["meta", "Titles & meta"]] as const).map(([k, l]) => (
            <button key={k} className="btn sm" onClick={() => onWrite({ kind: k, keyword: c.keyword, target: s.targetUrl, location: c.geo, compareId: c.id })}><Icon name="edit" size={13} />{l}</button>
          ))}
        </div>
      )}

      {s.recommendations.length > 0 && (
        <div className="callout"><Icon name="sparkle" /><div className="stack" style={{ gap: 6 }}>
          <b>What to change</b>
          {s.recommendations.map((r, i) => <div key={i} style={{ fontSize: 13 }}>• {r}</div>)}
        </div></div>
      )}

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.2fr) minmax(0,1fr)", gap: 16 }}>
        <div>
          <div className="label" style={{ marginBottom: 8 }}>Scorecard</div>
          <div className="table-wrap"><table className="table compact">
            <thead><tr><th>Measure</th><th className="num">Yours</th><th className="num">Avg</th><th className="num">Top 10</th><th className="num">Best</th><th className="num">You beat</th></tr></thead>
            <tbody>{s.metrics.map((m) => (
              <tr key={m.key}><td>{m.label}</td>
                <td className="num"><b className={m.target < m.average * 0.85 ? "bad" : m.target >= m.average ? "good" : ""}>{fmtInt(m.target)}</b></td>
                <td className="num">{fmtInt(m.average)}</td><td className="num">{fmtInt(m.top10)}</td><td className="num">{fmtInt(m.best)}</td><td className="num">{m.percentile}%</td></tr>
            ))}</tbody>
          </table></div>
        </div>
        <div>
          <div className="label" style={{ marginBottom: 8 }}>Page features</div>
          <div className="table-wrap"><table className="table compact">
            <thead><tr><th>Feature</th><th>Yours</th><th className="num">Competitors</th></tr></thead>
            <tbody>{s.flags.map((f) => (
              <tr key={f.key}><td>{f.label}</td><td><Tri v={f.target >= 0.5} /></td><td className="num">{Math.round(f.competitors * 100)}%</td></tr>
            ))}</tbody>
          </table></div>
          {s.missingSchema.length > 0 && <div className="hint" style={{ marginTop: 8 }}>Structured data competitors use that you don't: {s.missingSchema.map((m) => `${m.type} (${Math.round(m.share * 100)}%)`).join(", ")}</div>}
        </div>
      </div>

      <div>
        <div className="label" style={{ marginBottom: 8 }}>Content gaps — subtopics the competing pages share</div>
        {gaps.length === 0 ? <p className="muted">The competing pages don't share enough headings to compare subtopics.</p> : (
          <div className="table-wrap"><table className="table compact">
            <thead><tr><th>Subtopic</th><th className="num">Competitors covering it</th><th>Your page</th></tr></thead>
            <tbody>{gaps.map((g) => (
              <tr key={g.topic}><td>{g.topic}</td>
                <td className="num"><div className="row" style={{ justifyContent: "flex-end", gap: 8 }}><div className="bar" style={{ width: 80 }}><i style={{ width: `${g.competitors * 100}%` }} /></div>{Math.round(g.competitors * 100)}%</div></td>
                <td>{g.target >= 0.5 ? <Pill tone="good" dot>Covered</Pill> : <Pill tone={g.competitors >= 0.3 ? "bad" : undefined} dot>Missing</Pill>}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </div>

      {s.semantic && (
        <div className="stack-lg">
          {s.termsError && <div className="callout warn">{s.termsError}</div>}
          {s.terms && s.terms.length > 0 && (
            <div>
              <div className="label" style={{ marginBottom: 8 }}>Terms competitors use that your page doesn't</div>
              <div className="table-wrap"><table className="table compact">
                <thead><tr><th>Term</th><th className="num">Competing pages</th><th className="num">About your offering</th><th className="num">Your audience</th><th>Verdict</th></tr></thead>
                <tbody>{s.terms.map((t) => (
                  <tr key={t.term}><td><b>{t.term}</b></td><td className="num">{t.competitors}</td><td className="num">{pctTxt(t.offering)}</td><td className="num">{pctTxt(t.audience)}</td>
                    <td><Pill tone={REC_TONE[t.verdict]}>{t.verdict === "use" ? "Use it" : t.verdict === "skip" ? "Skip" : "Review"}</Pill></td></tr>
                ))}</tbody>
              </table></div>
              <div className="hint" style={{ marginTop: 6 }}>Relevance isn't demand: check search volume before writing for a term. Ambiguous terms go to Review rather than being dropped.</div>
            </div>
          )}
          {s.questionIntents && s.questionIntents.length > 0 && (
            <div>
              <div className="label" style={{ marginBottom: 8 }}>People also ask — intent</div>
              {s.questionIntents.map((q) => <div key={q.question} className="row between" style={{ padding: "4px 0", fontSize: 13 }}><span>{q.question}</span><span><Pill>{cap(q.intent || "—")}</Pill> <span className="mono faint">{pctTxt(q.confidence)}</span></span></div>)}
            </div>
          )}
          {s.targetSemantic && <div><div className="label" style={{ marginBottom: 10 }}>Semantic review of your page</div><SemanticView s={s.targetSemantic} /></div>}
        </div>
      )}

      {c.authority && <AuthorityView a={c.authority} onWrite={canWrite ? (kind, writer) => onWrite({ kind, writer, keyword: c.keyword, target: s.targetUrl, location: c.geo, compareId: c.id,
        instructions: "Apply every Authority Content finding: add the missing entities and key phrases naturally, answer each weak search with its own focused section, rewrite the weak passages, fix spelling & grammar, use active voice and short sentences, keep the tone positive." }) : undefined}
        onOpenDraft={can("run_scans") ? async (skip) => {
          const r = await api.optimizeCompare(brandId, c.id, skip);
          onWrite({ kind: "improve", keyword: c.keyword, target: s.targetUrl, location: c.geo, compareId: c.id, openDraft: r.draft.id });
        } : undefined} />}

      <div>
        <div className="label" style={{ marginBottom: 8 }}>Every page compared</div>
        <div className="table-wrap" style={{ maxHeight: 520, overflow: "auto" }}><table className="table compact">
          <thead><tr><th className="num">#</th><th>Page</th><th className="num">Score</th><th className="num">Relevance</th><th className="num">Coverage</th><th className="num">Depth</th><th className="num">Words</th><th>Intent</th><th className="num">Subtopics</th></tr></thead>
          <tbody>{pages.map((p) => {
            const covered = p.covers ? Object.values(p.covers).filter((v) => v >= 0.5).length : 0;
            return (
              <tr key={p.url} style={p.target ? { background: "var(--accent-soft)" } : undefined}>
                <td className="num">{p.rank || "—"}</td>
                <td style={{ maxWidth: 380 }}><div className="truncate" style={{ fontSize: 13 }}>{p.target && <Pill tone="good">Yours</Pill>} {p.title || p.domain}</div>
                  {p.hidden ? <span className="faint" style={{ fontSize: 12 }}>{p.domain || "Unknown site"} · page address hidden by Google</span> : <Ext url={p.url} max={60} />}</td>
                {p.scores ? <>
                  <td className="num"><Pill tone={tone(p.composite)}>{p.composite}</Pill></td>
                  <td className="num">{p.scores.relevance}</td><td className="num">{p.scores.coverage}</td><td className="num">{p.scores.depth}</td>
                  <td className="num">{fmtInt(p.words)}</td><td>{cap(p.intent || "—")}</td><td className="num">{p.covers ? `${covered}/${Object.keys(p.covers).length}` : "—"}</td>
                </> : <td colSpan={7} className="hint">{p.error || "Not analyzed"}</td>}
              </tr>
            );
          })}</tbody>
        </table></div>
      </div>
      <ActivityLine a={s.activity} />
    </div>
  );
}
