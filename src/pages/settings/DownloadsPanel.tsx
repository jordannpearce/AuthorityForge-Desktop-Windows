import { useEffect, useState } from "react";
import { defaultDownloadDir, downloadPrefs, pickFolder, setDownloadPrefs, showInFolder } from "../../lib/downloads";
import { isTauri } from "../../lib/secure";
import { Panel, Switch } from "../../components/ui";
import { Icon } from "../../components/Icon";

/** Settings → Downloads: where reports, videos, content and exports are saved. */
export function DownloadsPanel() {
  const [p, setP] = useState(downloadPrefs());
  const [def, setDef] = useState("");
  useEffect(() => { void defaultDownloadDir().then(setDef); }, []);
  if (!isTauri) return null;
  const update = (n: typeof p) => { setP(n); setDownloadPrefs(n); };
  const folder = p.dir || def;
  return (
    <Panel title="Downloads">
      <p className="muted" style={{ marginTop: 0 }}>Reports, videos, photos, content and exports are saved here.</p>
      <div className="row between" style={{ gap: 12, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="label">Folder</div>
          <div className="selectable truncate" title={folder} style={{ marginTop: 4 }}>{folder || "Your Downloads folder"}{!p.dir && def ? " (default)" : ""}</div>
        </div>
        <div className="row">
          <button className="btn sm" onClick={() => void pickFolder(folder).then((d) => { if (d) update({ ...p, dir: d }); })}><Icon name="folder" size={14} />Change folder</button>
          {p.dir && <button className="btn ghost sm" onClick={() => update({ ...p, dir: "" })}>Use Downloads</button>}
          {folder && <button className="btn ghost sm" onClick={() => void showInFolder(folder)}>Open</button>}
        </div>
      </div>
      <div style={{ marginTop: 14 }}>
        <Switch on={p.ask} label="Ask where to save each file" onChange={(v) => update({ ...p, ask: v })} />
      </div>
    </Panel>
  );
}
