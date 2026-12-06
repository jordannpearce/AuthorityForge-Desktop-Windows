import { useCallback, useEffect, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { timeAgo } from "../../lib/format";
import type { LocalPlace, LocalPoint, LocalScan } from "../../lib/types";
import { Empty, Kpi, Panel, Pill, Progress, Select, Spinner, Switch, Tabs, useAction, useLoad, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, type TabProps } from "./common";

const SIZES = [3, 5, 7, 9];
const MI = 1.609344;
const SPACING_MI = [0.25, 0.5, 1, 2, 3, 5, 10];
const SPACING_KM = [0.5, 1, 1.5, 2, 3, 5, 10, 15];

function rankColor(r: number | null | undefined, done = true) {
  if (!done) return "#5b6477";
  if (r == null) return "#e5484d";
  if (r <= 3) return "#2fbf71";
  if (r <= 10) return "#f5a524";
  return "#f76b15";
}

/** Grid offsets (km) → points, same layout as the server (row 0 = north). */
function previewGrid(lat: number, lng: number, size: number, km: number) {
  const half = (size - 1) / 2; const dLat = km / 110.574; const dLng = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  const out: { lat: number; lng: number }[] = [];
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) out.push({ lat: lat + (half - r) * dLat, lng: lng + (c - half) * dLng });
  return out;
}

function GridMap({ center, size, km, points, focus, onCenter, editable }: {
  center: { lat: number; lng: number } | null; size: number; km: number; points: LocalPoint[] | null; focus: string | null;
  onCenter: (c: { lat: number; lng: number }) => void; editable: boolean;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const cb = useRef(onCenter); cb.current = onCenter;
  const edit = useRef(editable); edit.current = editable;
  const fit = useRef<L.LatLngBounds | null>(null);

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: true }).setView(center ? [center.lat, center.lng] : [39.5, -98.35], center ? 13 : 4);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => { if (edit.current) cb.current({ lat: e.latlng.lat, lng: e.latlng.lng }); });
    map.current = m;
    const ro = new ResizeObserver(() => { m.invalidateSize(); if (fit.current) m.fitBounds(fit.current, { animate: false, maxZoom: 16 }); });
    ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sig = points ? points.map((p) => `${p.done ? 1 : 0}${p.rank ?? "x"}`).join("") : "";
  useEffect(() => {
    const m = map.current, g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    if (!center) return;
    const pts = points ?? previewGrid(center.lat, center.lng, size, km).map((p, i) => ({ ...p, row: Math.floor(i / size), col: i % size, rank: null, top: [], done: false } as LocalPoint));
    const bounds = L.latLngBounds([]);
    pts.forEach((p) => {
      bounds.extend([p.lat, p.lng]);
      let r: number | null = p.rank; let label = "";
      if (focus && points) { const t = p.top.find((x) => (x.placeId || x.name) === focus); r = t ? t.rank : null; label = t ? String(t.rank) : "–"; }
      else label = !points ? "" : !p.done ? "…" : p.error ? "!" : p.rank == null ? "20+" : String(p.rank);
      const bg = !points ? "transparent" : focus ? (r == null ? "#3a4050" : rankColor(r)) : p.error ? "#5b6477" : rankColor(p.rank, p.done);
      const icon = L.divIcon({ className: "", iconSize: [34, 34], iconAnchor: [17, 17],
        html: `<div class="lg-pin${!points ? " preview" : ""}${label.length > 2 ? " sm" : ""}" style="background:${bg}">${label}</div>` });
      const mk = L.marker([p.lat, p.lng], { icon, keyboard: false }).addTo(g);
      if (points && p.done) {
        const tops = p.top.slice(0, 3).map((t) => `<div class="lg-tip-row${t.ours ? " ours" : ""}"><b>${t.rank}.</b> ${escapeHtml(t.name)}</div>`).join("");
        mk.bindTooltip(`<div class="lg-tip"><div class="lg-tip-h">${p.error ? "Couldn't check" : p.rank == null ? "Not in the top 20" : `You rank #${p.rank}`}</div>${tops || ""}</div>`, { direction: "top", offset: [0, -14] });
      }
    });
    L.circleMarker([center.lat, center.lng], { radius: 5, color: "#d4ff4f", weight: 2, fillColor: "#0b1000", fillOpacity: 1 }).addTo(g);
    if (bounds.isValid()) { fit.current = bounds.pad(0.15); m.invalidateSize(); m.fitBounds(fit.current, { animate: false, maxZoom: 16 }); }
  }, [center?.lat, center?.lng, size, km, sig, focus]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="lg-map" />;
}

function escapeHtml(s: string) { return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)); }

