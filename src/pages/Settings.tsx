import { useEffect, useState } from "react";
import { api, apiUrl, setApiUrl } from "../lib/api";
import { useSession } from "../lib/session";
import { useTheme, type ThemePref } from "../lib/theme";
import { appVersion, openExternal } from "../lib/secure";
import { useUpdates } from "../lib/updates";
import { cap } from "../lib/format";
import { Field, Panel, Pill, Spinner, Switch, useAction, useLoad, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { timeAgo } from "../lib/format";
import type { KeyProvider, KeyStatus } from "../lib/types";
import { PublishingAccounts } from "./brand/Studio";
import { BillingPanel } from "./Billing";
import { GitHubSettings } from "./webdesigner/GitHubConnect";
import { DownloadsPanel } from "./settings/DownloadsPanel";
import { CreditsPanel } from "./settings/CreditsPanel";

export default function Settings() {
  const { user, plan, signOut, replaceToken, can, refresh, config } = useSession();
  const { pref, setPref } = useTheme();
  const toast = useToast();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState("");
  const [server, setServer] = useState(apiUrl());

  useEffect(() => { void appVersion().then(setVersion); }, []);

  async function changePw() {
    setBusy(true);
    try {
      const r = await api.changePassword(cur, next);
      if (r.token) await replaceToken(r.token);
      setCur("");
      setNext("");
      toast("Password updated");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't update password.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="page-head">
        <div>
          <div className="label">Settings</div>
          <h1 style={{ marginTop: 6 }}>Make it <span className="serif">yours</span></h1>
        </div>
      </div>

      <div className="stack-lg">
        {user?.role !== "staff" && <CreditsPanel />}
        <DownloadsPanel />
        {config?.addons?.webdesigner && user?.role !== "staff" && <GitHubSettings />}
        <Panel title="Appearance">
          <div className="row between">
            <div><div style={{ fontWeight: 500 }}>Theme</div><div className="faint" style={{ fontSize: 12 }}>Dark is the AuthorityForge default.</div></div>
            <div className="segmented">
              {(["dark", "light", "system"] as ThemePref[]).map((t) => (
                <button key={t} className={pref === t ? "on" : ""} onClick={() => setPref(t)}>{cap(t)}</button>
              ))}
            </div>
          </div>
        </Panel>

        <BillingPanel />

        <Panel title="Account">
          <div className="grid cols-2" style={{ marginBottom: 16 }}>
            <div><div className="label">Email</div><div style={{ marginTop: 4 }}>{user?.email}</div></div>
            <div><div className="label">Plan</div><div style={{ marginTop: 4 }}>{user?.role === "admin" ? "Admin" : user?.role === "staff" ? "Staff (view only)" : plan?.name ?? cap(user?.plan ?? "")}</div></div>
          </div>
          <hr className="divider" />
          <div className="grid cols-2">
            <Field label="Current password" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
            <Field label="New password" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div className="row" style={{ marginTop: 14, justifyContent: "space-between" }}>
            <button className="btn danger" onClick={() => void signOut()}>Sign out</button>
            <button className="btn primary" disabled={busy || !cur || next.length < 8} onClick={changePw}>{busy ? <Spinner /> : "Change password"}</button>
          </div>
        </Panel>

        {can("share_reports") && <EmailSending onChange={() => void refresh()} />}
        <GoogleAccounts />
        {config?.studio && <PublishingAccounts />}
        {can("own_keys") && <ApiConnections onChange={() => void refresh()} />}

        {user?.role === "admin" && (
          <Panel title="Server (advanced)">
            <div className="stack">
              <Field label="API address" value={server} onChange={(e) => setServer(e.target.value)} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button className="btn ghost" onClick={() => { setApiUrl(null); setServer(apiUrl()); toast("Reset to default"); }}>Reset</button>
                <button className="btn" onClick={() => { setApiUrl(server); toast("Saved. Sign in again to use the new server."); void signOut(); }}>Save &amp; sign out</button>
              </div>
            </div>
          </Panel>
        )}

        <UpdatesPanel version={version} />

        <div className="faint row between" style={{ fontSize: 12 }}>
          <span>AuthorityForge for Windows</span>
          <span className="mono">v{version}</span>
        </div>
      </div>
    </div>
  );
}

const FIELD_LABEL: Record<string, string> = {
  apiToken: "API token", serpZone: "SERP API zone name", browserUser: "Browser API username", browserPass: "Browser API password",
  resiUser: "Residential proxy username", resiPass: "Residential proxy password", geminiDataset: "Gemini dataset ID", grokDataset: "Grok dataset ID",
  login: "API login", password: "API password", apiKey: "API key", model: "Model (blank = default)",
  accessKeyId: "Access key ID", secretAccessKey: "Secret access key", region: "Region (blank = us-east-1)",
};
const SECRET = new Set(["apiToken", "browserPass", "resiPass", "password", "apiKey", "secretAccessKey"]);

/** Bring-your-own provider accounts. The only screen that names the providers. */
function EmailSending({ onChange }: { onChange: () => void }) {
  const { data, setData } = useLoad(() => api.emailSender().catch(() => null));
  const { busy, run } = useAction();
  const [key, setKey] = useState("");
  const [from, setFrom] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  if (!data) return null;
  const f = from ?? data.from;
  const rt = reply ?? data.replyTo;
  return (
    <Panel title="Email sending">
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>
          Reports you email go out from your own <b>Resend</b> account, so they come from your domain and replies come to you.
          In Resend, verify your domain, then create an API key with "Sending access" and paste it here.
        </p>
        <div className="row wrap" style={{ gap: 8 }}>
          {data.connected ? <Pill tone="good" dot>Connected · {data.hint}</Pill> : <Pill dot>Not connected</Pill>}
          {data.testedOk === true && <Pill tone="good">Test email delivered</Pill>}
          {data.testedOk === false && <Pill tone="bad">Last test failed</Pill>}
          {!data.connected && data.platform && <span className="hint">Until you connect, reports are sent from AuthorityForge's address with replies to you.</span>}
        </div>
        <div className="grid cols-2">
          <Field label={data.connected ? "Resend API key (leave blank to keep)" : "Resend API key"} type="password" autoComplete="off" placeholder="re_…" value={key} onChange={(e) => setKey(e.target.value)} />
          <Field label="Send from" placeholder="Your Business <reports@yourdomain.com>" value={f} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <Field label="Reply-to (optional)" placeholder="you@yourdomain.com" value={rt} onChange={(e) => setReply(e.target.value)} />
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={() => void openExternal("https://resend.com/domains")}><Icon name="external" size={13} />Open Resend</button>
          {data.connected && <button className="btn ghost" disabled={!!busy} onClick={() => run("rm", async () => { setData(await api.deleteEmailSender()); onChange(); }, "Disconnected")}>Disconnect</button>}
          {data.connected && <button className="btn" disabled={!!busy} onClick={() => run("t", async () => setData(await api.testEmailSender()), "Test email sent to you")}>{busy === "t" ? <Spinner /> : <Icon name="mail" size={13} />}Send test</button>}
          <button className="btn primary" disabled={!!busy || (!data.connected && !key.trim()) || !f.trim()} onClick={() => run("save", async () => {
            setData(await api.saveEmailSender({ apiKey: key, from: f, replyTo: rt })); setKey(""); setFrom(null); setReply(null); onChange();
          }, "Saved")}>{busy === "save" ? <Spinner /> : "Save"}</button>
        </div>
      </div>
    </Panel>
  );
}

function ApiConnections({ onChange }: { onChange: () => void }) {
  const { data, reload, loading } = useLoad(() => api.keys());
  const [open, setOpen] = useState<string | null>(null);
  if (loading && !data) return <Panel title="Your API connections"><Spinner /></Panel>;
  if (!data?.allowed) return null;
  const status = new Map((data.keys ?? []).map((k) => [k.provider, k]));
  return (
    <Panel title="Your API connections">
      <p className="muted" style={{ marginTop: 0 }}>Connect your own provider accounts and AuthorityForge will use them for your checks instead of ours. Keys are encrypted on the server and never shown again.</p>
      <div className="list">
        {[...(data.providers ?? [])].sort((a, b) => Number(!!data.unavailable?.[a.id] || !!data.blocked?.[a.id]) - Number(!!data.unavailable?.[b.id] || !!data.blocked?.[b.id])).map((p) => (
          <ProviderRow key={p.id} p={p} k={status.get(p.id)} off={!!data.unavailable?.[p.id] || !!data.blocked?.[p.id]} support={data.support || "support@info.authorityforge.org"}
            open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onChange={async () => { await reload(); onChange(); }} />
        ))}
      </div>
    </Panel>
  );
}

function ProviderRow({ p, k, off, support, open, onToggle, onChange }: { p: KeyProvider; k?: KeyStatus; off?: boolean; support: string; open: boolean; onToggle: () => void; onChange: () => Promise<void> }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const fields = [...p.fields, ...p.optional];
  return (
    <div style={{ padding: "12px 0", borderBottom: "1px solid var(--border)", opacity: off ? 0.55 : undefined }}>
      <div className="row between">
        <div style={{ minWidth: 0 }}>
          <div className="row" style={{ gap: 8 }}><b>{p.name}</b>{off ? <Pill>Not available</Pill> : k?.connected ? (k.testedOk === false ? <Pill tone="bad">Test failed</Pill> : <Pill tone="good" dot>Connected</Pill>) : <Pill>Not connected</Pill>}</div>
          {p.about && <div className="hint">{p.about}</div>}
          <div className="hint"><b>Used for:</b> {p.use}</div>
          {k?.connected && !off && <div className="hint mono">{k.hint}{k.testedAt ? ` · tested ${timeAgo(k.testedAt)}` : ""}</div>}
          {off && <div className="hint" style={{ marginTop: 4 }}>Not available on your account. To turn it on, contact the AuthorityForge support department at{" "}
            <a className="selectable" href={`mailto:${support}`} onClick={(e) => { e.preventDefault(); void openExternal(`mailto:${support}`); }}>{support}</a>.</div>}
        </div>
        {!off && <div className="row">
          {k?.connected && <Switch on={k.enabled} label="Use this connection" onChange={(v) => void run("t", async () => { await api.toggleKey(p.id, v); await onChange(); })} />}
          <button className="btn sm" onClick={onToggle}>{k?.connected ? "Update" : "Connect"}</button>
        </div>}
      </div>
      {open && !off && (
        <div className="stack" style={{ marginTop: 12 }}>
          {p.getKey && <div className="hint"><b>Where to get it:</b> {p.getKey}</div>}
          <div className="grid cols-2">
            {fields.map((f) => (
              <Field key={f} label={`${FIELD_LABEL[f] ?? f}${p.optional.includes(f) ? " (optional)" : ""}`} type={SECRET.has(f) ? "password" : "text"} autoComplete="off"
                value={vals[f] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f]: e.target.value }))} />
            ))}
          </div>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            {k?.connected && <button className="btn ghost" disabled={!!busy} onClick={() => run("d", async () => { await api.deleteKey(p.id); await onChange(); onToggle(); }, "Disconnected")}><Icon name="trash" size={13} />Disconnect</button>}
            {k?.connected && <button className="btn" disabled={!!busy} onClick={() => run("test", async () => { const r = await api.testKey(p.id); await onChange(); if (!r.ok) throw new Error(r.message || "Test failed."); return r; }, (r) => r.message || "Connection works")}>{busy === "test" ? <Spinner /> : "Test"}</button>}
            <button className="btn primary" disabled={!!busy || p.fields.some((f) => !vals[f])} onClick={() => run("s", async () => { await api.saveKey(p.id, vals); setVals({}); await onChange(); }, "Saved")}>{busy === "s" ? <Spinner /> : "Save"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Google accounts connected for Search Console. */
function GoogleAccounts() {
  const { config } = useSession();
  const { data, reload } = useLoad(() => api.googleConnections().catch(() => null));
  const { busy, run } = useAction();
  if (!config?.searchConsole || !data) return null;
  return (
    <Panel title="Google Search Console">
      <p className="muted" style={{ marginTop: 0 }}>Google accounts connected for official index checks. Pick which property each brand uses on its Site crawl tab.</p>
      {data.connections.length === 0 ? <div className="hint">No Google accounts connected yet. Connect one from a brand's Site crawl tab.</div> : (
        <div className="list">
          {data.connections.map((c) => (
            <div key={c.id} className="list-item">
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{c.email || "Google account"}</b>
                <div className="hint">Connected {timeAgo(c.created_at)}{c.last_error ? ` · ${c.last_error}` : ""}</div>
              </div>
              <button className="btn ghost sm" disabled={!!busy} onClick={() => run("d" + c.id, async () => { await api.deleteGoogleConnection(c.id); await reload(); }, "Disconnected")}><Icon name="trash" size={13} />Disconnect</button>
            </div>
          ))}
        </div>
      )}
      {data.serviceAccount && <div className="hint" style={{ marginTop: 10 }}>Service account: <span className="code selectable">{data.serviceAccount}</span></div>}
    </Panel>
  );
}

function UpdatesPanel({ version }: { version: string }) {
  const u = useUpdates();
  if (u.phase === "unsupported") {
    return (
      <Panel title="Updates">
        <div className="hint">This copy updates through the Microsoft Store (or is a development build). Current version {version}.</div>
      </Panel>
    );
  }
  return (
    <Panel title="Updates">
      <div className="row between wrap" style={{ gap: 12 }}>
        <div>
          <div>Version <span className="mono">{version}</span></div>
          <div className="hint">
            {u.phase === "checking" && "Checking for updates…"}
            {u.phase === "uptodate" && "You're on the latest version."}
            {u.phase === "available" && `Version ${u.version} is ready to install.`}
            {u.phase === "downloading" && `Downloading ${u.version}… ${u.progress}%`}
            {u.phase === "ready" && "Installing — the app will restart."}
            {u.phase === "error" && `Couldn't update: ${u.error}`}
            {u.phase === "idle" && "AuthorityForge checks for updates automatically."}
            {u.lastChecked && u.phase !== "checking" ? ` Last checked ${timeAgo(u.lastChecked.toISOString())}.` : ""}
          </div>
          {u.phase === "available" && u.notes && <div className="hint" style={{ marginTop: 6, whiteSpace: "pre-wrap" }}>{u.notes}</div>}
        </div>
        <div className="row">
          {u.phase === "available" ? <button className="btn primary" onClick={() => void u.install()}>Update &amp; restart</button>
            : <button className="btn" disabled={u.phase === "checking" || u.phase === "downloading" || u.phase === "ready"} onClick={() => void u.check(true)}>{u.phase === "checking" ? <Spinner /> : "Check for updates"}</button>}
        </div>
      </div>
    </Panel>
  );
}
