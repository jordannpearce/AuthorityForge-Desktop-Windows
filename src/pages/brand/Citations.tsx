import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { cap, fmtDate, pct, timeAgo } from "../../lib/format";
import type { Scan } from "../../lib/types";
import { Empty, Kpi, Modal, Panel, Pill, Progress, Spinner, Tri, useAction, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, type TabProps } from "./common";

const ORDER_TONE: Record<string, "good" | "warn" | "bad" | undefined> = { live: "good", submitted: "warn", failed: "bad", cancelled: "bad" };

export default function Citations({ b, reload }: TabProps) {
  const { can, config } = useSession();
  const { busy, run } = useAction();
  const [scan, setScan] = useState<Scan | null>(b.scan);
  const [ordering, setOrdering] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [filter, setFilter] = useState<"all" | "found" | "missing" | "inaccurate">("all");
  const id = b.brand.id;

  useEffect(() => setScan(b.scan), [b.scan]);
  const running = scan?.status === "running";
  usePoll(running, async () => {
    const r = await api.scan(id).catch(() => null);
    if (r?.scan) {
      setScan(r.scan);
      if (r.scan.status !== "running") void reload();
    }
  }, 5000);

  const res = scan?.result;
  const dirs = (res?.directories ?? []).filter((d) =>
    filter === "all" ? true : filter === "found" ? d.status === "found" || !!d.listingUrl : filter === "missing" ? d.status !== "found" && !d.listingUrl : d.accurate === false);
  const scanReady = !!(b.brand.street && b.brand.city && b.brand.phone);

  return (
    <div className="stack-lg">
      <Panel title="Directory scan" action={
        <div className="row">
          {can("index_checks") && res && <button className="btn sm" disabled={!!busy} onClick={() => run("pull", async () => { const r = await api.pullLinks(id); await reload(); return r; }, (r) => `${r.added} citation links added to Live links`)}>
            {busy === "pull" ? <Spinner /> : <Icon name="link" size={14} />}Pull citation links</button>}
          {can("run_scans") && config?.citations && <button className="btn primary sm" disabled={!!busy || running || !scanReady} title={scanReady ? "" : "Needs street, city and phone"}
            onClick={() => run("scan", async () => { const r = await api.startScan(id); setScan(r.scan); }, "Scan started")}>
            {running ? <><Spinner /> Scanning…</> : <><Icon name="play" size={13} />{scan ? "Re-scan" : "Scan directories"}</>}</button>}
        </div>
      }>
        {!scan ? (
          <Empty title="No directory scan yet">
            {config?.citations ? (scanReady ? "Scan 50+ directories to see where the business is listed and whether the details match." : "Add the street, city and phone to this brand to scan directories.") : "Directory scans aren't connected yet."}
          </Empty>
        ) : (
          <div className="stack">
            {running && <Progress active />}
            {res && (
              <div className="kpis">
                <Kpi label="Listed" value={`${res.found}/${res.total}`} sub={`${pct(res.found, res.total)}% coverage`} />
                <Kpi label="Accurate" value={res.accurate ?? "—"} sub="name, address & phone match" />
                <Kpi label="Missing" value={Math.max(0, res.total - res.found)} sub="directories to add" />
                <Kpi label="Scanned" value={timeAgo(scan.updated_at)} sub={cap(scan.status)} />
              </div>
            )}
            {res && res.directories.length > 0 && (
              <>
                <div className="subtabs">
                  {(["all", "found", "missing", "inaccurate"] as const).map((f) => <button key={f} className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>{cap(f)}</button>)}
                </div>
                <div className="table-wrap">
                  <table className="table compact">
                    <thead><tr><th>Directory</th><th>Status</th><th>Accurate</th><th>Listing</th><th>Live</th><th>Indexed</th></tr></thead>
                    <tbody>
                      {dirs.map((d) => (
                        <tr key={d.name}>
                          <td><b>{d.name}</b></td>
                          <td>{d.status === "found" || d.listingUrl ? <Pill tone="good" dot>Listed</Pill> : <Pill tone="bad" dot>Missing</Pill>}</td>
                          <td><Tri v={d.accurate} /></td>
                          <td>{d.listingUrl ? <Ext url={d.listingUrl} max={42} /> : <span className="faint">—</span>}</td>
                          <td><Tri v={d.link?.live} yes="Live" no="Dead" /></td>
                          <td><Tri v={d.link?.indexed} yes="Indexed" no="Not indexed" /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </Panel>

      <Panel title="Citation orders" action={
        <div className="row">
          {b.orders.length > 0 && <button className="btn sm" disabled={!!busy} onClick={() => run("sync", async () => { const r = await api.syncCitations(id); await reload(); return r; }, (r) => `${r.sync.live} of ${r.sync.total} listings live`)}>
            {busy === "sync" ? <Spinner /> : <Icon name="refresh" size={14} />}Check status</button>}
          {can("order_services") && <button className="btn primary sm" onClick={() => setOrdering(true)}><Icon name="plus" size={14} />Order citations</button>}
        </div>
      }>
        {b.orders.length === 0 ? <p className="muted" style={{ margin: 0 }}>No citation orders yet.</p> : (
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Package</th><th>Status</th><th className="num">Live</th><th>Ordered</th><th>Submitted</th><th>Notes</th></tr></thead>
              <tbody>
                {b.orders.map((o) => (
                  <tr key={o.id}>
                    <td><b>{config?.citationPackages[o.package] ?? o.package}</b></td>
                    <td><Pill tone={ORDER_TONE[o.status]}>{cap(o.status)}</Pill></td>
                    <td className="num">{o.live_count ?? "—"}{o.site_count ? ` / ${o.site_count}` : ""}</td>
                    <td>{fmtDate(o.created_at)}</td>
                    <td>{o.submitted_at ? fmtDate(o.submitted_at) : "—"}</td>
                    <td className="muted" style={{ fontSize: 12 }}>{o.notes || o.error || ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {b.listings.length > 0 && (
          <>
            <div className="label" style={{ margin: "18px 0 8px" }}>Published listings ({b.listings.filter((l) => l.live).length} live of {b.listings.length})</div>
            <div className="table-wrap" style={{ maxHeight: 360, overflow: "auto" }}>
              <table className="table compact">
                <thead><tr><th>Site</th><th>Status</th><th>Listing</th><th>Updated</th></tr></thead>
                <tbody>
                  {b.listings.map((l) => (
                    <tr key={l.site}>
                      <td><b>{l.site}</b></td>
                      <td>{l.live ? <Pill tone="good" dot>Live</Pill> : l.action_required ? <Pill tone="bad">Action needed</Pill> : <Pill tone="warn">{cap(l.status || "pending")}</Pill>}</td>
                      <td>{l.url ? <Ext url={l.url} max={40} /> : <span className="faint">—</span>}</td>
                      <td className="faint">{timeAgo(l.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>

      <Panel title="Branded properties" action={can("order_services") && <button className="btn primary sm" onClick={() => setRequesting(true)}><Icon name="plus" size={14} />Request a property</button>}>
        {b.properties.length === 0 ? <p className="muted" style={{ margin: 0 }}>Microsites, profile pages, FAQ hubs and service-area pages we build and link to your brand.</p> : (
          <div className="list">
            {b.properties.map((p) => (
              <div key={p.id} className="list-item">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{config?.propertyKinds[p.kind] ?? p.kind}</b>
                  <div className="hint">{p.url ? <Ext url={p.url} /> : p.notes || `Requested ${fmtDate(p.created_at)}`}</div>
                </div>
                <Pill tone={p.status === "live" ? "good" : p.status === "cancelled" ? "bad" : "warn"}>{cap(p.status)}</Pill>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {ordering && <OrderModal brandId={id} onClose={() => setOrdering(false)} onDone={() => { setOrdering(false); void reload(); }} />}
      {requesting && <PropertyModal brandId={id} onClose={() => setRequesting(false)} onDone={() => { setRequesting(false); void reload(); }} />}
    </div>
  );
}

function OrderModal({ brandId, onClose, onDone }: { brandId: number; onClose: () => void; onDone: () => void }) {
  const { config } = useSession();
  const { busy, run } = useAction();
  const [pkg, setPkg] = useState("core");
  const [catText, setCatText] = useState("");
  const [cats, setCats] = useState<{ id: number; name: string }[]>([]);
  const [cat, setCat] = useState<{ id: number; name: string } | null>(null);
  const [notes, setNotes] = useState("");
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (catText.trim().length < 2 || cat?.name === catText) return;
    const t = setTimeout(() => api.listingCategories(catText).then((r) => setCats(r.categories)).catch(() => setCats([])), 300);
    return () => clearTimeout(t);
  }, [catText, cat]);

  return (
    <Modal title={<>Order <span className="serif">citations</span></>} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>{note ? "Close" : "Cancel"}</button>
      {!note && <button className="btn primary" disabled={!!busy} onClick={() => run("order", async () => {
        const r = await api.orderCitations(brandId, { package: pkg, subCategoryId: cat?.id, notes });
        if (r.note) setNote(r.note); else onDone();
      })}>{busy ? <Spinner /> : "Place order"}</button>}
    </>}>
      {note ? <div className="callout good"><Icon name="check" />{note}</div> : (
        <div className="stack-lg">
          <div className="grid cols-3">
            {Object.entries(config?.citationPackages ?? { core: "Core 40", growth: "Growth 80", max: "Max network" }).map(([k, label]) => (
              <button key={k} className={`panel ${pkg === k ? "raised" : ""}`} style={{ cursor: "pointer", textAlign: "left", borderColor: pkg === k ? "var(--accent-ink)" : undefined }} onClick={() => setPkg(k)}>
                <b>{label}</b>
              </button>
            ))}
          </div>
          <label className="field" style={{ position: "relative" }}>
            <span>Business category</span>
            <input className="input" value={catText} placeholder="Start typing, e.g. Plumber" onChange={(e) => { setCatText(e.target.value); setCat(null); }} />
            {cats.length > 0 && !cat && (
              <div className="dropdown">{cats.map((c) => <div key={c.id} className="opt" onMouseDown={() => { setCat(c); setCatText(c.name); setCats([]); }}>{c.name}</div>)}</div>
            )}
          </label>
          <label className="field"><span>Notes for our team (optional)</span>
            <textarea className="input" style={{ fontFamily: "var(--font-sans)" }} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>
      )}
    </Modal>
  );
}

function PropertyModal({ brandId, onClose, onDone }: { brandId: number; onClose: () => void; onDone: () => void }) {
  const { config } = useSession();
  const { busy, run } = useAction();
  const kinds = Object.entries(config?.propertyKinds ?? {});
  const [kind, setKind] = useState(kinds[0]?.[0] ?? "microsite");
  const [notes, setNotes] = useState("");
  return (
    <Modal title={<>Request a <span className="serif">property</span></>} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy} onClick={() => run("req", async () => { await api.requestProperty(brandId, kind, notes); onDone(); }, "Request sent")}>{busy ? <Spinner /> : "Send request"}</button>
    </>}>
      <div className="stack-lg">
        <div className="grid cols-2">
          {kinds.map(([k, label]) => (
            <button key={k} className="panel" style={{ cursor: "pointer", textAlign: "left", borderColor: kind === k ? "var(--accent-ink)" : undefined }} onClick={() => setKind(k)}><b>{label}</b></button>
          ))}
        </div>
        <label className="field"><span>Notes (optional)</span>
          <textarea className="input" style={{ fontFamily: "var(--font-sans)" }} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>
    </Modal>
  );
}
