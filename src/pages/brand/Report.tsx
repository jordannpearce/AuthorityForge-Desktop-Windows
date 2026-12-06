import { useEffect, useState } from "react";
import { api, download } from "../../lib/api";
import { useSession } from "../../lib/session";
import { fmtDate, timeAgo } from "../../lib/format";
import { openExternal } from "../../lib/secure";
import { Empty, Panel, Pill, Select, Spinner, Switch, useAction, useLoad, useToast } from "../../components/ui";
import { Icon } from "../../components/Icon";
import type { TabProps } from "./common";

export default function Report({ b }: TabProps) {
  const id = b.brand.id;
  const { can, config, isAdmin } = useSession();
  const toast = useToast();
  const { busy, run } = useAction();
  const shares = useLoad(() => api.shares(id), [id]);
  const [days, setDays] = useState("30");
  const [to, setTo] = useState("");
  const [msg, setMsg] = useState("");
  const [withLink, setWithLink] = useState(true);
  const canShare = can("share_reports");
  const secs = useLoad(() => api.reportSections(id), [id]);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  useEffect(() => { if (secs.data) setPick(Object.fromEntries(secs.data.sections.map((x) => [x.id, x.on]))); }, [secs.data]);
  const changed = !!secs.data && secs.data.sections.some((x) => pick[x.id] !== x.on);
  const canPick = can("manage_brands");
  const onCount = Object.values(pick).filter(Boolean).length;

  const copy = async (u: string) => {
    try {
      await navigator.clipboard.writeText(u);
      toast("Link copied");
    } catch {
      toast(u);
    }
  };

  return (
    <div className="stack-lg">
      <Panel title="Brand authority report">
        <div className="row wrap" style={{ justifyContent: "space-between", gap: 16 }}>
          <p className="muted" style={{ margin: 0, maxWidth: 560 }}>
            An in-depth PDF of the sections you pick below: the authority check, citations, Google rankings and AI answers, Local (Maps grids, AI Overview and AI Mode by location, progress), the site crawl and indexing, content and Authority Content findings, Studio posts, brand search, footprint, mentions, backlinks, live links and orders. Share links and emailed reports use the same choice.
          </p>
          <button className="btn primary" disabled={busy === "pdf"} onClick={() => run("pdf", () => download(`/v1/brands/${id}/report.pdf`, "report.pdf"))}>
            {busy === "pdf" ? <><Spinner /> Building…</> : <><Icon name="download" size={14} />Download PDF</>}
          </button>
        </div>
      </Panel>

      <Panel title="What's in the report" action={secs.data && <span className="hint">{secs.data.source === "brand" ? "Chosen for this brand" : "Using the default"} · {onCount} of {secs.data.sections.length} sections</span>}>
        {!secs.data ? <Spinner /> : (
          <div className="stack">
            <div className="rp-grid">
              {secs.data.sections.map((x) => (
                <label key={x.id} className={`rp-item${pick[x.id] ? " on" : ""}`}>
                  <input type="checkbox" checked={!!pick[x.id]} disabled={!canPick} onChange={(e) => setPick((p) => ({ ...p, [x.id]: e.target.checked }))} />
                  <span><b>{x.title}</b><span className="hint">{x.about}</span></span>
                </label>
              ))}
            </div>
            {canPick && (
              <div className="row wrap" style={{ gap: 8, justifyContent: "flex-end" }}>
                <button className="btn ghost sm" onClick={() => setPick(Object.fromEntries(secs.data!.sections.map((x) => [x.id, true])))}>Select all</button>
                {secs.data.source === "brand" && <button className="btn sm" disabled={!!busy} onClick={() => run("rs", async () => { await api.saveReportSections(id, { reset: true }); await secs.reload(); }, "Back to the default")}>Use the default</button>}
                {isAdmin && <button className="btn sm" disabled={!!busy || onCount === 0} title="The starting choice for every brand that hasn't picked its own" onClick={() => run("rd", async () => { await api.saveReportDefaults(pick); await secs.reload(); }, "Saved as the default for all reports")}>Make this the default for everyone</button>}
                <button className="btn primary sm" disabled={!!busy || !changed || onCount === 0} onClick={() => run("rsave", async () => { await api.saveReportSections(id, { sections: pick }); await secs.reload(); }, "Report sections saved")}>Save for this brand</button>
              </div>
            )}
          </div>
        )}
      </Panel>

      {canShare && (
        <div className="grid cols-2">
          <Panel title="Share a live link">
            <div className="stack">
              <p className="muted" style={{ margin: 0 }}>A private web page with the live report. Anyone with the link can view it until it expires or you revoke it.</p>
              <div className="row">
                <Select value={days} onChange={setDays} style={{ width: 160 }} options={[{ value: "7", label: "Expires in 7 days" }, { value: "30", label: "Expires in 30 days" }, { value: "90", label: "Expires in 90 days" }, { value: "0", label: "Never expires" }]} />
                <button className="btn primary" disabled={!!busy} onClick={() => run("share", async () => { const r = await api.createShare(id, Number(days)); await shares.reload(); await copy(r.share.url); })}><Icon name="share" size={14} />Create link</button>
              </div>
            </div>
          </Panel>
          <Panel title="Email the report">
            <div className="stack">
              {!config?.email && <div className="callout warn"><Icon name="alert" />Connect your Resend account under Settings → Email sending to email reports from your own address.</div>}
              <input className="input" placeholder="client@example.com, owner@example.com" value={to} onChange={(e) => setTo(e.target.value)} />
              <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 80 }} placeholder="Message (optional)" value={msg} onChange={(e) => setMsg(e.target.value)} />
              <div className="row between">
                <label className="row" style={{ gap: 8, fontSize: 13 }}><Switch on={withLink} onChange={setWithLink} label="Include live link" />Include a live link</label>
                <button className="btn primary" disabled={!!busy || !to.trim() || !config?.email} onClick={() => run("mail", async () => { const r = await api.emailReport(id, { to: [to], message: msg, link: withLink, days: Number(days) }); setTo(""); setMsg(""); await shares.reload(); return r; }, (r) => `Sent to ${r.sent} recipient${r.sent === 1 ? "" : "s"}`)}>
                  {busy === "mail" ? <Spinner /> : <Icon name="mail" size={14} />}Send</button>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {canShare && (
        <Panel title="Share links">
          {!shares.data?.shares.length ? <Empty title="No share links yet" /> : (
            <div className="table-wrap">
              <table className="table compact">
                <thead><tr><th>Link</th><th>Created</th><th>Expires</th><th className="num">Views</th><th>Status</th><th /></tr></thead>
                <tbody>{shares.data.shares.map((s) => {
                  const expired = s.expires_at && new Date(s.expires_at) < new Date();
                  const live = !s.revoked_at && !expired;
                  return (
                    <tr key={s.id}>
                      <td><span className="url">…/r/{s.token.slice(0, 10)}…</span></td>
                      <td>{fmtDate(s.created_at)}</td><td>{s.expires_at ? fmtDate(s.expires_at) : "Never"}</td>
                      <td className="num">{s.views}{s.last_viewed_at ? <div className="hint">{timeAgo(s.last_viewed_at)}</div> : null}</td>
                      <td>{live ? <Pill tone="good">Active</Pill> : <Pill tone="bad">{s.revoked_at ? "Revoked" : "Expired"}</Pill>}</td>
                      <td className="row" style={{ justifyContent: "flex-end" }}>
                        {live && <><button className="btn ghost sm" onClick={() => void copy(s.url)}><Icon name="copy" size={13} /></button>
                          <button className="btn ghost sm" onClick={() => void openExternal(s.url)}><Icon name="external" size={13} /></button>
                          <button className="btn ghost sm" onClick={() => run("rv", async () => { await api.revokeShare(id, s.id); await shares.reload(); }, "Link revoked")}>Revoke</button></>}
                      </td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
