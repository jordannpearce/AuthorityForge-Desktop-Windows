import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { openExternal } from "../lib/secure";
import { MODULES, type Brand, type Module, type Scan, type ScanResults } from "../lib/types";
import { cap, fmtDate, fmtInt, grade, host, PLATFORM_LABEL, shortUrl, SURFACE_LABEL, timeAgo } from "../lib/format";
import { insights } from "../lib/insights";
import { BrandForm } from "../components/BrandForm";
import {
  Bar, Empty, ErrorNote, Modal, PageLoader, Panel, Pill, ScoreRing, Spinner, Stat, Tabs, YesNo, useLoad, useToast,
} from "../components/ui";
import { Icon } from "../components/Icon";

type Tab = "overview" | Module | "history";

export default function BrandDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { canScan } = useSession();
  const brandQ = useLoad(() => api.brand(id), [id]);
  const scansQ = useLoad(() => api.brandScans(id), [id]);
  const [tab, setTab] = useState<Tab>("overview");
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [viewing, setViewing] = useState<Scan | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  const scans = scansQ.data ?? [];
  const latest = scans[0];
  const active = latest && (latest.status === "queued" || latest.status === "running") ? latest : null;
  const lastDone = viewing ?? scans.find((s) => s.status === "done" && s.results);

  // Poll the running scan.
  const poll = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!active) return;
    poll.current = window.setInterval(async () => {
      try {
        const s = await api.scan(active.id);
        scansQ.setData((xs) => (xs ? xs.map((x) => (x.id === s.id ? s : x)) : xs));
        if (s.status === "done" || s.status === "failed") {
          window.clearInterval(poll.current);
          if (s.status === "done") {
            toast(`Scan complete — authority score ${s.score}`);
            brandQ.reload();
          } else toast(s.error || "Scan failed.", "bad");
        }
      } catch {
        /* transient; keep polling */
      }
    }, 2000);
    return () => window.clearInterval(poll.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  const start = useCallback(async (mods: Module[]) => {
    setPicking(false);
    try {
      const s = await api.startScan(id, mods);
      setViewing(null);
      scansQ.setData((xs) => [s, ...(xs ?? [])]);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't start the scan.", "bad");
    }
  }, [id, scansQ, toast]);

  async function remove() {
    setConfirmDel(false);
    try {
      await api.deleteBrand(id);
      nav("/brands");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't delete.", "bad");
    }
  }

  if (brandQ.loading && !brandQ.data) return <PageLoader />;
  if (brandQ.error || !brandQ.data) return <div className="page"><ErrorNote text={brandQ.error ?? "Brand not found."} onRetry={brandQ.reload} /></div>;
  const b = brandQ.data;
  const r = lastDone?.results;

  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "footprint", label: "Footprint" },
    { id: "maps", label: "Maps" },
    { id: "ai", label: "AI visibility" },
    { id: "backlinks", label: "Backlinks" },
    { id: "index", label: "Indexing" },
    { id: "history", label: `History${scans.length ? ` · ${scans.length}` : ""}` },
  ];

  return (
    <div className="page">
      <button className="btn ghost sm" style={{ marginBottom: 14 }} onClick={() => nav("/brands")}><Icon name="arrowLeft" size={14} />Brands</button>

      <div className="panel" style={{ marginBottom: 20, padding: 24 }}>
        <div className="row" style={{ gap: 24, alignItems: "center" }}>
          <ScoreRing score={lastDone?.score ?? b.latestScore} size={124} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="label">{b.category || "Brand"}</div>
            <h1 className="truncate" style={{ marginTop: 4 }}>{b.name}</h1>
            <div className="row wrap muted" style={{ marginTop: 8, gap: 16, fontSize: 13 }}>
              {b.website && <a onClick={() => openExternal(b.website)} style={{ cursor: "pointer" }}><Icon name="globe" size={14} /> {host(b.website)}</a>}
              {(b.city || b.address) && <span><Icon name="map" size={14} /> {[b.address, b.city, b.region].filter(Boolean).join(", ")}</span>}
              {b.phone && <span className="mono">{b.phone}</span>}
            </div>
            <div className="faint" style={{ fontSize: 12, marginTop: 8 }}>
              {lastDone ? `Report from ${fmtDate(lastDone.finishedAt ?? lastDone.createdAt)}${viewing ? " (historical)" : ""}` : "No reports yet"}
              {viewing && <> · <a style={{ cursor: "pointer" }} onClick={() => setViewing(null)}>back to latest</a></>}
            </div>
          </div>
          <div className="stack" style={{ alignItems: "flex-end" }}>
            <button className="btn primary" disabled={!canScan || !!active} onClick={() => setPicking(true)}
              title={canScan ? "" : "Your plan can view reports but not run scans"}>
              {active ? <><Spinner /> Scanning…</> : <><Icon name="play" size={14} />Run scan</>}
            </button>
            <div className="row">
              {r && <button className="btn sm" onClick={() => window.print()}>Export PDF</button>}
              <button className="btn sm" onClick={() => setEditing(true)}><Icon name="edit" size={14} />Edit</button>
              {canScan && <button className="btn sm danger" title="Delete brand" onClick={() => setConfirmDel(true)}><Icon name="trash" size={14} /></button>}
            </div>
          </div>
        </div>
        {active && (
          <div style={{ marginTop: 20 }}>
            <div className="row between" style={{ marginBottom: 8, fontSize: 12 }}>
              <span className="muted">{active.status === "queued" ? "Queued…" : "Checking search, maps and AI surfaces…"}</span>
              <span className="mono faint">{active.progress}%</span>
            </div>
            <div className={`progress-strip ${active.progress < 5 ? "indeterminate" : ""}`}><i style={{ width: `${active.progress}%` }} /></div>
          </div>
        )}
      </div>

      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === "history" ? (
        <History scans={scans} onOpen={(s) => { setViewing(s.id === scans.find((x) => x.status === "done")?.id ? null : s); setTab("overview"); }} />
      ) : !r ? (
        <div className="panel">
          <Empty title={active ? "Your first report is on its way" : "No report yet"}
            action={!active && canScan && <button className="btn primary" onClick={() => setPicking(true)}>Run the first scan</button>}>
            {active ? "This usually takes a minute or two." : canScan ? "Run a scan to see this brand's authority across search, maps and AI." : "Reports for this brand will appear here once a scan is run."}
          </Empty>
        </div>
      ) : (
        <Report tab={tab as Exclude<Tab, "history">} brand={b} r={r} onTab={setTab} />
      )}

      {picking && <ScanPicker onClose={() => setPicking(false)} onStart={start} hasWebsite={!!b.website} />}
      {confirmDel && (
        <Modal title="Delete brand?" onClose={() => setConfirmDel(false)}
          footer={<><button className="btn ghost" onClick={() => setConfirmDel(false)}>Cancel</button>
            <button className="btn danger" onClick={remove}><Icon name="trash" size={14} />Delete permanently</button></>}>
          <p className="muted" style={{ margin: 0 }}>This deletes <b style={{ color: "var(--text)" }}>{b.name}</b> and all of its reports. It can't be undone.</p>
        </Modal>
      )}
      {editing && <BrandForm brand={b} onClose={() => setEditing(false)} onSaved={(nb) => { brandQ.setData(nb); setEditing(false); toast("Brand saved"); }} />}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ScanPicker({ onClose, onStart, hasWebsite }: { onClose: () => void; onStart: (m: Module[]) => void; hasWebsite: boolean }) {
  const [sel, setSel] = useState<Module[]>(MODULES.map((m) => m.id));
  const toggle = (m: Module) => setSel((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]));
  return (
    <Modal title={<>Run a <span className="serif">scan</span></>} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!sel.length} onClick={() => onStart(sel)}><Icon name="play" size={14} />Start scan</button></>}>
      <div className="stack">
        {MODULES.map((m) => (
          <label key={m.id} className="panel raised row" style={{ padding: 14, cursor: "pointer" }}>
            <input type="checkbox" checked={sel.includes(m.id)} onChange={() => toggle(m.id)} style={{ accentColor: "#d4ff4f", width: 16, height: 16 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600 }}>{m.label}</div>
              <div className="faint" style={{ fontSize: 12 }}>{m.hint}</div>
            </div>
            {m.id === "backlinks" && !hasWebsite && <Pill tone="warn">Needs website</Pill>}
          </label>
        ))}
      </div>
    </Modal>
  );
}

