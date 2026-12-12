import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { timeAgo } from "../../lib/format";
import type { LocalKind, LocalPlace, LocalScan, LocalScanLite, LocalTrack } from "../../lib/types";
import { Empty, Kpi, Modal, Panel, Pill, Progress, Select, Spinner, Switch, Tabs, useAction, useLoad, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, type TabProps } from "./common";

const SIZES = [3, 5, 7, 9];
const MI = 1.609344;
const SPACING_MI = [0.25, 0.5, 1, 2, 3, 5, 10];
const SPACING_KM = [0.5, 1, 1.5, 2, 3, 5, 10, 15];
const KIND_LABEL: Record<LocalKind, string> = { maps: "Google Maps", aio: "AI Overview", aimode: "AI Mode" };
const C = { top3: "#2fbf71", top10: "#f5a524", low: "#f76b15", none: "#e5484d", grey: "#5b6477", dim: "#3a4050", named: "#8fd14f" };

interface Pin { lat: number; lng: number; label: string; bg: string; tip?: string }

function rankColor(r: number | null | undefined) { return r == null ? C.none : r <= 3 ? C.top3 : r <= 10 ? C.top10 : C.low; }
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

function previewGrid(lat: number, lng: number, size: number, km: number) {
  const half = (size - 1) / 2; const dLat = km / 110.574; const dLng = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  const out: { lat: number; lng: number }[] = [];
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) out.push({ lat: lat + (half - r) * dLat, lng: lng + (c - half) * dLng });
  return out;
}

/** Leaflet / OpenStreetMap grid. `pins` null = preview the grid layout. */
function GridMap({ center, size, km, pins, onCenter, editable }: {
  center: { lat: number; lng: number } | null; size: number; km: number; pins: Pin[] | null; onCenter: (c: { lat: number; lng: number }) => void; editable: boolean;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fit = useRef<L.LatLngBounds | null>(null);
  const cb = useRef(onCenter); cb.current = onCenter;
  const edit = useRef(editable); edit.current = editable;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, scrollWheelZoom: true }).setView(center ? [center.lat, center.lng] : [39.5, -98.35], center ? 13 : 4);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => { if (edit.current) cb.current({ lat: e.latlng.lat, lng: e.latlng.lng }); });
    map.current = m;
    const ro = new ResizeObserver(() => { m.invalidateSize(); if (fit.current) m.fitBounds(fit.current, { animate: false, maxZoom: 16 }); });
    ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sig = pins ? pins.map((p) => p.label + p.bg + (p.tip?.length ?? 0)).join("|") : "";
  useEffect(() => {
    const m = map.current, g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    if (!center) return;
    const list: Pin[] = pins ?? previewGrid(center.lat, center.lng, size, km).map((p) => ({ ...p, label: "", bg: "" }));
    const bounds = L.latLngBounds([]);
    list.forEach((p) => {
      bounds.extend([p.lat, p.lng]);
      const icon = L.divIcon({ className: "", iconSize: [34, 34], iconAnchor: [17, 17],
        html: `<div class="lg-pin${!pins ? " preview" : ""}${p.label.length > 2 ? " sm" : ""}" style="background:${p.bg || "transparent"}">${esc(p.label)}</div>` });
      const mk = L.marker([p.lat, p.lng], { icon, keyboard: false }).addTo(g);
      if (p.tip) mk.bindTooltip(p.tip, { direction: "top", offset: [0, -14] });
    });
    L.circleMarker([center.lat, center.lng], { radius: 5, color: "#d4ff4f", weight: 2, fillColor: "#0b1000", fillOpacity: 1 }).addTo(g);
    if (bounds.isValid()) { fit.current = bounds.pad(0.15); m.invalidateSize(); m.fitBounds(fit.current, { animate: false, maxZoom: 16 }); }
  }, [center?.lat, center?.lng, size, km, sig]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="lg-map" />;
}

