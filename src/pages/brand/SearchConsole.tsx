import { useEffect, useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { openExternal } from "../../lib/secure";
import { timeAgo } from "../../lib/format";
import type { GscInspection } from "../../lib/types";
import { Panel, Pill, Select, Spinner, Tri, useAction, useLoad } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext } from "./common";

/** Small "how this was checked" tag for an Indexed cell. */
export function IndexCell({ indexed, source, detail, match, url }: { indexed: boolean | null | undefined; source?: string; detail?: GscInspection | null; match?: string; url?: string }) {
  let title = source === "gsc" && detail
    ? `Search Console: ${detail.coverageState || detail.verdict}${detail.lastCrawlTime ? ` · last crawled ${timeAgo(detail.lastCrawlTime)}` : ""}`
    : source === "search" ? "Checked with a Google search" : "";
  const norm = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "").toLowerCase();
  if (indexed && match && url && norm(match) !== norm(url)) title += `${title ? " · " : ""}Indexed as ${match}`;
  return (
    <span title={title} className="row" style={{ gap: 6, display: "inline-flex" }}>
      <Tri v={indexed} />
      {indexed !== null && indexed !== undefined && source && <span className="faint mono" style={{ fontSize: 10 }}>{source === "gsc" ? "GSC" : "site:"}</span>}
    </span>
  );
}

/** Search Console details for one URL. */
export function InspectionDetail({ d }: { d: GscInspection }) {
  const rows: [string, ReactNode][] = [
    ["Coverage", d.coverageState || "—"], ["Verdict", d.verdict],
    ["Last crawl", d.lastCrawlTime ? `${new Date(d.lastCrawlTime).toLocaleString()} (${timeAgo(d.lastCrawlTime)})` : "Never"],
    ["Crawled as", d.crawledAs?.replace(/_/g, " ").toLowerCase() || "—"],
    ["Page fetch", d.pageFetchState?.replace(/_/g, " ").toLowerCase() || "—"],
    ["Indexing allowed", d.indexingState?.replace(/_/g, " ").toLowerCase() || "—"],
    ["robots.txt", d.robotsTxtState?.toLowerCase() || "—"],
    ["Google's canonical", d.googleCanonical ? <Ext url={d.googleCanonical} max={60} /> : "—"],
    ["Your canonical", d.userCanonical ? <Ext url={d.userCanonical} max={60} /> : "—"],
  ];
  const mismatch = d.googleCanonical && d.userCanonical && d.googleCanonical !== d.userCanonical;
  return (
    <div>
      <div className="label" style={{ marginBottom: 6 }}>Search Console</div>
      {rows.map(([k, v]) => <div key={k} className="row" style={{ fontSize: 12, padding: "2px 0", gap: 10 }}><span className="faint" style={{ width: 130, flex: "none" }}>{k}</span><span className="selectable" style={{ minWidth: 0 }}>{v}</span></div>)}
      {mismatch && <div className="hint warn" style={{ marginTop: 4 }}>Google picked a different canonical than the page declares.</div>}
      {d.link && <button className="btn sm" style={{ marginTop: 8 }} onClick={() => void openExternal(d.link!)}><Icon name="external" size={12} />Open in Search Console</button>}
    </div>
  );
}

