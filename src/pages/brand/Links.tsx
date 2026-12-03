import { useMemo, useState } from "react";
import { api, download } from "../../lib/api";
import { useSession } from "../../lib/session";
import { cap, timeAgo } from "../../lib/format";
import { Empty, ErrorNote, Modal, PageLoader, Panel, Pill, Spinner, Tri, useAction, useLoad } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, type TabProps } from "./common";
import { IndexCell } from "./SearchConsole";

export default function Links({ b }: TabProps) {
  const id = b.brand.id;
  const { can, config, isAdmin } = useSession();
  const { busy, run } = useAction();
  const [group, setGroup] = useState("");
  const [q, setQ] = useState("");
  const [state, setState] = useState("all");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [adding, setAdding] = useState(false);
  const { data, setData, error, loading, reload } = useLoad(() => api.links(id), [id]);

  const groupSources = useMemo(() => {
    // mirror of the server's link groups
    return { citations: ["citation", "directory", "google"], backlinks: ["backlink"], properties: ["social", "web2", "microsite", "property", "sameas"], other: ["mention", "website", "manual", "page"] } as Record<string, string[]>;
  }, []);
  const rows = (data?.links ?? []).filter((l) =>
    (!group || groupSources[group]?.includes(l.source)) &&
    (!q || `${l.url} ${l.label}`.toLowerCase().includes(q.toLowerCase())) &&
    (state === "all" || (state === "live" ? l.live === true : state === "dead" ? l.live === false : state === "indexed" ? l.indexed === true : state === "notindexed" ? l.indexed === false : l.indexed === null)));

  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data) return null;
  const toggle = (lid: number) => setSel((s) => { const n = new Set(s); if (n.has(lid)) n.delete(lid); else n.add(lid); return n; });
  const all = rows.length > 0 && rows.every((r) => sel.has(r.id));

  return (
    <div className="stack-lg">
      <div className="kpis">
        {data.groups.map((g) => (
          <button key={g.key} className="kpi" style={{ textAlign: "left", cursor: "pointer", borderColor: group === g.key ? "var(--accent-ink)" : undefined }} onClick={() => setGroup(group === g.key ? "" : g.key)}>
            <div className="label">{g.label}</div><div className="v">{g.total}</div>
            <div className="s">{g.live} live · {g.indexed} indexed{g.submitted ? ` · ${g.submitted} submitted` : ""}</div>
          </button>
        ))}
      </div>

      <Panel title={`Live links (${data.total})`} action={
        <div className="row">
          <button className="btn sm" disabled={!!busy} onClick={() => run("sync", async () => { const r = await api.syncLinks(id, true); setData(r); return r; }, (r) => `${r.collected} links collected · ${r.checked} checked`)}>{busy === "sync" ? <Spinner /> : <Icon name="refresh" size={14} />}Collect & check</button>
          {can("index_checks") && <button className="btn sm" disabled={!!busy || !config?.webSearch} onClick={() => run("idx", async () => { const r = await api.indexCheckLinks(id, [...sel], sel.size > 0); await reload(); return r; }, (r) => `${r.indexed} of ${r.checked} indexed`)}>{busy === "idx" ? <Spinner /> : <Icon name="search" size={14} />}Check indexing{sel.size ? ` (${sel.size})` : ""}</button>}
          {isAdmin && config?.indexer && sel.size > 0 && <button className="btn sm" disabled={!!busy} onClick={() => run("sub", async () => { const r = await api.admin.indexBrand(id, { ids: [...sel] }); setSel(new Set()); await reload(); return r; }, (r) => r.sent ? `Submitted ${r.batch.url_count} links` : r.error || "Queued")}><Icon name="send" size={14} />Submit for indexing</button>}
          <button className="btn sm" onClick={() => void download(`/v1/brands/${id}/links.txt${group ? `?group=${group}` : ""}`, "links.txt")}><Icon name="download" size={14} />.txt</button>
          <button className="btn primary sm" onClick={() => setAdding(true)}><Icon name="plus" size={14} />Add links</button>
        </div>
      }>
        <div className="hint" style={{ marginBottom: 12 }}>
          Every URL found that points to or represents the brand — directory citations, backlinks, social & Web 2.0 profiles, branded properties, your own pages and links you add.
          <b> Live</b> means the URL loads right now (checked by visiting it). <b>Indexed</b> means Google has it in its index — Search Console for your own site when connected, a Google site: search for everything else. A link can be live but not indexed.
        </div>
        <div className="toolbar">
          <input className="input" placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="subtabs" style={{ margin: 0 }}>{[["all", "All"], ["live", "Live"], ["dead", "Dead"], ["indexed", "Indexed"], ["notindexed", "Not indexed"], ["unchecked", "Index unchecked"]].map(([k, l]) => <button key={k} className={`chip ${state === k ? "on" : ""}`} onClick={() => setState(k)}>{l}</button>)}</div>
        </div>
        {rows.length === 0 ? <Empty title="No links here">Run an authority check, directory scan, footprint scan or backlink check — every URL that proves the brand exists lands here.</Empty> : (
          <div className="table-wrap" style={{ maxHeight: 640, overflow: "auto" }}>
            <table className="table compact">
              <thead><tr><th><input type="checkbox" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} /></th><th>URL</th><th>Source</th><th>Live</th><th>Indexed</th><th>Indexing</th><th>Checked</th><th /></tr></thead>
              <tbody>{rows.map((l) => (
                <tr key={l.id}>
                  <td><input type="checkbox" checked={sel.has(l.id)} onChange={() => toggle(l.id)} /></td>
                  <td style={{ maxWidth: 420 }}>{l.label && <div className="truncate" style={{ fontSize: 12 }}>{l.label}</div>}<Ext url={l.url} max={60} /></td>
                  <td className="muted">{config?.linkSources[l.source] ?? l.source}</td>
                  <td><Tri v={l.live} yes={`${l.http_status ?? "Live"}`} no={l.http_status ? `${l.http_status}` : "Dead"} /></td>
                  <td><IndexCell indexed={l.indexed} source={l.index_source} detail={l.index_detail} match={l.index_match} url={l.url} /></td>
                  <td>{l.index_status === "not_submitted" ? <span className="faint">—</span> : <Pill tone={l.index_status === "submitted" ? "good" : l.index_status === "failed" ? "bad" : "warn"}>{cap(l.index_status.replace("_", " "))}</Pill>}</td>
                  <td className="faint">{l.checked_at ? timeAgo(l.checked_at) : "—"}</td>
                  <td><button className="btn ghost sm" title="Remove" onClick={() => run("del", async () => { await api.deleteLink(id, l.id); await reload(); })}><Icon name="trash" size={13} /></button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>

      {adding && <AddLinks brandId={id} onClose={() => setAdding(false)} onDone={() => { setAdding(false); void reload(); }} />}
    </div>
  );
}

function AddLinks({ brandId, onClose, onDone }: { brandId: number; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [text, setText] = useState("");
  const [label, setLabel] = useState("");
  const urls = text.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
  return (
    <Modal title={<>Add <span className="serif">links</span></>} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy || !urls.length} onClick={() => run("add", async () => { const r = await api.addLinks(brandId, urls, label); onDone(); return r; }, (r) => `${r.added} links added`)}>{busy ? <Spinner /> : `Add ${urls.length || ""}`}</button>
    </>}>
      <div className="stack">
        <textarea className="input" style={{ minHeight: 180 }} placeholder="One URL per line (up to 500)" value={text} onChange={(e) => setText(e.target.value)} />
        <input className="input" placeholder="Label (optional)" value={label} onChange={(e) => setLabel(e.target.value)} />
      </div>
    </Modal>
  );
}