function History({ scans, onOpen }: { scans: Scan[]; onOpen: (s: Scan) => void }) {
  if (!scans.length) return <div className="panel"><Empty title="No scans yet" /></div>;
  return (
    <Panel>
      <table className="table">
        <thead><tr><th>Date</th><th>Checks</th><th>Status</th><th style={{ textAlign: "right" }}>Score</th></tr></thead>
        <tbody>
          {scans.map((s) => (
            <tr key={s.id} className={s.status === "done" ? "click" : ""} onClick={async () => {
              if (s.status !== "done") return;
              onOpen(s.results ? s : await api.scan(s.id));
            }}>
              <td>{fmtDate(s.createdAt)} <span className="faint">· {timeAgo(s.createdAt)}</span></td>
              <td className="muted">{s.modules.map((m) => MODULES.find((x) => x.id === m)?.label ?? m).join(", ")}</td>
              <td>{s.status === "done" ? <Pill tone="good">Done</Pill> : s.status === "failed" ? <Pill tone="bad">Failed</Pill> : <Pill>{cap(s.status)}</Pill>}</td>
              <td className="mono" style={{ textAlign: "right", fontWeight: 600 }}>{s.score ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

// ---------------------------------------------------------------------------

function ModuleError({ r, m }: { r: ScanResults; m: Module }) {
  const e = r.errors?.[m];
  if (e) return <div className="callout warn"><Icon name="alert" /><div>{e}</div></div>;
  return <div className="panel"><Empty title="Not included in this scan">Run a new scan with this check selected.</Empty></div>;
}

function Report({ tab, brand, r, onTab }: { tab: Exclude<Tab, "history">; brand: Brand; r: ScanResults; onTab: (t: Tab) => void }) {
  switch (tab) {
    case "overview": return <Overview brand={brand} r={r} onTab={onTab} />;
    case "footprint": return r.footprint ? <Footprint r={r} /> : <ModuleError r={r} m="footprint" />;
    case "maps": return r.maps ? <Maps r={r} /> : <ModuleError r={r} m="maps" />;
    case "ai": return r.ai ? <AI r={r} /> : <ModuleError r={r} m="ai" />;
    case "backlinks": return r.backlinks ? <Backlinks r={r} /> : <ModuleError r={r} m="backlinks" />;
    case "index": return r.index ? <Indexing r={r} /> : <ModuleError r={r} m="index" />;
  }
}

function Overview({ brand, r, onTab }: { brand: Brand; r: ScanResults; onTab: (t: Tab) => void }) {
  const bd = r.breakdown;
  const tips = useMemo(() => insights(brand, r), [brand, r]);
  const rows: { id: Module; label: string; v?: number; ran: boolean }[] = [
    { id: "footprint", label: "Brand footprint", v: bd?.footprint, ran: !!r.footprint },
    { id: "maps", label: "Maps presence", v: bd?.maps, ran: !!r.maps },
    { id: "ai", label: "AI visibility", v: bd?.ai, ran: !!r.ai },
    { id: "backlinks", label: "Backlinks", v: bd?.backlinks, ran: !!r.backlinks },
    { id: "index", label: "Indexing", v: bd?.index, ran: !!r.index && r.index.checked > 0 },
  ];
  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.3fr)", gap: 16 }}>
      <Panel title="Score breakdown">
        <div className="stack" style={{ gap: 16 }}>
          {rows.map((x) => (
            <div key={x.id} style={{ cursor: "pointer" }} onClick={() => onTab(x.id)}>
              <div className="row between" style={{ marginBottom: 6 }}>
                <span>{x.label}</span>
                <span className="mono" style={{ fontWeight: 600 }}>{x.ran ? x.v : <span className="faint">—</span>}</span>
              </div>
              {x.ran ? <Bar value={x.v ?? 0} /> : <div className="faint" style={{ fontSize: 12 }}>{r.errors?.[x.id] ?? "Not checked"}</div>}
            </div>
          ))}
        </div>
      </Panel>
      <Panel title={<h3>What to do <span className="serif" style={{ fontSize: 17 }}>next</span></h3>}>
        {tips.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nothing urgent. Keep building branded properties and reviews.</p> : (
          <div className="stack">
            {tips.slice(0, 7).map((t, i) => (
              <div key={i} className={`callout ${t.tone}`}>
                <Icon name={t.tone === "good" ? "check" : "alert"} />
                <div><b>{t.title}</b><div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{t.detail}</div></div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

function ExtLink({ url, children }: { url: string; children?: ReactNode }) {
  return <a style={{ cursor: "pointer" }} onClick={() => openExternal(url)} title={url}>{children ?? shortUrl(url)} <Icon name="external" size={12} /></a>;
}

function Footprint({ r }: { r: ScanResults }) {
  const f = r.footprint!;
  const groups = ["owned", "social", "web2", "citation", "press"] as const;
  const names: Record<string, string> = { owned: "Owned", social: "Social profiles", web2: "Web 2.0 properties", citation: "Citations & directories", press: "Press" };
  return (
    <div className="stack-lg">
      <div className="grid cols-4">
        <Stat label="Website rank" value={f.ownedRank ? `#${f.ownedRank}` : "—"} sub="for the brand search" />
        <Stat label="Brand-controlled" value={`${f.brandSerpOwned}/10`} sub="first-page results" />
        <Stat label="Web 2.0s" value={f.web2Count} />
        <Stat label="Citations" value={f.citationCount} />
      </div>
      <Panel title="Social profiles">
        <div className="row wrap">
          {[...(f.socialsFound ?? []).map((s) => [s, true] as const), ...(f.socialsMissing ?? []).map((s) => [s, false] as const)].map(([s, ok]) => (
            <span key={s} className={`chip ${ok ? "on" : ""}`}><Icon name={ok ? "check" : "x"} size={12} />{PLATFORM_LABEL[s] ?? s}</span>
          ))}
        </div>
      </Panel>
      <Panel title={<div><h3>Brand search results</h3><div className="faint mono" style={{ fontSize: 12 }}>{f.query} · ~{fmtInt(f.totalResults)} results</div></div>}>
        {groups.map((g) => {
          const items = f.properties.filter((p) => p.kind === g);
          if (!items.length) return null;
          return (
            <div key={g} style={{ marginBottom: 18 }}>
              <div className="label" style={{ marginBottom: 6 }}>{names[g]} · {items.length}</div>
              <div className="list">
                {items.map((p) => (
                  <div key={p.url} className="list-item">
                    <span className="mono faint" style={{ width: 34 }}>#{p.position}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="truncate">{p.title || p.url}</div>
                      <div className="truncate" style={{ fontSize: 12 }}><ExtLink url={p.url} /></div>
                    </div>
                    <Pill>{p.platform}</Pill>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        {f.properties.length === 0 && <p className="muted">No branded properties were found on the brand search.</p>}
      </Panel>
    </div>
  );
}

function Maps({ r }: { r: ScanResults }) {
  const m = r.maps!;
  const l = m.listing;
  return (
    <div className="stack-lg">
      <div className="grid cols-4">
        <Stat label="Maps rank" value={m.found ? `#${m.rank}` : "Not found"} sub={m.query} />
        <Stat label="Rating" value={l ? `★ ${l.rating.toFixed(1)}` : "—"} />
        <Stat label="Reviews" value={l ? fmtInt(l.reviews) : "—"} />
        <Stat label="NAP match" value={`${Object.values(m.napMatch).filter(Boolean).length}/4`} sub="name · address · phone · site" />
      </div>
      {l && (
        <Panel title="Listing">
          <div className="grid cols-2">
            <div className="stack" style={{ gap: 6 }}>
              <b style={{ fontSize: 16 }}>{l.name}</b>
              <span className="muted">{l.category}</span>
              <span>{l.address}</span>
              <span className="mono">{l.phone}</span>
              {l.website && <ExtLink url={l.website} />}
            </div>
            <table className="table">
              <tbody>
                {(["name", "address", "phone", "website"] as const).map((k) => (
                  <tr key={k}><td className="muted">{cap(k)} matches brand record</td><td style={{ textAlign: "right" }}><YesNo ok={m.napMatch[k]} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <Panel title="Who else shows up">
        {m.competitors.length === 0 ? <p className="muted" style={{ margin: 0 }}>No other listings returned.</p> : (
          <table className="table">
            <thead><tr><th>#</th><th>Business</th><th>Category</th><th style={{ textAlign: "right" }}>Rating</th><th style={{ textAlign: "right" }}>Reviews</th></tr></thead>
            <tbody>
              {m.competitors.map((c) => (
                <tr key={`${c.position}-${c.name}`}>
                  <td className="mono faint">{c.position}</td>
                  <td>{c.name}</td>
                  <td className="muted">{c.category}</td>
                  <td className="mono" style={{ textAlign: "right" }}>{c.rating ? c.rating.toFixed(1) : "—"}</td>
                  <td className="mono" style={{ textAlign: "right" }}>{fmtInt(c.reviews)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}

function AI({ r }: { r: ScanResults }) {
  const a = r.ai!;
  const bySurface = ["ai_overview", "ai_mode", "gemini"].map((s) => {
    const cs = a.checks.filter((c) => c.surface === s && !c.error);
    return { s, n: cs.length, m: cs.filter((c) => c.mentioned).length };
  });
  return (
    <div className="stack-lg">
      <div className="grid cols-4">
        <Stat label="Mention rate" value={`${a.mentionRate}%`} sub="answers naming the brand" />
        <Stat label="Citation rate" value={`${a.citationRate}%`} sub="answers citing the website" />
        <Stat label="AI mentions" value={fmtInt(a.llmMentions)} sub="tracked across AI answers" />
        <Stat label="Checks" value={a.checks.filter((c) => !c.error).length} sub={`of ${a.checks.length} completed`} />
      </div>
      <div className="grid cols-3">
        {bySurface.map((x) => (
          <Panel key={x.s} title={SURFACE_LABEL[x.s]} action={<Pill tone={x.n ? grade(x.m / x.n * 100) : undefined}>{x.n ? `${x.m}/${x.n}` : "n/a"}</Pill>}>
            <Bar value={x.n ? (x.m / x.n) * 100 : 0} />
          </Panel>
        ))}
      </div>
      <Panel title="Answers">
        <div className="stack">
          {a.checks.map((c, i) => (
            <div key={i} className="panel raised" style={{ padding: 16 }}>
              <div className="row between" style={{ marginBottom: 8 }}>
                <div className="row"><Pill>{SURFACE_LABEL[c.surface]}</Pill><span style={{ fontWeight: 600 }}>{c.prompt}</span></div>
                {c.error ? <Pill tone="warn">Unavailable</Pill> : <div className="row"><YesNo ok={c.mentioned} yes="Mentioned" no="Not mentioned" />{c.cited && <Pill tone="good">Cited</Pill>}</div>}
              </div>
              {c.error ? <div className="faint" style={{ fontSize: 13 }}>{c.error}</div> : (
                <>
                  {c.excerpt && <p className="muted selectable" style={{ margin: "0 0 8px", fontSize: 13 }}>{c.excerpt}</p>}
                  {c.citations.length > 0 && (
                    <div className="row wrap" style={{ gap: 6 }}>
                      {c.citations.slice(0, 8).map((u) => <span key={u} className="chip" style={{ cursor: "pointer" }} onClick={() => openExternal(u)}>{host(u)}</span>)}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function Backlinks({ r }: { r: ScanResults }) {
  const b = r.backlinks!;
  return (
    <div className="stack-lg">
      <div className="grid cols-4">
        <Stat label="Referring domains" value={fmtInt(b.referringDomains)} />
        <Stat label="Backlinks" value={fmtInt(b.backlinks)} />
        <Stat label="Domain rank" value={fmtInt(b.domainRank)} sub="0 – 1,000" />
        <Stat label="Spam score" value={<span className={b.spamScore > 30 ? "bad" : ""}>{b.spamScore}</span>} sub="lower is better" />
      </div>
      <Panel title={`Strongest links to ${b.domain}`}>
        {b.top.length === 0 ? <p className="muted" style={{ margin: 0 }}>No backlinks found yet.</p> : (
          <table className="table">
            <thead><tr><th>From</th><th>Anchor</th><th>Type</th><th>First seen</th></tr></thead>
            <tbody>
              {b.top.map((l, i) => (
                <tr key={i}>
                  <td style={{ maxWidth: 380 }} className="truncate"><ExtLink url={l.from} /></td>
                  <td className="muted truncate" style={{ maxWidth: 200 }}>{l.anchor || "—"}</td>
                  <td>{l.dofollow ? <Pill tone="good">Follow</Pill> : <Pill>Nofollow</Pill>}</td>
                  <td className="faint">{l.firstSeen ? fmtDate(l.firstSeen) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}

function Indexing({ r }: { r: ScanResults }) {
  const ix = r.index!;
  const [filter, setFilter] = useState<"all" | "no">("all");
  const urls = ix.urls.filter((u) => filter === "all" || (!u.indexed && !u.error));
  return (
    <div className="stack-lg">
      <div className="grid cols-3">
        <Stat label="Index rate" value={`${ix.rate}%`} />
        <Stat label="Indexed" value={fmtInt(ix.indexed)} />
        <Stat label="Not indexed" value={<span className={ix.checked - ix.indexed ? "bad" : ""}>{fmtInt(ix.checked - ix.indexed)}</span>} />
      </div>
      <Panel title="URLs checked" action={
        <div className="segmented">
          <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>All</button>
          <button className={filter === "no" ? "on" : ""} onClick={() => setFilter("no")}>Not indexed</button>
        </div>}>
        {urls.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nothing to show.</p> : (
          <table className="table">
            <thead><tr><th>URL</th><th>Type</th><th style={{ textAlign: "right" }}>Google index</th></tr></thead>
            <tbody>
              {urls.map((u, i) => (
                <tr key={i}>
                  <td className="truncate" style={{ maxWidth: 520 }}><ExtLink url={u.url} /></td>
                  <td><Pill>{u.kind || "link"}</Pill></td>
                  <td style={{ textAlign: "right" }}>{u.error ? <Pill tone="warn">Unchecked</Pill> : <YesNo ok={u.indexed} yes="Indexed" no="Not indexed" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
