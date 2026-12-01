import { useEffect, useState } from "react";
import { api, apiUrl, setApiUrl } from "../lib/api";
import { useSession } from "../lib/session";
import { useTheme, type ThemePref } from "../lib/theme";
import { appVersion } from "../lib/secure";
import { cap } from "../lib/format";
import { Field, Panel, Spinner, useToast } from "../components/ui";

export default function Settings() {
  const { user, signOut } = useSession();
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
      await api.changePassword(cur, next);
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

        <Panel title="Account">
          <div className="grid cols-2" style={{ marginBottom: 16 }}>
            <div><div className="label">Email</div><div style={{ marginTop: 4 }}>{user?.email}</div></div>
            <div><div className="label">Plan</div><div style={{ marginTop: 4 }}>{user?.role === "admin" ? "Admin" : cap(user?.plan ?? "")}</div></div>
          </div>
          <hr className="divider" />
          <div className="grid cols-2">
            <Field label="Current password" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
            <Field label="New password" type="password" autoComplete="new-password" placeholder="At least 10 characters" value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div className="row" style={{ marginTop: 14, justifyContent: "space-between" }}>
            <button className="btn danger" onClick={() => void signOut()}>Sign out</button>
            <button className="btn primary" disabled={busy || !cur || next.length < 10} onClick={changePw}>{busy ? <Spinner /> : "Change password"}</button>
          </div>
        </Panel>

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

        <div className="faint row between" style={{ fontSize: 12 }}>
          <span>AuthorityForge for Windows</span>
          <span className="mono">v{version}</span>
        </div>
      </div>
    </div>
  );
}