/** Per-brand Search Console connection (Site crawl tab). */
export default function SearchConsolePanel({ brandId }: { brandId: number }) {
  const { config, can } = useSession();
  const { busy, run } = useAction();
  const conns = useLoad(() => api.googleConnections(), []);
  const st = useLoad(() => api.brandGsc(brandId), [brandId]);
  const [conn, setConn] = useState("");
  const [prop, setProp] = useState("");
  const [sites, setSites] = useState<{ siteUrl: string }[] | null>(null);
  const [sitesErr, setSitesErr] = useState("");
  const [editing, setEditing] = useState(false);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => { if (st.data) { setConn(st.data.connection); setProp(st.data.property); } }, [st.data]);
  useEffect(() => {
    if (!conn || !editing) return;
    setSites(null);
    setSitesErr("");
    api.brandGsc(brandId, conn).then((r) => { setSites(r.sites ?? []); setSitesErr(r.sitesError ?? ""); if (!prop && r.suggested) setProp(r.suggested); }).catch((e) => setSitesErr(String(e.message ?? e)));
  }, [conn, editing]); // eslint-disable-line react-hooks/exhaustive-deps

  // After sending the user to Google, poll for the new connection.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(async () => {
      const before = conns.data?.connections.length ?? 0;
      const r = await api.googleConnections().catch(() => null);
      if (r && r.connections.length > before) {
        conns.setData(r);
        setWaiting(false);
        await st.reload();
        setEditing(true);
        setConn(String(r.connections[r.connections.length - 1].id));
      }
    }, 3000);
    const stop = setTimeout(() => setWaiting(false), 5 * 60_000);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!config?.searchConsole) return null;
  const data = st.data;
  const connected = !!(data?.property && data.connection);
  const list = conns.data?.connections ?? [];
  const sa = conns.data?.serviceAccount;
  const connOptions = [{ value: "", label: "Choose a Google connection" }, ...list.map((c) => ({ value: String(c.id), label: `${c.email || "Google account"}${c.owner && list.some((x) => x.owner !== c.owner) ? ` (${c.owner})` : ""}` })),
    ...(sa ? [{ value: "sa", label: `Service account · ${sa}` }] : [])];

  const connect = () => run("connect", async () => { const r = await api.googleConnect(brandId); await openExternal(r.url); setWaiting(true); });

  return (
    <Panel title="Google Search Console" action={connected && !editing && can("manage_brands") ? <button className="btn sm" onClick={() => setEditing(true)}>Change</button> : null}>
      {st.loading && !data ? <Spinner /> : (
        <div className="stack">
          {connected && !editing ? (
            <>
              <div className="row wrap" style={{ gap: 10 }}>
                <Pill tone="good" dot>Connected</Pill>
                <span className="mono" style={{ fontSize: 13 }}>{data!.property}</span>
                <span className="hint">{data!.connection === "sa" ? `service account ${sa}` : list.find((c) => String(c.id) === data!.connection)?.email}</span>
              </div>
              <div className="hint">Your own pages are checked with Search Console's URL Inspection ({data!.usedToday.toLocaleString()} of {data!.dailyCap.toLocaleString()} inspections used today). Backlinks, citations and other sites use a Google site: search.</div>
              {data!.error && <div className="callout warn"><Icon name="alert" />{data!.error} — falling back to site: search until it's fixed.</div>}
            </>
          ) : (
            <>
              <p className="muted" style={{ margin: 0 }}>Connect Search Console to get Google's official index status for this brand's pages — coverage state, last crawl and Google's chosen canonical. Without it, pages are checked with a site: search.</p>
              <div className="row wrap">
                {conns.data?.oauth && <button className="btn primary" disabled={!!busy || waiting} onClick={connect}>{waiting ? <><Spinner /> Waiting for Google sign-in…</> : <><Icon name="link" size={14} />Connect a Google account</>}</button>}
                {(list.length > 0 || sa) && <Select value={conn} onChange={(v) => { setConn(v); setProp(""); setEditing(true); }} options={connOptions} style={{ width: 300 }} />}
              </div>
              {waiting && <div className="hint">Finish signing in in your browser, then come back — this updates automatically.</div>}
              {sa && <div className="hint">Or add <span className="code selectable">{sa}</span> as a user (Restricted is enough) on the property in Search Console, then pick “Service account”.</div>}
              {conn && (
                <div className="row wrap">
                  {sites === null && !sitesErr ? <Spinner /> : sitesErr ? <div className="callout bad">{sitesErr}</div> : sites!.length === 0 ? <div className="hint">This connection has no verified Search Console properties.</div> : (
                    <Select value={prop} onChange={setProp} style={{ width: 360 }} options={[{ value: "", label: "Choose the property" }, ...sites!.map((x) => ({ value: x.siteUrl, label: x.siteUrl }))]} />
                  )}
                  <button className="btn primary" disabled={!!busy || !prop} onClick={() => run("save", async () => { const r = await api.saveBrandGsc(brandId, conn, prop); await st.reload(); setEditing(false); return r; }, (r) => r.test ? `Connected — home page is ${r.test.indexed ? "indexed" : "not indexed"} (${r.test.inspection.coverageState || r.test.inspection.verdict})` : "Saved")}>
                    {busy === "save" ? <Spinner /> : "Save & test"}
                  </button>
                  {connected && <button className="btn ghost" onClick={() => setEditing(false)}>Cancel</button>}
                </div>
              )}
              {connected && editing && <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => run("off", async () => { await api.saveBrandGsc(brandId, "", ""); await st.reload(); setEditing(false); }, "Search Console disconnected for this brand")}>Stop using Search Console for this brand</button>}
            </>
          )}
        </div>
      )}
    </Panel>
  );
}
