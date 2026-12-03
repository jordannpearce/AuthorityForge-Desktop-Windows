import { useMemo, useState } from "react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { fmtDate, gradeLabel, timeAgo } from "../../lib/format";
import { Bar, Empty, Panel, ScoreRing, Spinner, useAction } from "../../components/ui";
import { Icon } from "../../components/Icon";
import type { Audit, Signal } from "../../lib/types";
import { Ext, type TabProps } from "./common";
import MentionsPanel from "./Mentions";

function Trend({ audits }: { audits: Audit[] }) {
  const pts = [...audits].reverse();
  if (pts.length < 2) return <p className="muted" style={{ margin: 0 }}>Run a few checks to see the trend.</p>;
  const w = 520, h = 120, pad = 8;
  const x = (i: number) => pad + (i * (w - pad * 2)) / (pts.length - 1);
  const y = (s: number) => h - pad - (s / 100) * (h - pad * 2);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height: 120 }} role="img" aria-label="Authority score trend">
        {[25, 50, 75].map((g) => <line key={g} x1={pad} x2={w - pad} y1={y(g)} y2={y(g)} stroke="var(--border)" />)}
        <path d={d} fill="none" stroke="var(--accent-ink)" strokeWidth={2.2} strokeLinejoin="round" />
        {pts.map((p, i) => <circle key={p.id} cx={x(i)} cy={y(p.score)} r={3.2} fill="var(--accent-ink)"><title>{`${p.score} · ${fmtDate(p.created_at)}`}</title></circle>)}
      </svg>
      <div className="row between faint" style={{ fontSize: 11 }}><span>{fmtDate(pts[0].created_at)}</span><span>{fmtDate(pts[pts.length - 1].created_at)}</span></div>
    </div>
  );
}

function SignalRow({ s }: { s: Signal }) {
  const icon = s.pass === true ? <Icon name="check" size={16} className="good" /> : s.pass === false ? <Icon name="x" size={16} className="bad" /> : <span className="faint">–</span>;
  return (
    <div className="signal">
      <div style={{ paddingTop: 2 }}>{icon}</div>
      <div style={{ minWidth: 0 }}>
        <div className="row between"><b style={{ fontWeight: 600 }}>{s.label}</b><span className="faint mono" style={{ fontSize: 11 }}>{s.weight} pts</span></div>
        {s.detail && <div className="muted selectable" style={{ fontSize: 13 }}>{s.detail}</div>}
        {s.pass === false && s.fix && <div className="hint" style={{ marginTop: 4 }}><b className="warn">Fix:</b> {s.fix}</div>}
      </div>
    </div>
  );
}

export default function Overview({ b, reload }: TabProps) {
  const { can } = useSession();
  const { busy, run } = useAction();
  const latest = b.audits[0];
  const r = latest?.result;
  const [pillar, setPillar] = useState<string>("all");
  const fixes = useMemo(() => (r?.signals ?? []).filter((s) => s.pass === false).sort((a, z) => z.weight - a.weight), [r]);
  const shown = (r?.signals ?? []).filter((s) => pillar === "all" || s.pillar === pillar);
  const br = b.brand;

  const check = can("run_checks") && (
    <button className="btn primary" disabled={!!busy || !br.website} onClick={() => run("check", async () => { await api.runCheck(br.id); await reload(); }, "Authority check complete")}>
      {busy === "check" ? <><Spinner /> Checking…</> : <><Icon name="play" size={14} />{latest ? "Re-check" : "Run authority check"}</>}
    </button>
  );

  if (!r) {
    return (
      <div className="panel">
        <Empty title="No authority check yet" action={check}>
          {br.website ? "A check reads the website, schema, maps data, AI crawler access, citations, footprint and backlinks — then scores seven pillars." : "Add a website to this brand to run a check."}
        </Empty>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.6fr)", gap: 16 }}>
        <Panel>
          <div className="row" style={{ gap: 20 }}>
            <ScoreRing score={r.score} size={132} />
            <div className="stack" style={{ gap: 6 }}>
              <div className="label">Authority score</div>
              <h2><span className="serif" style={{ fontSize: 30 }}>{gradeLabel(r.score)}</span></h2>
              <div className="muted" style={{ fontSize: 13 }}>Grade {r.grade} · checked {timeAgo(latest.created_at)}</div>
              {!r.reached && <div className="callout warn" style={{ padding: "6px 10px", fontSize: 12 }}>The website didn't respond — site signals scored as missing.</div>}
              <div style={{ marginTop: 6 }}>{check}</div>
            </div>
          </div>
        </Panel>
        <Panel title="Trend"><Trend audits={b.audits} /></Panel>
      </div>

      <Panel title={`Pillars (${r.pillars.length} of 7 scored)`}>
        <div className="grid cols-2" style={{ gap: "14px 28px" }}>
          {r.pillars.map((p) => (
            <div key={p.key} className="click" style={{ cursor: "pointer" }} onClick={() => setPillar(p.key)}>
              <div className="row between"><b>{p.label}</b><span className="mono">{p.score}</span></div>
              <Bar value={p.score} />
              <div className="hint" style={{ marginTop: 4 }}>{p.blurb}</div>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.4fr) minmax(0,1fr)", gap: 16 }}>
        <Panel title={`Top fixes (${fixes.length})`}>
          {fixes.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nothing failing. Nice work.</p> : (
            <div>{fixes.slice(0, 12).map((s) => <SignalRow key={s.id} s={s} />)}</div>
          )}
        </Panel>
        <Panel title="Business facts">
          <div className="list">
            {[
              ["Name", br.name], ["Website", br.website ? <Ext url={br.website} max={34} /> : "—"], ["Phone", br.phone || "—"],
              ["Address", br.hide_address ? "Service area (hidden)" : [br.street, br.city, br.state_iso, br.postal_code].filter(Boolean).join(", ") || "—"],
              ["Category", br.category || "—"],
              ["Rating", br.rating !== null ? `★ ${br.rating} (${br.reviews ?? 0} reviews)` : "—"],
              ["Service cities", br.service_cities?.length ? br.service_cities.join(" · ") : "—"],
              ["Knowledge graph", r.knowledgeGraph ? Object.entries(r.knowledgeGraph).map(([k, v]) => `${k}: ${v}`).join(" · ") : "Not found"],
              ["sameAs profiles", r.sameAs?.length ? `${r.sameAs.length} linked` : "None"],
            ].map(([k, v]) => (
              <div key={String(k)} className="list-item" style={{ alignItems: "flex-start" }}>
                <span className="label" style={{ width: 120, flex: "none", fontSize: 10, paddingTop: 3 }}>{k}</span>
                <span className="selectable" style={{ minWidth: 0, wordBreak: "break-word" }}>{v}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <MentionsPanel brandId={br.id} />

      <Panel title="Every signal" action={
        <div className="subtabs" style={{ margin: 0 }}>
          <button className={`chip ${pillar === "all" ? "on" : ""}`} onClick={() => setPillar("all")}>All</button>
          {r.pillars.map((p) => <button key={p.key} className={`chip ${pillar === p.key ? "on" : ""}`} onClick={() => setPillar(p.key)}>{p.label}</button>)}
        </div>
      }>
        {shown.map((s) => <SignalRow key={s.id} s={s} />)}
      </Panel>
    </div>
  );
}