/** Progress over time for one tracked item. */
function TrendChart({ scans, kind }: { scans: LocalScanLite[]; kind: LocalKind }) {
  const pts = scans.filter((s) => s.status === "done" && s.score != null).slice().reverse();
  if (pts.length < 2) return <p className="hint" style={{ margin: 0 }}>Run this {kind === "maps" ? "keyword" : "prompt"} again later to see progress over time. Every scan is saved.</p>;
  const W = 640, H = 150, P = 28;
  const x = (i: number) => P + (i * (W - P * 2)) / Math.max(1, pts.length - 1);
  const y = (v: number) => H - P - (Math.max(0, Math.min(100, v)) / 100) * (H - P * 1.6);
  const line = (vals: (number | null)[]) => vals.map((v, i) => (v == null ? "" : `${i === 0 || vals[i - 1] == null ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join(" ");
  const main = pts.map((p) => p.score);
  const second = kind === "maps" ? null : pts.map((p) => p.cited);
  return (
    <div className="lg-trend">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Progress over time">
        {[0, 50, 100].map((v) => <g key={v}><line x1={P} x2={W - P} y1={y(v)} y2={y(v)} className="lg-grid" /><text x={4} y={y(v) + 4} className="lg-axis">{v}%</text></g>)}
        {second && <path d={line(second)} className="lg-line2" />}
        <path d={line(main)} className="lg-line" />
        {pts.map((p, i) => <circle key={p.id} cx={x(i)} cy={y(p.score ?? 0)} r={3.5} className="lg-dot"><title>{new Date(p.created_at).toLocaleDateString()}: {Math.round(p.score ?? 0)}%</title></circle>)}
        <text x={P} y={H - 6} className="lg-axis">{new Date(pts[0].created_at).toLocaleDateString()}</text>
        <text x={W - P} y={H - 6} className="lg-axis" textAnchor="end">{new Date(pts[pts.length - 1].created_at).toLocaleDateString()}</text>
      </svg>
      <div className="row" style={{ gap: 14 }}>
        <span className="hint"><i className="lg-key" />{kind === "maps" ? "Top-3 share of the area" : "Named in the answer"}</span>
        {second && <span className="hint"><i className="lg-key k2" />Your site cited</span>}
      </div>
    </div>
  );
}

const pctLabel = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v)}%`);

function Delta({ cur, prev, unit = "%", invert = false }: { cur: number | null | undefined; prev: number | null | undefined; unit?: string; invert?: boolean }) {
  if (cur == null || prev == null) return null;
  const d = Math.round((cur - prev) * 10) / 10;
  if (d === 0) return <span className="lg-delta">±0</span>;
  const good = invert ? d < 0 : d > 0;
  return <span className={`lg-delta ${good ? "up" : "down"}`}>{d > 0 ? "▲" : "▼"} {Math.abs(d)}{unit}</span>;
}

/** Pins for a scan, or for the change between two scans of the same grid. */
function pinsFor(scan: LocalScan, kind: LocalKind, focus: string | null, base: LocalScan | null): Pin[] {
  const pts = scan.points ?? [];
  const before = base?.points && base.points.length === pts.length ? base.points : null;
  return pts.map((p, i) => {
    if (!p.done) return { lat: p.lat, lng: p.lng, label: "…", bg: C.grey };
    if (p.error) return { lat: p.lat, lng: p.lng, label: "!", bg: C.grey, tip: "Couldn't check this point" };
    if (kind === "maps") {
      const tops = p.top.slice(0, 3).map((t) => `<div class="lg-tip-row${t.ours ? " ours" : ""}"><b>${t.rank}.</b> ${esc(t.name)}</div>`).join("");
      if (focus) {
        const t = p.top.find((x) => (x.placeId || x.name) === focus);
        return { lat: p.lat, lng: p.lng, label: t ? String(t.rank) : "–", bg: t ? rankColor(t.rank) : C.dim, tip: `<div class="lg-tip">${tops}</div>` };
      }
      if (before) {
        const a = before[i]?.rank ?? 21, b = p.rank ?? 21; const d = a - b;
        return { lat: p.lat, lng: p.lng, label: d === 0 ? "=" : (d > 0 ? "+" : "−") + Math.abs(d), bg: d > 0 ? C.top3 : d < 0 ? C.none : C.grey,
          tip: `<div class="lg-tip"><div class="lg-tip-h">${a > 20 ? "20+" : "#" + a} → ${b > 20 ? "20+" : "#" + b}</div>${tops}</div>` };
      }
      return { lat: p.lat, lng: p.lng, label: p.rank == null ? "20+" : String(p.rank), bg: rankColor(p.rank),
        tip: `<div class="lg-tip"><div class="lg-tip-h">${p.rank == null ? "Not in the top 20" : `You rank #${p.rank}`}</div>${tops}</div>` };
    }
    const ai = p.ai;
    const lvl = (x?: typeof ai) => (!x || !x.present ? 0 : x.cited ? 3 : x.mentioned ? 2 : 1);
    const now = lvl(ai);
    const tip = `<div class="lg-tip"><div class="lg-tip-h">${!ai?.present ? `No ${KIND_LABEL[kind]} here` : ai.cited ? `Cited${ai.position ? ` (source #${ai.position})` : ""}` : ai.mentioned ? "Named, not cited" : "Answer leaves you out"}</div>`
      + (ai?.excerpt ? `<div class="lg-tip-x">${esc(ai.excerpt.slice(0, 220))}${ai.excerpt.length > 220 ? "…" : ""}</div>` : "")
      + (ai?.named?.length ? `<div class="lg-tip-row">Also names: ${esc(ai.named.slice(0, 3).join(", "))}</div>` : "")
      + (ai?.sources?.length ? `<div class="lg-tip-row">Sources: ${esc(ai.sources.slice(0, 4).join(", "))}</div>` : "") + "</div>";
    if (before) {
      const was = lvl(before[i]?.ai); const d = now - was;
      return { lat: p.lat, lng: p.lng, label: d === 0 ? "=" : d > 0 ? "▲" : "▼", bg: d > 0 ? C.top3 : d < 0 ? C.none : C.grey, tip };
    }
    return { lat: p.lat, lng: p.lng, label: ["–", "✗", "✓", "★"][now], bg: [C.dim, C.none, C.named, C.top3][now], tip };
  });
}

export default function Local({ b }: TabProps) {
  const { can, isAdmin } = useSession();
  const { busy, run } = useAction();
  const id = b.brand.id;
  const info = useLoad(() => api.local(id), [id]);
  const kwl = useLoad(() => api.visibility(id).catch(() => null), [id]);
  const us = (b.brand.country_iso || "US").toUpperCase() === "US";
  const [kind, setKind] = useState<LocalKind>("maps");
  const [tid, setTid] = useState<number | null>(null);
  const [scans, setScans] = useState<LocalScanLite[]>([]);
  const [sid, setSid] = useState<number | null>(null);
  const [rawScan, setScan] = useState<LocalScan | null>(null);
  const [cmpId, setCmpId] = useState<number | null>(null);
  const [rawCmp, setCmp] = useState<LocalScan | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [custom, setCustom] = useState<{ lat: number; lng: number } | null>(null);
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<"main" | "search" | "named" | "history">("main");

  // only show a scan of the kind on screen (switching tabs can briefly leave the last one loaded)
  const scan = rawScan && (rawScan.kind ?? "maps") === kind && (!tid || !rawScan.track_id || rawScan.track_id === tid) ? rawScan : null;
  const cmp = rawCmp && scan && (rawCmp.kind ?? "maps") === kind ? rawCmp : null;
  const tracks = info.data?.tracks ?? [];
  const ready = info.data?.ready ?? { grid: false, search: false, aio: false, aimode: false };
  const mine = tracks.filter((t) => t.kind === kind);
  const track = tracks.find((t) => t.id === tid) ?? null;
  const anyBusy = tracks.some((t) => t.history.some((h) => h.status === "queued" || h.status === "running"));
  const kindReady = kind === "maps" ? ready.grid : kind === "aio" ? ready.aio : ready.aimode;
  const unit = us ? "mi" : "km";
  const toUnit = (km: number) => (us ? Math.round((km / MI) * 100) / 100 : km);

  useEffect(() => {
    if (track && track.kind === kind) return;
    setTid(mine[0]?.id ?? null);
  }, [kind, tracks.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadScans = useCallback(async (t: number) => { const r = await api.localTrackScans(id, t); setScans(r.scans); return r.scans; }, [id]);
  useEffect(() => {
    setFocus(null); setCmpId(null); setCustom(null); setTab("main"); setScan(null); setCmp(null);
    if (!tid) { setScans([]); setSid(null); return; }
    void loadScans(tid).then((s) => setSid(s[0]?.id ?? null));
  }, [tid, loadScans]);
  const loadScan = useCallback(async (s: number) => { const r = await api.localScan(id, s); setScan(r.scan); }, [id]);
  useEffect(() => { if (sid) void loadScan(sid); else setScan(null); }, [sid, loadScan]);
  useEffect(() => { if (cmpId) void api.localScan(id, cmpId).then((r) => setCmp(r.scan)); else setCmp(null); }, [cmpId, id]);

  const scanBusy = scan?.status === "running" || scan?.status === "queued";
  usePoll(anyBusy || scanBusy, async () => {
    await info.reload();
    if (tid) {
      const s = await loadScans(tid);
      if (s[0] && s[0].id !== sid && (!scan || scan.status === "done" || scan.status === "failed")) setSid(s[0].id);
    }
    if (sid) await loadScan(sid);
  }, 2500);

  const runTrack = (ids?: number[]) => run("run", async () => {
    await api.runLocal(id, ids ? { trackIds: ids } : { kind });
    await info.reload();
    if (tid) { const s = await loadScans(tid); setSid(s[0]?.id ?? null); }
  }, ids ? "Scan queued" : `Queued ${KIND_LABEL[kind]} scans`);

  const center = custom ?? (scan ? { lat: scan.center_lat, lng: scan.center_lng } : track?.center_lat != null ? { lat: track.center_lat, lng: track.center_lng! } : info.data?.center ?? null);
  const comparable = !!(cmp && scan && cmp.points && scan.points && cmp.points.length === scan.points.length && Math.abs(cmp.center_lat - scan.center_lat) < 1e-4 && Math.abs(cmp.center_lng - scan.center_lng) < 1e-4 && cmp.spacing_km === scan.spacing_km);
  const pins = scan && !custom && scan.points?.length ? pinsFor(scan, kind, kind === "maps" ? focus : null, comparable ? cmp : null) : null;
  const sum = scan?.summary ?? null;
  const prevSum = cmp?.summary ?? null;
  const competitors = (kind === "maps" ? sum?.competitors : null) ?? [];
  const focusName = focus ? competitors.find((c) => (c.placeId || c.name) === focus)?.name : null;
  const suggestions = (kwl.data?.queries ?? []).filter((q) => q.kind === (kind === "maps" ? "serp" : "ai")).map((q) => q.text);
  const done = (t: LocalTrack) => t.history.filter((h) => h.status === "done");

  return (
    <div className="stack-lg">
      <Panel title={<Tabs tabs={(["maps", "aio", "aimode"] as LocalKind[]).map((k) => ({ id: k, label: `${KIND_LABEL[k]} · ${tracks.filter((t) => t.kind === k).length}` }))} value={kind} onChange={(k) => setKind(k)} />}
        action={<div className="row" style={{ gap: 8 }}>
          {isAdmin && kind !== "maps" && info.data?.settings && (
            <Select value={info.data.settings.aiSource} style={{ width: 250 }} onChange={(v) => void run("src", async () => { await api.localSettings(v); await info.reload(); }, "Data source saved")}
              options={[{ value: "auto", label: "Source: default (exact GPS)" }, { value: "primary", label: "Source: primary" }, { value: "alternate", label: "Source: alternate" }]} />
          )}
          {isAdmin && kind === "maps" && info.data?.settings && (
            <Select value={info.data.settings.mapsSource === "dataforseo" ? "primary" : info.data.settings.mapsSource ?? "auto"} style={{ width: 270 }} onChange={(v) => void run("msrc", async () => { await api.localMapsSource(v); await info.reload(); }, "Your Maps data source saved")}
              options={[{ value: "auto", label: "My Maps data: default" }, { value: "primary", label: `My Maps data: DataForSEO${info.data.mapsSources?.primary === false ? " (not set up)" : ""}` },
                { value: "google", label: `My Maps data: Google Maps API${info.data.mapsSources?.google === false ? " (no key yet)" : ""}` }]} />
          )}
          {can("run_scans") && kindReady && <button className="btn" disabled={!!busy || !mine.some((t) => t.active)} onClick={() => runTrack()}><Icon name="play" size={13} />Run all</button>}
          {can("run_scans") && kindReady && <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={13} />Add {kind === "maps" ? "keywords" : "prompts"}</button>}
        </div>}>
        {!kindReady && <div className="callout warn"><Icon name="alert" />{KIND_LABEL[kind]} checks aren't connected yet.</div>}
        {kind === "maps" && info.data?.mapsQuota && !info.data.mapsQuota.unlimited && kindReady && (
          <div className={`callout ${info.data.mapsQuota.used >= info.data.mapsQuota.limit ? "warn" : ""}`}><Icon name="map" />
            <div>{Math.max(0, info.data.mapsQuota.limit - info.data.mapsQuota.used)} of {info.data.mapsQuota.limit} Google Maps grid scans left this month{info.data.mapsQuota.used >= info.data.mapsQuota.limit ? " — they reset on the 1st." : "."}</div></div>
        )}
        {isAdmin && kind === "maps" && info.data?.settings && (
          <div className="row hint" style={{ gap: 8 }}>
            <span>Customers always scan with the Google Maps API. Grid scans each customer gets a month:</span>
            <input className="input" type="number" min={0} max={10000} style={{ width: 90 }} defaultValue={info.data.settings.customerMapsScans ?? 5}
              onBlur={(e: { currentTarget: HTMLInputElement }) => { const n = Number(e.currentTarget.value); if (Number.isFinite(n) && n !== (info.data?.settings?.customerMapsScans ?? 5)) void run("cms", async () => { await api.localCustomerScans(n); await info.reload(); }, "Saved"); }} />
            <span>(you're unlimited)</span>
          </div>
        )}
        <p className="muted" style={{ marginTop: 0 }}>
          {kind === "maps" ? "Track Google Maps keywords on a grid around the business. Every scan is saved so you can compare and watch progress."
            : `Ask Google ${KIND_LABEL[kind]} the same prompt from every point on a grid: is the business named, is your site cited, and who does the answer recommend instead?`}
        </p>
        {mine.length === 0 ? (
          <Empty title={`No ${kind === "maps" ? "keywords" : "prompts"} tracked yet`} action={can("run_scans") && kindReady ? <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={13} />Add {kind === "maps" ? "keywords" : "prompts"}</button> : undefined}>
            {kind === "maps" ? "e.g. “plumber near me”, “emergency plumber oakland”." : "e.g. “who is the best plumber in Oakland?”, “emergency plumber open now near me”."}
          </Empty>
        ) : (
          <div className="lg-layout">
            <div className="lg-tracks">
              {mine.map((t) => {
                const d = done(t); const l = d[0], p = d[1];
                const live = t.history.find((h) => h.status === "queued" || h.status === "running");
                return (
                  <button key={t.id} className={`lg-track${t.id === tid ? " on" : ""}${t.active ? "" : " paused"}`} onClick={() => setTid(t.id)}>
                    <div className="lg-track-t">{t.text}</div>
                    <div className="row between" style={{ gap: 6 }}>
                      <span className="lg-track-v">{pctLabel(l?.score)}{l && <Delta cur={l.score} prev={p?.score} />}</span>
                      <span className="hint">{live ? (live.status === "queued" ? "Queued" : `Running ${live.progress}/${live.total}`) : l ? timeAgo(l.created_at) : "Not run"}{t.schedule !== "off" ? ` · ${t.schedule}` : ""}</span>
                    </div>
                    {d.length > 1 && <Spark vals={d.map((h) => h.score ?? 0).reverse()} />}
                  </button>
                );
              })}
            </div>

            <div className="stack" style={{ minWidth: 0 }}>
              {track && <TrackBar track={track} brandId={id} unit={unit} toUnit={toUnit} custom={custom} busy={!!busy} canEdit={can("run_scans")}
                onRun={() => runTrack([track.id])} onSaved={async () => { setCustom(null); await info.reload(); }} onDeleted={async () => { setTid(null); await info.reload(); }} />}

              {scans.length > 0 && (
                <div className="row wrap" style={{ gap: 8 }}>
                  <label className="row" style={{ gap: 6 }}><span className="hint">Scan</span>
                    <Select value={String(sid ?? "")} style={{ width: 230 }} onChange={(v) => { setSid(Number(v)); setCustom(null); }}
                      options={scans.map((s) => ({ value: String(s.id), label: `${new Date(s.created_at).toLocaleString()}${s.status !== "done" ? ` · ${s.status}` : ""}` }))} />
                  </label>
                  <label className="row" style={{ gap: 6 }}><span className="hint">Compare with</span>
                    <Select value={String(cmpId ?? "")} style={{ width: 230 }} onChange={(v) => { setCmpId(v ? Number(v) : null); setFocus(null); }}
                      options={[{ value: "", label: "No comparison" }, ...scans.filter((s) => s.id !== sid && s.status === "done").map((s) => ({ value: String(s.id), label: new Date(s.created_at).toLocaleString() }))]} />
                  </label>
                  {cmp && !comparable && <span className="hint">The grid changed between these scans, so only the totals are compared.</span>}
                </div>
              )}

              <div className="lg-wrap">
                <GridMap center={center} size={custom || !scan ? track?.grid_size ?? 5 : scan.grid_size} km={custom || !scan ? track?.spacing_km ?? 1.6 : scan.spacing_km}
                  pins={pins} onCenter={(c) => setCustom(c)} editable={can("run_scans") && !!track} />
                <div className="lg-legend">
                  {custom ? <span>New centre picked. Click “Save centre” above to use it.</span>
                    : focusName ? <span className="chip on">Showing {focusName} <button className="link-btn" onClick={() => setFocus(null)}>× back to you</button></span>
                      : comparable ? <><span><i style={{ background: C.top3 }} />Better</span><span><i style={{ background: C.grey }} />Same</span><span><i style={{ background: C.none }} />Worse</span></>
                        : kind === "maps" ? <><span><i style={{ background: C.top3 }} />1–3</span><span><i style={{ background: C.top10 }} />4–10</span><span><i style={{ background: C.low }} />11–20</span><span><i style={{ background: C.none }} />20+</span></>
                          : <><span><i style={{ background: C.top3 }} />★ Cited</span><span><i style={{ background: C.named }} />✓ Named</span><span><i style={{ background: C.none }} />✗ Left out</span><span><i style={{ background: C.dim }} />– No answer</span></>}
                </div>
              </div>

              {scanBusy && scan && <div className="stack" style={{ gap: 6 }}><Progress value={scan.total ? scan.progress / scan.total : undefined} active /><span className="hint">{scan.status === "queued" ? "Waiting for the scans ahead of it…" : `Checking ${scan.progress} of ${scan.total} points…`}</span></div>}
              {scan?.status === "failed" && <div className="callout bad"><Icon name="alert" />{scan.error || "The scan failed."}</div>}

              {sum && kind === "maps" && (
                <div className="kpis">
                  <Kpi label="Top 3 (map pack)" value={<>{Math.round(sum.share)}%<Delta cur={sum.share} prev={prevSum?.share} /></>} sub={`${sum.top3} of ${sum.checked} points`} />
                  <Kpi label="Average rank" value={<>{sum.avgRank != null ? sum.avgRank.toFixed(1) : "—"}<Delta cur={sum.avgRank} prev={prevSum?.avgRank} unit="" invert /></>} sub={`found at ${sum.found}/${sum.checked}`} />
                  <Kpi label="ARP (20+ = 21)" value={<>{sum.arp ? sum.arp.toFixed(1) : "—"}<Delta cur={sum.arp} prev={prevSum?.arp} unit="" invert /></>} />
                  <Kpi label="At the centre" value={sum.centerRank != null ? `#${sum.centerRank}` : "20+"} />
                  {sum.ours && <Kpi label="Rating" value={sum.ours.rating != null ? `${sum.ours.rating.toFixed(1)}★` : "—"} sub={sum.ours.reviews != null ? `${sum.ours.reviews} reviews` : undefined} />}
                </div>
              )}
              {sum && kind !== "maps" && (
                <div className="kpis">
                  <Kpi label="Named in the answer" value={<>{Math.round(sum.mentionPct)}%<Delta cur={sum.mentionPct} prev={prevSum?.mentionPct} /></>} sub={`${sum.mentioned} of ${sum.checked} points`} />
                  <Kpi label="Your site cited" value={<>{Math.round(sum.citedPct)}%<Delta cur={sum.citedPct} prev={prevSum?.citedPct} /></>} sub={`${sum.cited} point${sum.cited === 1 ? "" : "s"}`} />
                  <Kpi label={`${KIND_LABEL[kind]} shown`} value={`${Math.round(sum.presentPct)}%`} sub={`${sum.present} of ${sum.checked} points`} />
                  <Kpi label="At the centre" value={!sum.center?.present ? "No answer" : sum.center.cited ? "Cited" : sum.center.mentioned ? "Named" : "Left out"} />
                </div>
              )}
              {sum && (sum.insights?.length ?? 0) > 0 && (
                <div className="lg-insights">
                  {(sum.insights ?? []).map((x, i) => <div key={i} className={`callout ${x.tone}`}><Icon name={x.tone === "good" ? "check" : "alert"} /><div><b>{x.title}</b><div className="muted">{x.detail}</div></div></div>)}
                </div>
              )}
            </div>
          </div>
        )}
      </Panel>

      {track && scans.length > 0 && (
        <Panel title={<Tabs tabs={kind === "maps"
          ? [{ id: "main", label: `Map competitors${competitors.length ? ` · ${competitors.length}` : ""}` }, { id: "search", label: "AI Overview & Google search" }, { id: "history", label: `Progress · ${scans.filter((s) => s.status === "done").length} scans` }]
          : [{ id: "main", label: "Sources Google cites" }, { id: "named", label: "Who the answer names" }, { id: "search", label: "Answers by point" }, { id: "history", label: `Progress · ${scans.filter((s) => s.status === "done").length} scans` }]}
          value={tab} onChange={(t) => setTab(t as typeof tab)} />}>
          {tab === "history" && (
            <div className="stack">
              <TrendChart scans={scans} kind={kind} />
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Scan</th><th>Grid</th>{kind === "maps" ? <><th>Top-3 share</th><th>ARP</th><th>Found</th></> : <><th>Named</th><th>Cited</th><th>Answer shown</th></>}<th /></tr></thead>
                <tbody>{scans.map((s, i) => {
                  const p = scans.slice(i + 1).find((x) => x.status === "done");
                  return (
                    <tr key={s.id} className={s.id === sid ? "lg-ours" : undefined}>
                      <td>{new Date(s.created_at).toLocaleString()}{s.status !== "done" && <> <Pill tone={s.status === "failed" ? "bad" : undefined}>{s.status}</Pill></>}</td>
                      <td>{s.grid_size}×{s.grid_size}{s.spacing_km ? ` · ${toUnit(s.spacing_km)} ${unit}` : ""}</td>
                      {kind === "maps" ? <><td>{pctLabel(s.score)}<Delta cur={s.score} prev={p?.score} /></td><td>{s.arp?.toFixed(1) ?? "—"}<Delta cur={s.arp} prev={p?.arp} unit="" invert /></td><td>{s.found ?? "—"}/{s.total}</td></>
                        : <><td>{pctLabel(s.score)}<Delta cur={s.score} prev={p?.score} /></td><td>{pctLabel(s.cited)}<Delta cur={s.cited} prev={p?.cited} /></td><td>{pctLabel(s.present)}</td></>}
                      <td><div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                        <button className="btn sm" onClick={() => { setSid(s.id); setCustom(null); window.scrollTo({ top: 0, behavior: "smooth" }); }}>View</button>
                        {s.id !== sid && s.status === "done" && <button className="btn sm" onClick={() => { setCmpId(s.id); setFocus(null); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Compare</button>}
                        {can("run_scans") && s.status !== "running" && <button className="btn ghost sm" title="Delete scan" onClick={() => { if (window.confirm("Delete this scan?")) void run("del", async () => { await api.deleteLocalScan(id, s.id); const r = await loadScans(track.id); if (sid === s.id) setSid(r[0]?.id ?? null); if (cmpId === s.id) setCmpId(null); await info.reload(); }, "Deleted"); }}><Icon name="trash" size={12} /></button>}
                      </div></td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            </div>
          )}

          {kind === "maps" && tab === "main" && (!sum ? <Empty title="No finished scan yet" /> : (
            <div className="stack">
              {(sum.topCategories?.length ?? 0) > 0 && <div className="row wrap" style={{ gap: 6 }}><span className="hint">Map pack categories:</span>{sum.topCategories.slice(0, 5).map((c) => <span key={c.name} className="chip">{c.name} · {c.count}</span>)}</div>}
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Business</th><th>Category</th><th>Rating</th><th>Top-3 share</th><th>Avg rank</th><th>Seen at</th><th /></tr></thead>
                <tbody>{competitors.map((c: LocalPlace) => {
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
                      <td><button className={`btn sm${focus === key ? " primary" : ""}`} title="Show where this business is in the top 3" onClick={() => { setCmpId(null); setFocus(focus === key ? null : key); }}><Icon name="map" size={12} />Map</button></td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            </div>
          ))}

          {kind === "maps" && tab === "search" && <SearchPage scan={scan} />}

          {kind !== "maps" && tab === "main" && (!sum ? <Empty title="No finished scan yet" /> : (sum.sources?.length ?? 0) === 0 ? <Empty title="No sources cited" /> : (
            <div className="stack">
              <p className="hint" style={{ margin: 0 }}>The sites Google's {KIND_LABEL[kind]} cites across the grid. Being listed, reviewed or mentioned on these makes it likelier the answer includes you.</p>
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Site</th><th>Cited at</th></tr></thead>
                <tbody>{(sum.sources ?? []).map((x) => (
                  <tr key={x.host} className={x.ours ? "lg-ours" : undefined}>
                    <td><Ext url={`https://${x.host}`} max={48} />{x.ours && <Pill tone="good">You</Pill>}</td>
                    <td style={{ minWidth: 160 }}><div className="bar"><i style={{ width: `${(x.count / Math.max(1, sum.checked)) * 100}%` }} /></div><span className="hint">{x.count} of {sum.checked} points</span></td>
                  </tr>
                ))}</tbody>
              </table></div>
            </div>
          ))}

          {kind !== "maps" && tab === "named" && (!sum ? <Empty title="No finished scan yet" /> : (
            <div className="stack">
              <p className="hint" style={{ margin: 0 }}>Map competitors (from your latest Google Maps scan) that the {KIND_LABEL[kind]} answer names, next to you.</p>
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Business</th><th>Named at</th></tr></thead>
                <tbody>
                  <tr className="lg-ours"><td><b>{b.brand.name}</b> <Pill tone="good">You</Pill></td><td style={{ minWidth: 160 }}><div className="bar"><i style={{ width: `${sum.mentionPct}%` }} /></div><span className="hint">{sum.mentioned} of {sum.checked} points</span></td></tr>
                  {(sum.named ?? []).map((n) => <tr key={n.name}><td>{n.name}</td><td style={{ minWidth: 160 }}><div className="bar"><i style={{ width: `${(n.count / Math.max(1, sum.checked)) * 100}%` }} /></div><span className="hint">{n.count} of {sum.checked} points</span></td></tr>)}
                </tbody>
              </table></div>
              {(sum.named?.length ?? 0) === 0 && <p className="hint" style={{ margin: 0 }}>{tracks.some((t) => t.kind === "maps" && t.runs > 0) ? "The answers didn't name any of your map competitors." : "Run a Google Maps keyword first so there's a list of competitors to look for."}</p>}
            </div>
          ))}

          {kind !== "maps" && tab === "search" && (!scan?.points ? <Empty title="No finished scan yet" /> : (
            <div className="lg-answers">
              {scan.points.filter((p) => p.ai?.present).map((p, i) => (
                <div key={i} className="lg-answer">
                  <div className="row between"><span className="hint">Row {p.row + 1}, column {p.col + 1} · {p.lat.toFixed(3)}, {p.lng.toFixed(3)}</span>
                    {p.ai!.cited ? <Pill tone="good">Cited</Pill> : p.ai!.mentioned ? <Pill tone="good">Named</Pill> : <Pill tone="warn">Left out</Pill>}</div>
                  <div className="quote">{p.ai!.excerpt}</div>
                  {p.ai!.sources.length > 0 && <div className="hint">Sources: {p.ai!.sources.slice(0, 5).join(", ")}</div>}
                </div>
              ))}
              {scan.points.every((p) => !p.ai?.present) && <Empty title={`No ${KIND_LABEL[kind]} answers in this scan`} />}
            </div>
          ))}
        </Panel>
      )}

      {adding && <AddTracks kind={kind} us={us} unit={unit} suggestions={suggestions} hasCenter={!!info.data?.center} brandId={id}
        onClose={() => setAdding(false)} onDone={async (first) => { setAdding(false); await info.reload(); if (first) setTid(first); }} />}
    </div>
  );
}

function Spark({ vals }: { vals: number[] }) {
  const W = 120, H = 22; const n = vals.length;
  const d = vals.map((v, i) => `${i ? "L" : "M"}${((i * W) / Math.max(1, n - 1)).toFixed(1)},${(H - 2 - (Math.max(0, Math.min(100, v)) / 100) * (H - 4)).toFixed(1)}`).join(" ");
  return <svg width={W} height={H} className="lg-spark" aria-hidden><path d={d} /></svg>;
}

function SearchPage({ scan }: { scan: LocalScan | null }) {
  const srch = scan?.search;
  if (!srch?.checked) return <Empty title="Not checked">{scan ? "This scan didn't include the Google results page." : "Run a scan first."}</Empty>;
  if (srch.error) return <div className="callout warn">{srch.error}</div>;
  return (
    <div className="grid cols-2" style={{ gap: 16, alignItems: "start" }}>
      <div className="stack">
        <div className="row between"><b>Google AI Overview (from the centre)</b>
          {!srch.aio.present ? <Pill>Not shown</Pill> : srch.aio.cited ? <Pill tone="good">Cited{srch.aio.position ? ` #${srch.aio.position}` : ""}</Pill> : srch.aio.mentioned ? <Pill tone="good">Mentioned</Pill> : <Pill tone="warn">Not included</Pill>}</div>
        {srch.aio.present ? <>{srch.aio.excerpt && <div className="quote">{srch.aio.excerpt}</div>}
          {(srch.aio.citations?.length ?? 0) > 0 && <div className="stack" style={{ gap: 4 }}><span className="hint">Sources Google cites</span>{srch.aio.citations!.slice(0, 10).map((u) => <Ext key={u} url={u} max={60} />)}</div>}</>
          : <p className="muted" style={{ margin: 0 }}>Google didn't show an AI Overview for this search from the grid centre. Track it as an AI Overview prompt to check the whole grid.</p>}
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
  );
}

function TrackBar({ track, brandId, unit, toUnit, custom, busy, canEdit, onRun, onSaved, onDeleted }: {
  track: LocalTrack; brandId: number; unit: string; toUnit: (km: number) => number; custom: { lat: number; lng: number } | null; busy: boolean; canEdit: boolean;
  onRun: () => void; onSaved: () => Promise<void>; onDeleted: () => Promise<void>;
}) {
  const { busy: b2, run } = useAction();
  const save = (body: Parameters<typeof api.updateLocalTrack>[2], msg = "Saved") => run("save", async () => { await api.updateLocalTrack(brandId, track.id, body); await onSaved(); }, msg);
  const spacingOpts = (unit === "mi" ? SPACING_MI : SPACING_KM).map((v) => ({ value: String(v), label: `${v} ${unit} apart` }));
  const cur = toUnit(track.spacing_km);
  if (!spacingOpts.some((o) => Number(o.value) === cur)) spacingOpts.push({ value: String(cur), label: `${cur} ${unit} apart` });
  const live = track.history.some((h) => h.status === "queued" || h.status === "running");
  return (
    <div className="lg-trackbar">
      <div style={{ minWidth: 0, flex: 1 }}>
        <b className="truncate" style={{ display: "block" }}>{track.text}</b>
        <span className="hint">{track.runs} scan{track.runs === 1 ? "" : "s"} saved · centred on {track.center_lat != null ? "a custom point" : "the business"}{track.active ? "" : " · paused"}</span>
      </div>
      {canEdit && <div className="row wrap" style={{ gap: 6 }}>
        <Select value={String(track.grid_size)} style={{ width: 100 }} onChange={(v) => save({ size: Number(v) })} options={SIZES.map((n) => ({ value: String(n), label: `${n} × ${n}` }))} />
        <Select value={String(cur)} style={{ width: 130 }} onChange={(v) => save({ spacingKm: unit === "mi" ? Math.round(Number(v) * MI * 1000) / 1000 : Number(v) })} options={spacingOpts} />
        <Select value={track.schedule} style={{ width: 110 }} onChange={(v) => save({ schedule: v }, v === "off" ? "Schedule off" : `Runs ${v}`)} options={[{ value: "off", label: "Manual" }, { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }]} />
        {custom && <button className="btn sm primary" onClick={() => save({ lat: custom.lat, lng: custom.lng }, "Centre saved")}>Save centre</button>}
        {!custom && track.center_lat != null && <button className="btn sm ghost" title="Centre on the business again" onClick={() => save({ resetCenter: true }, "Centre reset")}>Reset centre</button>}
        <span className="row" style={{ gap: 6 }} title="Include in Run all and schedules"><Switch on={track.active} onChange={(v) => save({ active: v }, v ? "Resumed" : "Paused")} label="Active" /><span className="hint">Active</span></span>
        <button className="btn sm primary" disabled={busy || live || !!b2} onClick={onRun}>{live ? <><Spinner /> Running</> : <><Icon name="play" size={12} />Run now</>}</button>
        <button className="btn sm ghost" title="Stop tracking (deletes its scans)" onClick={() => { if (window.confirm(`Stop tracking “${track.text}” and delete its saved scans?`)) void run("del", async () => { await api.deleteLocalTrack(brandId, track.id); await onDeleted(); }, "Removed"); }}><Icon name="trash" size={12} /></button>
      </div>}
    </div>
  );
}

function AddTracks({ kind, us, unit, suggestions, hasCenter, brandId, onClose, onDone }: {
  kind: LocalKind; us: boolean; unit: string; suggestions: string[]; hasCenter: boolean; brandId: number;
  onClose: () => void; onDone: (firstId: number | null) => Promise<void>;
}) {
  const { busy, run } = useAction();
  const [text, setText] = useState("");
  const [size, setSize] = useState(kind === "maps" ? 5 : 3);
  const [spacing, setSpacing] = useState(us ? 1 : 1.5);
  const [schedule, setSchedule] = useState("weekly");
  const [now, setNow] = useState(true);
  const lines = useMemo(() => Array.from(new Set(text.split("\n").map((l) => l.trim()).filter(Boolean))), [text]);
  const km = us ? spacing * MI : spacing;
  const checks = lines.length * size * size;
  return (
    <Modal title={`Track ${KIND_LABEL[kind]} ${kind === "maps" ? "keywords" : "prompts"}`} onClose={onClose} wide
      footer={<><button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!!busy || lines.length === 0} onClick={() => run("add", async () => {
          const r = await api.addLocalTracks(brandId, { kind, texts: lines, size, spacingKm: Math.round(km * 1000) / 1000, schedule, run: now });
          await onDone(r.tracks[0]?.id ?? null);
        }, now ? "Added and queued" : "Added")}>{busy ? <Spinner /> : null}Add {lines.length || ""} {kind === "maps" ? "keyword" : "prompt"}{lines.length === 1 ? "" : "s"}</button></>}>
      <div className="stack">
        <label className="field"><span>{kind === "maps" ? "Keywords people search on Google Maps" : `Prompts to ask Google ${KIND_LABEL[kind]}`}, one per line</span>
          <textarea className="input" style={{ minHeight: 150, fontFamily: "var(--font-sans)" }} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={kind === "maps" ? "plumber near me\nemergency plumber\nwater heater repair" : "who is the best plumber in oakland?\nemergency plumber open now near me\nhow much does a plumber cost in oakland?"} />
        </label>
        {suggestions.length > 0 && <div className="row wrap" style={{ gap: 6 }}><span className="hint">From Rankings &amp; AI:</span>
          {suggestions.slice(0, 12).map((s) => <button key={s} className="chip" onClick={() => setText((t) => (t.split("\n").some((l) => l.trim().toLowerCase() === s.toLowerCase()) ? t : (t.trim() ? t.trim() + "\n" : "") + s))}>+ {s}</button>)}</div>}
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <label className="field"><span>Grid</span><Select value={String(size)} onChange={(v) => setSize(Number(v))} options={SIZES.map((n) => ({ value: String(n), label: `${n} × ${n} (${n * n} points)` }))} /></label>
          <label className="field"><span>Spacing</span><Select value={String(spacing)} onChange={(v) => setSpacing(Number(v))} options={(us ? SPACING_MI : SPACING_KM).map((v) => ({ value: String(v), label: `${v} ${unit} apart` }))} /></label>
          <label className="field"><span>Re-run</span><Select value={schedule} onChange={setSchedule} options={[{ value: "off", label: "Manually" }, { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }]} /></label>
        </div>
        <div className="row between wrap">
          <span className="hint">{hasCenter ? "Centred on the business. Change the centre per item later by clicking the map." : "No address on file: add one to the brand, or set a centre per item by clicking the map."} {checks ? `${checks.toLocaleString()} checks per run.` : ""}</span>
          <span className="row" style={{ gap: 8 }}><Switch on={now} onChange={setNow} label="Run now" /><span className="hint">Run now</span></span>
        </div>
      </div>
    </Modal>
  );
}
