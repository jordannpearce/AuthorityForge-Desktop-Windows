import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { openExternal } from "../../lib/secure";
import type { GitHubRepo } from "../../lib/types";
import { Field, Panel, Spinner, Switch, useAction, useLoad, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";

/** Connect GitHub: Sign in with GitHub (when the server has it) or paste a personal access token. */
export function GitHubConnect({ onChange }: { onChange?: () => void }) {
  const { data, reload } = useLoad(() => api.github(), []);
  const [token, setToken] = useState("");
  const [waiting, setWaiting] = useState(false);
  const { busy, run } = useAction();
  usePoll(waiting && !data?.connected, async () => { await reload(); }, 4000);
  useEffect(() => { if (waiting && data?.connected) { setWaiting(false); onChange?.(); } }, [waiting, data?.connected, onChange]);
  if (!data) return <Spinner />;
  if (data.connected) {
    return (
      <div className="row between">
        <div><b>Connected as {data.login}</b><div className="hint">{data.kind === "token" ? "With a personal access token" : "With Sign in with GitHub"}</div></div>
        <button className="btn ghost sm" disabled={!!busy} onClick={() => { if (window.confirm("Disconnect GitHub? Pushing sites will need it again.")) void run("off", async () => { await api.githubDisconnect(); await reload(); onChange?.(); }, "GitHub disconnected"); }}>Disconnect</button>
      </div>
    );
  }
  return (
    <div className="stack">
      {data.oauth && (
        <div className="row">
          <button className="btn primary" disabled={!!busy} onClick={() => void run("oauth", async () => { const r = await api.githubConnect(); await openExternal(r.url); setWaiting(true); })}><Icon name="external" size={15} />Sign in with GitHub</button>
          {waiting && <span className="hint"><Spinner /> Finish in your browser…</span>}
        </div>
      )}
      <div className="label" style={{ marginTop: data.oauth ? 6 : 0 }}>{data.oauth ? "Or paste a token" : "Paste a GitHub token"}</div>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div style={{ flex: 1 }}><Field label="Personal access token" type="password" autoComplete="off" placeholder="ghp_… or github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} /></div>
        <button className="btn" disabled={!!busy || token.trim().length < 20} onClick={() => void run("tok", async () => { await api.githubToken(token.trim()); setToken(""); await reload(); onChange?.(); }, "GitHub connected")}>{busy === "tok" ? <Spinner /> : "Connect"}</button>
      </div>
      <div className="hint">github.com → Settings → Developer settings → Personal access tokens. A classic token needs the <span className="code">repo</span> scope; a fine-grained one needs Contents and Administration (read &amp; write) on the repositories, and Pages to publish.</div>
    </div>
  );
}

/** Settings → GitHub. */
export function GitHubSettings() {
  return (
    <Panel title="GitHub">
      <p className="muted" style={{ marginTop: 0 }}>Used by the Web Designer to create repositories and push your websites.</p>
      <GitHubConnect />
    </Panel>
  );
}

/** Admin → user: the Web Designer add-on, their GitHub connection, and making a repo in their account. */
export function UserWebDesigner({ uid }: { uid: string }) {
  const { data, reload } = useLoad(() => api.admin.userGitHub(uid), [uid]);
  const [f, setF] = useState({ name: "", description: "", priv: true });
  const [made, setMade] = useState<GitHubRepo | null>(null);
  const { busy, run } = useAction();
  if (!data) return <div className="hint"><Spinner /> Loading Web Designer…</div>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="label">Web Designer &amp; GitHub</div>
      <Switch on={data.webdesigner} disabled={!!busy} label="Web Designer" onChange={(v) => void run("wd", async () => { await api.admin.updateUser(uid, { webdesigner: v }); await reload(); }, v ? "Web Designer turned on — the tab shows for them" : "Web Designer turned off")} />
      <div className="hint">{data.github.connected ? <>GitHub: connected as <b>{data.github.login}</b></> : "GitHub: not connected yet (they connect it in Settings → GitHub)."}</div>
      {data.github.connected && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="row" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 180 }}><Field label="New repository in their GitHub" placeholder="joes-plumbing-site" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div style={{ flex: 1, minWidth: 180 }}><Field label="Description (optional)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
            <label className="row" style={{ gap: 6, paddingBottom: 10 }}><Switch on={f.priv} onChange={(v) => setF({ ...f, priv: v })} />Private</label>
            <button className="btn sm" style={{ marginBottom: 6 }} disabled={!!busy || !f.name.trim()} onClick={() => void run("repo", async () => { const r = await api.admin.userCreateRepo(uid, f.name, f.description, f.priv); setMade(r.repo); setF({ name: "", description: "", priv: true }); }, "Repository created")}>{busy === "repo" ? <Spinner /> : "Create"}</button>
          </div>
          {made && <div className="hint"><Icon name="check" size={12} /> Created <a href="#" onClick={(e) => { e.preventDefault(); void openExternal(made.html_url); }}>{made.full_name}</a></div>}
        </div>
      )}
    </div>
  );
}
