import { Fragment, useEffect, useState, type ReactNode } from "react";
import { api, download } from "../../lib/api";
import { useSession } from "../../lib/session";
import { fmtInt, timeAgo } from "../../lib/format";
import type { CrawlPage, CrawlRun } from "../../lib/types";
import { Empty, Kpi, Pager, Panel, Pill, Progress, Select, Spinner, Switch, useAction, useLoad, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, type TabProps } from "./common";
import SearchConsolePanel, { IndexCell, InspectionDetail } from "./SearchConsole";

const LIMIT = 100;

export default function Crawl({ b }: TabProps) {
  const id = b.brand.id;
  const { can, config, isAdmin } = useSession();
  const { busy, run } = useAction();
  const [crawl, setCrawl] = useState<CrawlRun | null>(b.crawl);
  const [max, setMax] = useState("");
  const [indexCheck, setIndexCheck] = useState(true);
  const [f, setF] = useState({ q: "", problem: "", indexed: "", status: "", sort: "" });
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [issueOpen, setIssueOpen] = useState<string | null>(null);

  const refresh = async () => {
    const r = await api.crawl(id).catch(() => null);
    if (r) setCrawl(r.crawl);
  };
  useEffect(() => { void refresh(); /* full row incl. issues */ }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const running = crawl?.status === "running";
  usePoll(running, refresh, 3000);

  const pages = useLoad(() => api.crawlPages(id, { ...f, limit: LIMIT, offset }), [id, f, offset, crawl?.status, running ? Math.floor((crawl?.progress ?? 0) / 200) : 0]);
  const s = (crawl?.summary ?? {}) as Record<string, number>;
  const problems = config?.pageProblems ?? {};
  const setFilter = (k: keyof typeof f, v: string) => { setOffset(0); setF((x) => ({ ...x, [k]: v })); };

  return (
    <div className="stack-lg">
      <SearchConsolePanel brandId={id} />
      <Panel title="Full site crawl" action={can("run_scans") && (
        <div className="row">
          <input className="input" style={{ width: 130 }} type="number" min={1} placeholder={config?.crawlMaxPages ? `Max ${config.crawlMaxPages}` : "All pages"} value={max} onChange={(e) => setMax(e.target.value)} />
          {can("index_checks") && <label className="row" style={{ gap: 8, fontSize: 13 }}><Switch on={indexCheck} onChange={setIndexCheck} label="Check Google index" />Index check</label>}
          <button className="btn primary" disabled={!!busy || running || !b.brand.website} onClick={() => run("crawl", async () => {
            const r = await api.startCrawl(id, { maxPages: max ? Number(max) : undefined, indexCheck });
            setCrawl(r.crawl);
          }, "Crawl started")}>{running ? <><Spinner /> Crawling…</> : <><Icon name="spider" size={14} />{crawl ? "Re-crawl" : "Crawl site"}</>}</button>
        </div>
      )}>
        {!crawl ? (
          <Empty title="No crawl yet">Crawls every page it can reach from the homepage and sitemaps, runs 29 on-page checks per page and checks whether Google has indexed each one.</Empty>
        ) : (
          <div className="stack">
            {running && <>
              <Progress active />
              <div className="hint">{crawl.phase === "indexing" ? `Checking Google index · ${fmtInt(crawl.index_checked)} pages checked` : `Crawling · ${fmtInt(crawl.progress)} pages so far`}</div>
            </>}
            {crawl.status === "failed" && <div className="callout bad"><Icon name="alert" />{crawl.error || "The crawl stopped."}</div>}
            {crawl.summary && (
              <div className="kpis">
                <Kpi label="Pages" value={fmtInt(s.pages)} sub={s.limited ? "page limit reached" : `crawled ${timeAgo(crawl.finished_at ?? crawl.created_at)}`} />
                <Kpi label="Site health" value={s.score ?? "—"} sub={`${fmtInt(s.issues)} issues`} />
                <Kpi label="Indexed" value={s.indexChecked ? `${s.indexRate ?? 0}%` : "—"} sub={s.indexChecked ? `${fmtInt(s.indexed)} of ${fmtInt(s.indexChecked)} checked` : "not checked"} />
                <Kpi label="Errors" value={fmtInt((s.clientErrors ?? 0) + (s.serverErrors ?? 0) + (s.unreachable ?? 0))} sub={`${fmtInt(s.redirects)} redirects`} />
                <Kpi label="Noindex" value={fmtInt(s.noindex)} sub={`${fmtInt(s.avgMs)} ms avg response`} />
              </div>
            )}
          </div>
        )}
      </Panel>

      {crawl?.issues && crawl.issues.length > 0 && (
        <Panel title={`Issues (${crawl.issues.length} types)`}>
          <div className="list">
            {crawl.issues.map((i) => (
              <Fragment key={i.type}>
                <div className="list-item click" onClick={() => setIssueOpen(issueOpen === i.type ? null : i.type)}>
                  <span className={`sev ${i.severity}`}>{i.severity}</span>
                  <div style={{ flex: 1, minWidth: 0 }}><b>{i.label}</b><div className="hint">{i.fix}</div></div>
                  <span className="mono">{fmtInt(i.count)}</span>
                  <button className="btn ghost sm" onClick={(e) => { e.stopPropagation(); setFilter("problem", i.type); }}>Filter pages</button>
                </div>
                {issueOpen === i.type && <div style={{ padding: "4px 0 12px 56px" }}>{i.urls.map((u) => <div key={u}><Ext url={u} max={90} /></div>)}{i.count > i.urls.length && <div className="hint">…and {fmtInt(i.count - i.urls.length)} more</div>}</div>}
              </Fragment>
            ))}
          </div>
        </Panel>
      )}

      {crawl && (
        <Panel title="Pages" action={
          <div className="row">
            <button className="btn sm" onClick={() => void download(`/v1/brands/${id}/crawl.csv`, "crawl.csv")}><Icon name="download" size={14} />CSV</button>
            {isAdmin && config?.indexer && <button className="btn sm" disabled={!!busy || !s.notIndexed} onClick={() => run("idx", () => api.crawlIndexSubmit(id), (r) => r.sent ? `Submitted ${r.batch.url_count} pages for indexing` : r.error || "Queued for indexing")}>
              <Icon name="send" size={14} />Submit not-indexed ({fmtInt(s.notIndexed)})</button>}
          </div>
        }>
          <div className="toolbar">
            <input className="input" placeholder="Search URL or title" value={f.q} onChange={(e) => setFilter("q", e.target.value)} />
            <Select value={f.problem} onChange={(v) => setFilter("problem", v)} options={[{ value: "", label: "Any issue" }, ...Object.entries(problems).map(([k, v]) => ({ value: k, label: v[0] }))]} />
            <Select value={f.indexed} onChange={(v) => setFilter("indexed", v)} options={[{ value: "", label: "Any index status" }, { value: "yes", label: "Indexed" }, { value: "no", label: "Not indexed" }, { value: "unchecked", label: "Not checked" }]} />
            <Select value={f.status} onChange={(v) => setFilter("status", v)} options={[{ value: "", label: "Any status" }, { value: "ok", label: "200 OK" }, { value: "redirect", label: "Redirected" }, { value: "error", label: "Errors" }]} />
            <Select value={f.sort} onChange={(v) => setFilter("sort", v)} options={[{ value: "", label: "Sort: depth" }, { value: "score", label: "Worst score" }, { value: "ms", label: "Slowest" }, { value: "words", label: "Thinnest" }, { value: "url", label: "URL" }]} />
          </div>
          {pages.loading && !pages.data ? <Spinner /> : (
            <>
              <div className="table-wrap">
                <table className="table compact">
                  <thead><tr><th>URL</th><th className="num">Status</th><th className="num">Score</th><th>Title</th><th className="num">Words</th><th className="num">ms</th><th>Indexed</th><th className="num">Issues</th></tr></thead>
                  <tbody>
                    {(pages.data?.items ?? []).map((p) => (
                      <Fragment key={p.id}>
                        <tr className="click" onClick={() => setOpen(open === p.id ? null : p.id)}>
                          <td style={{ maxWidth: 320 }}><span className="url">{p.url.replace(/^https?:\/\/[^/]+/, "") || "/"}</span></td>
                          <td className="num"><span className={p.status >= 400 || p.status === 0 ? "bad" : p.redirected ? "warn" : ""}>{p.status || "—"}</span></td>
                          <td className="num">{p.score}</td>
                          <td className="truncate" style={{ maxWidth: 260 }}>{p.title || <span className="faint">No title</span>}</td>
                          <td className="num">{fmtInt(p.words)}</td>
                          <td className="num">{p.ms}</td>
                          <td><IndexCell indexed={p.indexed} source={p.index_source} detail={p.index_detail} match={p.index_match} url={p.url} /></td>
                          <td className="num">{p.problems.length}</td>
                        </tr>
                        {open === p.id && <tr><td colSpan={8} style={{ background: "var(--raised)" }}><PageDetail p={p} problems={problems} /></td></tr>}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager total={pages.data?.total ?? 0} limit={LIMIT} offset={offset} onChange={setOffset} />
            </>
          )}
        </Panel>
      )}
    </div>
  );
}

function PageDetail({ p, problems }: { p: CrawlPage; problems: Record<string, [string, string, string]> }) {
  const facts: [string, ReactNode][] = [
    ["URL", <Ext url={p.url} max={90} />], ["Final URL", p.final_url && p.final_url !== p.url ? <Ext url={p.final_url} max={90} /> : "Same"],
    ["Description", p.description || "—"], ["H1", p.h1 ? `${p.h1} · ${p.h1_text}` : "None"], ["H2s", p.h2],
    ["Canonical", p.canonical || "—"], ["Noindex", p.noindex ? "Yes" : "No"], ["Depth", p.depth], ["Inlinks", p.inlinks],
    ["Links", `${p.internal_links} internal · ${p.external_links} external`], ["Images", `${p.images} (${p.images_no_alt} missing alt)`],
    ["Schema", p.schema_types?.length ? p.schema_types.join(", ") : "None"], ["Language", p.lang || "—"],
    ["Open Graph / viewport / HTTPS", `${p.og ? "✓" : "✗"} / ${p.viewport ? "✓" : "✗"} / ${p.https ? "✓" : "✗"}`], ["Size", `${Math.round(p.bytes / 1024)} KB`],
  ];
  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr)", gap: 20, padding: 6 }}>
      <div className="list">{facts.map(([k, v]) => <div key={k} className="list-item" style={{ padding: "5px 0", alignItems: "flex-start" }}><span className="label" style={{ width: 150, flex: "none", fontSize: 10 }}>{k}</span><span className="selectable" style={{ minWidth: 0, wordBreak: "break-word", fontSize: 13 }}>{v}</span></div>)}</div>
      <div>
        <div className="label" style={{ marginBottom: 6 }}>Issues</div>
        {p.problems.length === 0 ? <Pill tone="good">No issues</Pill> : p.problems.map((c) => (
          <div key={c} style={{ marginBottom: 8 }}>
            <span className={`sev ${problems[c]?.[1] ?? "low"}`}>{problems[c]?.[1] ?? "info"}</span> <b style={{ fontSize: 13 }}>{problems[c]?.[0] ?? c}</b>
            <div className="hint">{problems[c]?.[2]}</div>
          </div>
        ))}
        {p.error && <div className="hint bad">{p.error}</div>}
        {p.index_detail && <div style={{ marginTop: 12 }}><InspectionDetail d={p.index_detail} /></div>}
      </div>
    </div>
  );
}
