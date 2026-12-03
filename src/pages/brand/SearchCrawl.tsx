import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { KIND_LABEL, fmtInt, timeAgo } from "../../lib/format";
import type { SerpCrawl } from "../../lib/types";
import { Empty, Kpi, Modal, Panel, Pill, Progress, Spinner, useAction, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, type TabProps } from "./common";

const tone = (k: string) => (k === "owned" ? "good" : k === "other" ? undefined : k === "mention" ? "warn" : "good") as "good" | "warn" | undefined;

export default function SearchCrawl({ b }: TabProps) {
  const id = b.brand.id;
  const { can, config } = useSession();
  const { busy, run } = useAction();
  const [crawl, setCrawl] = useState<SerpCrawl | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [extra, setExtra] = useState("");
  const [asking, setAsking] = useState(false);
  const [qi, setQi] = useState(0);
  const [kind, setKind] = useState("all");

  const refresh = async () => {
    const r = await api.serpCrawl(id).catch(() => null);
    if (r) setCrawl(r.crawl);
    setLoaded(true);
  };
  useEffect(() => { void refresh(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const running = crawl?.status === "running";
  usePoll(running, refresh, 4000);

  if (!loaded) return <Spinner />;
  const results = crawl?.results ?? [];
  const cur = results[qi];
  const rows = (cur?.results ?? []).filter((r) => kind === "all" || (kind === "branded" ? r.kind !== "other" : r.kind === kind));

  return (
    <div className="stack-lg">
      <Panel title="Full Google search crawl" action={can("run_scans") && (
        <button className="btn primary" disabled={!!busy || running || !config?.webSearch} onClick={() => setAsking(true)}>
          {running ? <><Spinner /> Crawling Google…</> : <><Icon name="search" size={14} />{crawl ? "Re-crawl" : "Crawl Google"}</>}
        </button>
      )}>
        {!crawl ? <Empty title="No search crawl yet">Reads the top 100 Google results for every brand search ("{b.brand.name}", "{b.brand.name} reviews", the domain…) and classifies every result as your site, social, Web 2.0, directory, microsite, mention or other.</Empty> : (
          <div className="stack">
            {running && <><Progress active /><div className="hint">{results.length} of {crawl.queries.length} searches read</div></>}
            {crawl.status === "failed" && <div className="callout bad">{crawl.error || "The crawl stopped."}</div>}
            {crawl.summary && (
              <div className="kpis">
                <Kpi label="Searches" value={crawl.summary.queries} sub={`crawled ${timeAgo(crawl.finished_at ?? crawl.created_at)}`} />
                <Kpi label="Branded results" value={fmtInt(crawl.summary.brandedResults)} sub="in the top 100s" />
                <Kpi label="Branded top 10" value={fmtInt(crawl.summary.brandedTop10)} sub="first-page results you own" />
                <Kpi label="Links added" value={fmtInt(crawl.summary.linksAdded)} sub="to Live links" />
              </div>
            )}
          </div>
        )}
      </Panel>

      {results.length > 0 && (
        <Panel title="Results">
          <div className="subtabs">{results.map((r, i) => <button key={i} className={`chip ${qi === i ? "on" : ""}`} onClick={() => setQi(i)}>{r.query} <span className="faint">{r.ownedTop10}/10</span></button>)}</div>
          {cur && (
            <div className="stack">
              {cur.error && <div className="callout warn">{cur.error}</div>}
              <div className="row wrap muted" style={{ gap: 16, fontSize: 13 }}>
                <span>~{fmtInt(cur.total)} results</span><span>Branded in top 10: <b>{cur.ownedTop10}</b></span><span>Top 100: <b>{cur.ownedTop100}</b></span>
                <span>First branded: <b>{cur.firstOwned ? `#${cur.firstOwned}` : "—"}</b></span>{cur.knowledgePanel && <Pill tone="good">Knowledge panel</Pill>}
              </div>
              <div className="subtabs">{["all", "branded", "owned", "social", "web2", "directory", "microsite", "mention", "other"].map((k) => <button key={k} className={`chip ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>{k === "all" ? "All" : k === "branded" ? "All branded" : KIND_LABEL[k]}</button>)}</div>
              <div className="table-wrap" style={{ maxHeight: 520, overflow: "auto" }}>
                <table className="table compact">
                  <thead><tr><th className="num">#</th><th>Result</th><th>Type</th></tr></thead>
                  <tbody>{rows.map((r) => (
                    <tr key={r.rank + r.url}><td className="num">{r.rank}</td>
                      <td style={{ maxWidth: 560 }}><div className="truncate">{r.title || r.domain}</div><Ext url={r.url} max={80} /></td>
                      <td><Pill tone={tone(r.kind)}>{KIND_LABEL[r.kind] ?? r.kind}</Pill></td></tr>
                  ))}</tbody>
                </table>
              </div>
              {(cur.peopleAlsoAsk?.length || cur.related?.length) ? (
                <div className="grid cols-2">
                  <div><div className="label" style={{ marginBottom: 6 }}>People also ask</div>{(cur.peopleAlsoAsk ?? []).map((x) => <div key={x} className="hint" style={{ color: "var(--text-2)" }}>• {x}</div>)}</div>
                  <div><div className="label" style={{ marginBottom: 6 }}>Related searches</div>{(cur.related ?? []).map((x) => <div key={x} className="hint" style={{ color: "var(--text-2)" }}>• {x}</div>)}</div>
                </div>
              ) : null}
            </div>
          )}
        </Panel>
      )}

      {asking && (
        <Modal title={<>Crawl <span className="serif">Google</span></>} onClose={() => setAsking(false)} footer={<>
          <button className="btn ghost" onClick={() => setAsking(false)}>Cancel</button>
          <button className="btn primary" disabled={!!busy} onClick={() => run("go", async () => {
            const r = await api.startSerpCrawl(id, extra.split("\n").map((x) => x.trim()).filter(Boolean));
            setCrawl({ ...r.crawl, results: [], summary: null } as SerpCrawl);
            setAsking(false);
          }, "Search crawl started")}>{busy ? <Spinner /> : "Start"}</button>
        </>}>
          <p className="muted" style={{ marginTop: 0 }}>We'll search the brand name, the name in quotes, name + city, name + reviews and the domain. Add up to 5 more searches (one per line):</p>
          <textarea className="input" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder={`${b.brand.name} owner\n${b.brand.name} complaints`} />
        </Modal>
      )}
    </div>
  );
}
