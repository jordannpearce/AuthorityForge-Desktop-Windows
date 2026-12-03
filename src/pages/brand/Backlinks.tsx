import { useEffect, useState } from "react";
import { api, download } from "../../lib/api";
import { useSession } from "../../lib/session";
import { fmtInt, timeAgo } from "../../lib/format";
import type { BacklinkCheck } from "../../lib/types";
import { Empty, Kpi, Pager, Panel, Pill, Progress, Select, Spinner, Tabs, useAction, useLoad, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, type TabProps } from "./common";

const LIMIT = 100;

function TopMap({ title, m }: { title: string; m: Record<string, number> | undefined }) {
  const e = Object.entries(m ?? {}).sort((a, z) => z[1] - a[1]).slice(0, 8);
  if (!e.length) return null;
  const max = e[0][1] || 1;
  return (
    <div>
      <div className="label" style={{ marginBottom: 8 }}>{title}</div>
      {e.map(([k, v]) => (
        <div key={k} style={{ marginBottom: 6 }}>
          <div className="row between" style={{ fontSize: 12 }}><span className="truncate">{k || "—"}</span><span className="mono">{fmtInt(v)}</span></div>
          <div className="bar"><i style={{ width: `${(v / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

export default function Backlinks({ b }: TabProps) {
  const id = b.brand.id;
  const { can, config } = useSession();
  const { busy, run } = useAction();
  const [check, setCheck] = useState<BacklinkCheck | null>(b.backlinks);
  const [view, setView] = useState<"links" | "domains" | "anchors">("links");
  const [f, setF] = useState({ q: "", type: "", sort: "" });
  const [offset, setOffset] = useState(0);

  useEffect(() => setCheck(b.backlinks), [b.backlinks]);
  const running = check?.status === "running";
  usePoll(running, async () => { const r = await api.backlinks(id).catch(() => null); if (r) setCheck(r.check); }, 3000);

  const has = !!check && (check.status === "done" || check.progress > 0);
  const links = useLoad(() => (has && view === "links" ? api.backlinkRows(id, { ...f, limit: LIMIT, offset }) : Promise.resolve(null)), [id, view, f, offset, has, check?.status]);
  const domains = useLoad(() => (has && view === "domains" ? api.referringDomains(id, { q: f.q, limit: LIMIT, offset }) : Promise.resolve(null)), [id, view, f.q, offset, has, check?.status]);
  const s = check?.summary;
  const set = (k: keyof typeof f, v: string) => { setOffset(0); setF((x) => ({ ...x, [k]: v })); };

  return (
    <div className="stack-lg">
      <Panel title="Backlinks" action={can("run_scans") && (
        <div className="row">
          {has && <button className="btn sm" onClick={() => void download(`/v1/brands/${id}/backlinks.csv`, "backlinks.csv")}><Icon name="download" size={14} />CSV</button>}
          <button className="btn primary" disabled={!!busy || running || !b.brand.website || !config?.backlinks} onClick={() => run("bl", async () => setCheck((await api.startBacklinks(id)).check), "Backlink check started")}>
            {running ? <><Spinner /> Collecting…</> : <><Icon name="link" size={14} />{check ? "Refresh backlinks" : "Get all backlinks"}</>}
          </button>
        </div>
      )}>
        {!check ? <Empty title="No backlink data yet">{config?.backlinks ? "Pulls every backlink, referring domain and anchor pointing at the website." : "Backlink data isn't connected yet."}</Empty> : (
          <div className="stack">
            {running && <><Progress active /><div className="hint">{fmtInt(check.progress)} backlinks collected so far…</div></>}
            {check.status === "failed" && <div className="callout bad">{check.error || "The backlink check failed."}</div>}
            {s && (
              <>
                <div className="kpis">
                  <Kpi label="Domain rank" value={s.rank ?? "—"} sub={s.spamScore !== null ? `spam score ${s.spamScore}` : undefined} />
                  <Kpi label="Backlinks" value={fmtInt(s.backlinks)} sub={`${fmtInt(s.storedLinks)} stored${s.truncated ? " (capped)" : ""}`} />
                  <Kpi label="Referring domains" value={fmtInt(s.referringDomains)} sub={`${fmtInt(s.referringMainDomains)} main domains`} />
                  <Kpi label="Dofollow domains" value={s.dofollowDomains !== null ? fmtInt(s.dofollowDomains) : "—"} sub={`${fmtInt(s.nofollowDomains)} nofollow`} />
                  <Kpi label="IPs / subnets" value={`${fmtInt(s.referringIps)} / ${fmtInt(s.referringSubnets)}`} />
                  <Kpi label="Broken" value={fmtInt(s.brokenBacklinks)} sub={`${fmtInt(s.brokenPages)} broken pages · checked ${timeAgo(s.checkedAt)}`} />
                </div>
                <div className="grid cols-4" style={{ marginTop: 6 }}>
                  <TopMap title="Link types" m={s.linkTypes} />
                  <TopMap title="Attributes" m={s.linkAttributes} />
                  <TopMap title="TLDs" m={s.tlds} />
                  <TopMap title="Countries" m={s.countries} />
                </div>
              </>
            )}
          </div>
        )}
      </Panel>

      {has && (
        <Panel>
          <Tabs tabs={[{ id: "links", label: "All backlinks" }, { id: "domains", label: "Referring domains" }, { id: "anchors", label: "Anchors" }]} value={view} onChange={(v) => { setOffset(0); setView(v); }} />
          {view !== "anchors" && (
            <div className="toolbar">
              <input className="input" placeholder={view === "links" ? "Search URL or anchor" : "Search domain"} value={f.q} onChange={(e) => set("q", e.target.value)} />
              {view === "links" && <>
                <Select value={f.type} onChange={(v) => set("type", v)} options={[{ value: "", label: "All links" }, { value: "dofollow", label: "Dofollow" }, { value: "nofollow", label: "Nofollow" }, { value: "live", label: "Live" }, { value: "lost", label: "Lost" }, { value: "broken", label: "Broken" }]} />
                <Select value={f.sort} onChange={(v) => set("sort", v)} options={[{ value: "", label: "Strongest first" }, { value: "new", label: "Newest first" }, { value: "domain", label: "By domain" }]} />
              </>}
            </div>
          )}
          {view === "links" && (links.loading && !links.data ? <Spinner /> : (
            <>
              <div className="table-wrap">
                <table className="table compact">
                  <thead><tr><th>From</th><th>Anchor</th><th>To</th><th>Type</th><th className="num">DR</th><th>First seen</th></tr></thead>
                  <tbody>{(links.data?.items ?? []).map((l, i) => (
                    <tr key={i}>
                      <td style={{ maxWidth: 340 }}><div className="truncate" style={{ fontSize: 12 }}>{l.page_title}</div><Ext url={l.url_from} max={50} /></td>
                      <td className="truncate" style={{ maxWidth: 180 }}>{l.anchor || <span className="faint">(none)</span>}</td>
                      <td><span className="url">{l.url_to.replace(/^https?:\/\/[^/]+/, "") || "/"}</span></td>
                      <td>{l.is_lost ? <Pill tone="bad">Lost</Pill> : l.dofollow ? <Pill tone="good">Dofollow</Pill> : <Pill>Nofollow</Pill>}</td>
                      <td className="num">{l.domain_rank ?? "—"}</td>
                      <td className="faint">{l.first_seen?.slice(0, 10)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <Pager total={links.data?.total ?? 0} limit={LIMIT} offset={offset} onChange={setOffset} />
            </>
          ))}
          {view === "domains" && (domains.loading && !domains.data ? <Spinner /> : (
            <>
              <div className="table-wrap">
                <table className="table compact">
                  <thead><tr><th>Domain</th><th className="num">Rank</th><th className="num">Backlinks</th><th className="num">Dofollow</th><th>First seen</th></tr></thead>
                  <tbody>{(domains.data?.items ?? []).map((d) => (
                    <tr key={d.domain}><td><Ext url={`https://${d.domain}`}>{d.domain}</Ext></td><td className="num">{d.rank ?? "—"}</td><td className="num">{fmtInt(d.backlinks)}</td><td className="num">{fmtInt(d.dofollow)}</td><td className="faint">{d.first_seen?.slice(0, 10)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              <Pager total={domains.data?.total ?? 0} limit={LIMIT} offset={offset} onChange={setOffset} />
            </>
          ))}
          {view === "anchors" && (
            <div className="table-wrap">
              <table className="table compact">
                <thead><tr><th>Anchor</th><th className="num">Backlinks</th><th className="num">Domains</th></tr></thead>
                <tbody>{(s?.anchors ?? []).map((a) => <tr key={a.anchor}><td>{a.anchor || <span className="faint">(empty)</span>}</td><td className="num">{fmtInt(a.backlinks)}</td><td className="num">{fmtInt(a.referringDomains)}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
