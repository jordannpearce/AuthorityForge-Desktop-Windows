import { useState } from "react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { KIND_LABEL, timeAgo } from "../../lib/format";
import type { Footprint } from "../../lib/types";
import { Empty, Kpi, Panel, Pill, Spinner, useAction } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, type TabProps } from "./common";

export default function FootprintTab({ b, reload }: TabProps) {
  const { can } = useSession();
  const { busy, run } = useAction();
  const [fp, setFp] = useState<Footprint | null>(b.footprint);
  const [kind, setKind] = useState("all");
  const s = fp?.summary;
  const kinds = Array.from(new Set((fp?.platforms ?? []).map((p) => p.kind)));
  const plats = (fp?.platforms ?? []).filter((p) => kind === "all" || p.kind === kind);

  return (
    <div className="stack-lg">
      <Panel title="Brand footprint" action={can("run_scans") && (
        <button className="btn primary" disabled={!!busy} onClick={() => run("fp", async () => { const r = await api.footprint(b.brand.id); setFp(r.footprint); void reload(); }, "Footprint updated")}>
          {busy ? <><Spinner /> Scanning…</> : <><Icon name="globe" size={14} />{fp ? "Re-scan" : "Scan footprint"}</>}
        </button>
      )}>
        {!fp ? <Empty title="No footprint scan yet">Finds the brand on 46 platforms — socials, video, Web 2.0s, directories and review sites — from the website, Google and profile checks.</Empty> : (
          <div className="stack">
            {fp.error && <div className="callout warn">{fp.error}</div>}
            <div className="kpis">
              <Kpi label="Socials" value={s?.socials ?? 0} />
              <Kpi label="Web 2.0" value={s?.web2 ?? 0} />
              <Kpi label="Directories" value={s?.directories ?? 0} />
              <Kpi label="Microsites" value={s?.microsites ?? 0} />
              <Kpi label="Mentions" value={s?.mentions ?? 0} />
              <Kpi label="Owned in top 10" value={s?.serpChecked ? s.ownedTop10 : "—"} sub={s?.knowledgePanel ? "Knowledge panel ✓" : "No knowledge panel"} />
            </div>
            <div className="hint">Scanned {timeAgo(fp.checkedAt)}</div>
          </div>
        )}
      </Panel>

      {fp && (
        <Panel title="Platforms" action={<div className="subtabs" style={{ margin: 0 }}>
          <button className={`chip ${kind === "all" ? "on" : ""}`} onClick={() => setKind("all")}>All</button>
          {kinds.map((k) => <button key={k} className={`chip ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>{KIND_LABEL[k] ?? k}</button>)}
        </div>}>
          <div className="platforms">
            {plats.map((p) => {
              const on = p.status === "linked" || p.status === "found";
              return (
                <div key={p.id} className={`platform ${on ? "on" : ""}`} title={p.status}>
                  <Icon name={on ? "check" : p.status === "handle_taken" ? "alert" : "x"} size={14} className={on ? "good" : p.status === "handle_taken" ? "warn" : "faint"} />
                  <span className="truncate" style={{ flex: 1 }}>{p.url ? <Ext url={p.url}>{p.name}</Ext> : p.name}</span>
                </div>
              );
            })}
          </div>
          <div className="hint" style={{ marginTop: 10 }}><Icon name="check" size={12} className="good" /> found · <Icon name="alert" size={12} className="warn" /> handle exists but isn't linked to the brand · <Icon name="x" size={12} /> not found</div>
        </Panel>
      )}

      {fp?.knowledgePanel && (
        <Panel title="Knowledge panel">
          <h3>{fp.knowledgePanel.title}</h3>
          <div className="muted">{fp.knowledgePanel.subtitle}</div>
          {fp.knowledgePanel.description && <p className="selectable">{fp.knowledgePanel.description}</p>}
          <div className="row wrap">{fp.knowledgePanel.profiles.map((u) => <Ext key={u} url={u} max={40} />)}</div>
        </Panel>
      )}

      {fp && fp.items.length > 0 && (
        <Panel title={`Everything found (${fp.items.length})`}>
          <div className="table-wrap" style={{ maxHeight: 480, overflow: "auto" }}>
            <table className="table compact">
              <thead><tr><th>Platform</th><th>Type</th><th>URL</th><th>Found via</th><th>Status</th></tr></thead>
              <tbody>{fp.items.map((i) => (
                <tr key={i.url}><td><b>{i.title && (i.platform === "mention" || i.platform === "microsite") ? i.title : i.platform}</b></td>
                  <td>{KIND_LABEL[i.kind] ?? i.kind}</td><td><Ext url={i.url} max={50} /></td><td className="muted">{i.via}{i.rank ? ` #${i.rank}` : ""}</td>
                  <td><Pill tone={i.status === "linked" ? "good" : i.status === "found" ? "good" : "warn"}>{i.status === "handle_taken" ? "Unlinked handle" : i.status}</Pill></td></tr>
              ))}</tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
