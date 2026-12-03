import { useState } from "react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { timeAgo } from "../../lib/format";
import { Empty, Kpi, Panel, Spinner, useAction, useLoad } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext } from "./common";

const ORDER = ["social_post", "community", "forum", "review", "news", "blog", "web", "social_profile"];

/** Indexed social posts, communities, forums, reviews and articles that mention the brand. */
export default function MentionsPanel({ brandId }: { brandId: number }) {
  const { can, config } = useSession();
  const { data, setData } = useLoad(() => api.mentions(brandId), [brandId]);
  const { busy, run } = useAction();
  const [kind, setKind] = useState("all");
  const scan = data?.scan;
  const kinds = data?.kinds ?? {};
  const action = can("run_checks") && config?.webSearch !== false && (
    <button className="btn sm" disabled={!!busy} onClick={() => run("m", async () => { const r = await api.scanMentions(brandId); setData(r); }, "Mentions updated")}>
      {busy === "m" ? <><Spinner /> Searching Google…</> : <><Icon name="refresh" size={13} />{scan ? "Rescan" : "Scan mentions"}</>}
    </button>
  );
  if (!scan) {
    return (
      <Panel title="Mentions across Google" action={action}>
        <Empty title="Not scanned yet">Finds indexed social posts, Reddit / Quora / Nextdoor threads, forums, review sites and articles that mention the brand. Runs automatically with each authority check.</Empty>
      </Panel>
    );
  }
  const sm = scan.summary;
  const items = scan.items.filter((m) => kind === "all" || m.kind === kind);
  const present = ORDER.filter((k) => scan.items.some((m) => m.kind === k));
  return (
    <Panel title={`Mentions across Google · ${sm.total}`} action={<div className="row">{data?.createdAt && <span className="hint">{timeAgo(data.createdAt)}</span>}{action}</div>}>
      <div className="stack">
        <div className="grid" style={{ gridTemplateColumns: "repeat(5, minmax(0,1fr))", gap: 10 }}>
          <Kpi label="Social posts" value={sm.socialPosts} sub="indexed" />
          <Kpi label="Communities & Q&A" value={sm.communities} sub="Reddit, Quora, Nextdoor, groups" />
          <Kpi label="Forums" value={sm.forums} />
          <Kpi label="Review sites" value={sm.reviews} />
          <Kpi label="News, blogs & other" value={sm.web} />
        </div>
        <p className="hint" style={{ margin: 0 }}>Everything here came from Google's results, so every page listed is indexed. Your own website is left out.</p>
        <div className="subtabs" style={{ margin: 0 }}>
          <button className={`chip ${kind === "all" ? "on" : ""}`} onClick={() => setKind("all")}>All</button>
          {present.map((k) => <button key={k} className={`chip ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>{kinds[k] ?? k} · {scan.items.filter((m) => m.kind === k).length}</button>)}
        </div>
        {items.length === 0 ? <div className="hint">Nothing in this group.</div> : (
          <div className="list" style={{ maxHeight: 520, overflow: "auto" }}>
            {items.map((m) => (
              <div key={m.url} className="list-item" style={{ alignItems: "flex-start" }}>
                <span className="chip" style={{ flex: "none" }}>{m.platform}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="truncate"><b>{m.title || m.url}</b></div>
                  <Ext url={m.url} max={80} />
                  {m.snippet && <div className="hint" style={{ marginTop: 2 }}>{m.snippet}</div>}
                </div>
                <div className="row" style={{ gap: 4, flex: "none" }}>
                  {m.localMatch && <span className="chip on" title="Mentions your city">Local</span>}
                  {m.byPhone && <span className="chip" title="Found by your phone number">Phone</span>}
                </div>
              </div>
            ))}
          </div>
        )}
        {scan.failed > 0 && <div className="hint">{scan.failed} of {scan.queries.length} searches failed — rescan later for a complete picture.</div>}
      </div>
    </Panel>
  );
}