export default function Local({ b }: TabProps) {
  const { can, config } = useSession();
  const { busy, run } = useAction();
  const id = b.brand.id;
  const info = useLoad(() => api.local(id), [id]);
  const kw = useLoad(() => api.visibility(id).catch(() => null), [id]);
  const us = (b.brand.country_iso || "US").toUpperCase() === "US";
  const [keyword, setKeyword] = useState("");
  const [size, setSize] = useState(5);
  const [spacing, setSpacing] = useState(us ? 1 : 1.5); // miles in the US, km elsewhere
  const [searchPage, setSearchPage] = useState(true);
  const [custom, setCustom] = useState<{ lat: number; lng: number } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [scan, setScan] = useState<LocalScan | null>(null);
  const [tab, setTab] = useState<"competitors" | "search" | "history">("competitors");
  const [focus, setFocus] = useState<string | null>(null);

  const scans = info.data?.scans ?? [];
  const ready = info.data?.ready ?? config?.local ?? { grid: false, search: false };
  const km = us ? spacing * MI : spacing;

  useEffect(() => { if (!sel && scans.length) setSel(scans[0].id); }, [scans.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(async (sid: number) => { const r = await api.localScan(id, sid); setScan(r.scan); }, [id]);
  useEffect(() => { setFocus(null); if (sel) void load(sel); else setScan(null); }, [sel, load]);
  const running = scan?.status === "running";
  usePoll(running, async () => { if (sel) { await load(sel); } }, 2500);
  useEffect(() => { if (scan && scan.status !== "running") void info.reload(); }, [scan?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const viewing = !!scan && !custom;
  const center = custom ?? (scan ? { lat: scan.center_lat, lng: scan.center_lng } : info.data?.center ?? null);
  const mapSize = viewing ? scan!.grid_size : size;
  const mapKm = viewing ? scan!.spacing_km : km;
  const sum = scan?.summary;
  const srch = scan?.search;
  const keywords = (kw.data?.queries ?? []).filter((q) => q.kind === "serp").map((q) => q.text);

  const start = () => run("start", async () => {
    const c = custom ?? info.data?.center ?? null;
    const r = await api.startLocalScan(id, { keyword: keyword.trim(), size, spacingKm: Math.round(km * 1000) / 1000, lat: c?.lat, lng: c?.lng, search: searchPage });
    setCustom(null); setSel(r.scan.id); setScan(r.scan); await info.reload();
  }, "Local scan started");

  const rerun = (s: LocalScan) => { setKeyword(s.keyword); setSize(s.grid_size); setSpacing(us ? Math.round((s.spacing_km / MI) * 100) / 100 : s.spacing_km); setCustom({ lat: s.center_lat, lng: s.center_lng }); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const spacingOpts = (us ? SPACING_MI : SPACING_KM).map((v) => ({ value: String(v), label: `${v} ${us ? "mi" : "km"} apart` }));
  if (!SPACING_MI.includes(spacing) && !SPACING_KM.includes(spacing)) spacingOpts.push({ value: String(spacing), label: `${spacing} ${us ? "mi" : "km"} apart` });
  const competitors = sum?.competitors ?? [];
  const focusName = focus ? competitors.find((c) => (c.placeId || c.name) === focus)?.name : null;

  return (
    <div className="stack-lg">
      <Panel title="Local: Google Maps grid" action={scan && <span className="hint">{scan.keyword} · {scan.grid_size}×{scan.grid_size} · {timeAgo(scan.created_at)}</span>}>
        <div className="stack">
          {!ready.grid && <div className="callout warn"><Icon name="alert" />Google Maps checks aren't connected yet.</div>}
          {can("run_scans") && ready.grid && (
            <div className="grid" style={{ gridTemplateColumns: "1.6fr 0.8fr 1fr auto", gap: 10, alignItems: "end" }}>
              <label className="field"><span>Keyword people search on Maps</span>
                <input className="input" list="local-kw" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder={b.brand.category ? `${b.brand.category.toLowerCase()} near me` : "plumber near me"}
                  onKeyDown={(e) => { if (e.key === "Enter" && keyword.trim()) start(); }} />
                <datalist id="local-kw">{keywords.map((k) => <option key={k} value={k} />)}</datalist>
              </label>
              <label className="field"><span>Grid</span>
                <Select value={String(size)} onChange={(v) => { setSize(Number(v)); if (scan) setCustom(center); }} options={SIZES.map((n) => ({ value: String(n), label: `${n} × ${n} (${n * n} points)` }))} />
              </label>
              <label className="field"><span>Spacing</span>
                <Select value={String(spacing)} onChange={(v) => { setSpacing(Number(v)); if (scan) setCustom(center); }} options={spacingOpts} />
              </label>
              <button className="btn primary" disabled={!!busy || running || !keyword.trim() || !center} onClick={start}>
                {busy === "start" ? <><Spinner /> Starting…</> : <><Icon name="map" size={14} />Run local scan</>}
              </button>
            </div>
          )}
          {can("run_scans") && ready.grid && (
            <div className="row between wrap" style={{ gap: 10 }}>
              <span className="hint">
                {custom ? <>Centre set on the map ({custom.lat.toFixed(4)}, {custom.lng.toFixed(4)}). <button className="link-btn" onClick={() => setCustom(null)}>Reset</button></>
                  : info.data?.center ? <>Centred on the business {info.data.center.source === "listing" ? "map pin" : "city"}. Click the map to move the centre.</>
                    : <>No address on file. Click the map to set the centre.</>}
                {" "}{size * size} Maps checks{searchPage && ready.search ? " + the Google results page" : ""}.
              </span>
              {ready.search && <span className="row" style={{ gap: 8 }}><Switch on={searchPage} onChange={setSearchPage} label="Also check AI Overview & Google search" /><span className="hint">Also check AI Overview &amp; Google search</span></span>}
            </div>
          )}

          <div className="lg-wrap">
            <GridMap center={center} size={mapSize} km={mapKm} points={viewing ? scan!.points ?? null : null} focus={viewing ? focus : null}
              onCenter={(c) => setCustom(c)} editable={can("run_scans") && !running} />
            <div className="lg-legend">
              {focusName ? <span className="chip on">Showing {focusName} <button className="link-btn" onClick={() => setFocus(null)}>× back to you</button></span> : <>
                <span><i style={{ background: "#2fbf71" }} />1–3</span><span><i style={{ background: "#f5a524" }} />4–10</span>
                <span><i style={{ background: "#f76b15" }} />11–20</span><span><i style={{ background: "#e5484d" }} />20+</span></>}
            </div>
          </div>

          {running && scan && <div className="stack" style={{ gap: 6 }}><Progress value={scan.total ? scan.progress / scan.total : undefined} active /><span className="hint">Checking Google Maps from {scan.progress} of {scan.total} points…</span></div>}
          {scan?.status === "failed" && <div className="callout bad"><Icon name="alert" />{scan.error || "The scan failed."}</div>}
          {!scan && scans.length === 0 && <Empty title="No local scans yet">Pick a keyword and run a scan. It searches Google Maps from every point on the grid, shows where the business ranks, and who beats it there.</Empty>}

          {sum && (
            <div className="kpis">
              <Kpi label="Top 3 (map pack)" value={`${Math.round(sum.share)}%`} sub={`${sum.top3} of ${sum.checked} points`} />
              <Kpi label="Average rank" value={sum.avgRank != null ? sum.avgRank.toFixed(1) : "—"} sub={`found at ${sum.found}/${sum.checked} points`} />
              <Kpi label="ARP (20+ counted as 21)" value={sum.arp ? sum.arp.toFixed(1) : "—"} />
              <Kpi label="At the centre" value={sum.centerRank != null ? `#${sum.centerRank}` : "20+"} />
              {sum.ours && <Kpi label="Rating" value={sum.ours.rating != null ? `${sum.ours.rating.toFixed(1)}★` : "—"} sub={sum.ours.reviews != null ? `${sum.ours.reviews} reviews` : undefined} />}
            </div>
          )}
          {sum && sum.insights.length > 0 && (
            <div className="lg-insights">
              {sum.insights.map((x, i) => (
                <div key={i} className={`callout ${x.tone}`}><Icon name={x.tone === "good" ? "check" : "alert"} /><div><b>{x.title}</b><div className="muted">{x.detail}</div></div></div>
              ))}
            </div>
          )}
        </div>
      </Panel>

      {(sum || scans.length > 0) && (
        <Panel title={<Tabs tabs={[{ id: "competitors", label: `Map competitors${competitors.length ? ` · ${competitors.length}` : ""}` }, { id: "search", label: "AI Overview & Google search" }, { id: "history", label: `History · ${scans.length}` }]} value={tab} onChange={setTab} />}>
          {tab === "competitors" && (!sum ? <Empty title="Run a scan to see competitors" /> : (
            <div className="stack">
              {sum.topCategories.length > 0 && <div className="row wrap" style={{ gap: 6 }}><span className="hint">Map pack categories:</span>{sum.topCategories.slice(0, 5).map((c) => <span key={c.name} className="chip">{c.name} · {c.count}</span>)}</div>}
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Business</th><th>Category</th><th>Rating</th><th>Top-3 share</th><th>Avg rank</th><th>Seen at</th><th /></tr></thead>
                  <tbody>
                    {competitors.map((c: LocalPlace) => {
                      const key = c.placeId || c.name;
                      return (
                        <tr key={key} className={c.ours ? "lg-ours" : undefined}>
                          <td><b>{c.name}</b>{c.ours && <Pill tone="good">You</Pill>}{c.claimed === false && <Pill tone="warn">Unclaimed</Pill>}
                            <div className="hint">{c.domain ? <Ext url={c.url || `https://${c.domain}`} max={34} /> : "No website"}{c.address ? ` · ${c.address}` : ""}</div></td>
                          <td>{c.category || "—"}{c.categories?.length ? <div className="hint">+{c.categories.length} more</div> : null}</td>
                          <td>{c.rating != null ? `${c.rating.toFixed(1)}★` : "—"}<div className="hint">{c.reviews != null ? `${c.reviews.toLocaleString()} reviews` : ""}</div></td>
                          <td style={{ minWidth: 120 }}><div className="bar"><i style={{ width: `${c.share}%` }} /></div><span className="hint">{Math.round(c.share)}% · {c.top3} pts</span></td>
                          <td>{c.avgRank != null ? c.avgRank.toFixed(1) : "—"}<div className="hint">best #{c.bestRank}</div></td>
                          <td>{c.appearances}/{sum.checked}</td>
                          <td><button className={`btn sm${focus === key ? " primary" : ""}`} title="Show where this business is in the top 3" onClick={() => setFocus(focus === key ? null : key)}><Icon name="map" size={12} />Map</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {tab === "search" && (!srch?.checked ? <Empty title="Not checked">{scan ? "This scan didn't include the Google results page." : "Run a scan first."}</Empty> : srch.error ? <div className="callout warn">{srch.error}</div> : (
            <div className="grid cols-2" style={{ gap: 16, alignItems: "start" }}>
              <div className="stack">
                <div className="row between"><b>Google AI Overview</b>
                  {!srch.aio.present ? <Pill>Not shown</Pill> : srch.aio.cited ? <Pill tone="good">Cited{srch.aio.position ? ` #${srch.aio.position}` : ""}</Pill> : srch.aio.mentioned ? <Pill tone="good">Mentioned</Pill> : <Pill tone="warn">Not included</Pill>}</div>
                {srch.aio.present ? (
                  <>
                    {srch.aio.excerpt && <div className="quote">{srch.aio.excerpt}</div>}
                    {(srch.aio.citations?.length ?? 0) > 0 && <div className="stack" style={{ gap: 4 }}><span className="hint">Sources Google cites</span>{srch.aio.citations!.slice(0, 10).map((u) => <Ext key={u} url={u} max={60} />)}</div>}
                  </>
                ) : <p className="muted" style={{ margin: 0 }}>Google didn't show an AI Overview for this search from the grid centre.</p>}
              </div>
              <div className="stack">
                <div className="row between"><b>Map pack on Google search</b>
                  {!srch.mapPack.present ? <Pill>Not shown</Pill> : srch.mapPack.position ? <Pill tone="good">#{srch.mapPack.position}</Pill> : <Pill tone="warn">Not in it</Pill>}</div>
                {(srch.mapPack.names?.length ?? 0) > 0 && <ol className="lg-list">{srch.mapPack.names!.map((n, i) => <li key={i} className={srch.mapPack.position === i + 1 ? "ours" : undefined}>{n}</li>)}</ol>}
                <div className="row between" style={{ marginTop: 8 }}><b>Organic results</b>{srch.organicRank ? <Pill tone={srch.organicRank <= 10 ? "good" : "warn"}>#{srch.organicRank}</Pill> : <Pill tone="warn">Not in top 20</Pill>}</div>
                {srch.topOrganic.length > 0 && <ol className="lg-list">{srch.topOrganic.slice(0, 10).map((u) => <li key={u} className={srch.organicUrl === u ? "ours" : undefined}><Ext url={u} max={52} /></li>)}</ol>}
                {srch.peopleAlsoAsk.length > 0 && <><b style={{ marginTop: 8 }}>People also ask</b><ul className="lg-list">{srch.peopleAlsoAsk.slice(0, 8).map((q) => <li key={q}>{q}</li>)}</ul></>}
              </div>
            </div>
          ))}

          {tab === "history" && (scans.length === 0 ? <Empty title="No scans yet" /> : (
            <div className="list">
              {scans.map((s) => (
                <div key={s.id} className="list-item click" style={{ background: sel === s.id ? "var(--raised)" : undefined }} onClick={() => { setCustom(null); setSel(s.id); }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b>{s.keyword}</b> <span className="hint">· {s.grid_size}×{s.grid_size} · {us ? `${(s.spacing_km / MI).toFixed(2)} mi` : `${s.spacing_km} km`} apart · {timeAgo(s.created_at)}</span>
                    <div className="hint">{s.status === "running" ? `Running ${s.progress}/${s.total}` : s.status === "failed" ? s.error || "Failed" : `Top 3 at ${Math.round(s.share ?? 0)}% · ARP ${s.arp?.toFixed(1) ?? "—"} · found at ${s.found ?? 0}/${s.total}`}</div>
                  </div>
                  {can("run_scans") && s.status !== "running" && (
                    <div className="row" onClick={(e) => e.stopPropagation()}>
                      <button className="btn sm" onClick={() => rerun(s)}><Icon name="refresh" size={12} />Run again</button>
                      <button className="btn ghost sm" title="Delete" onClick={() => { if (window.confirm("Delete this scan?")) void run("del", async () => { await api.deleteLocalScan(id, s.id); if (sel === s.id) { setSel(null); setScan(null); } await info.reload(); }, "Deleted"); }}><Icon name="trash" size={12} /></button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
        </Panel>
      )}
    </div>
  );
}

