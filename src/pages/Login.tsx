import { useState, type FormEvent } from "react";
import { useSession } from "../lib/session";
import { Logo } from "../components/Icon";
import { Spinner } from "../components/ui";
import { openExternal } from "../lib/secure";
import { apiUrl } from "../lib/api";

export default function Login() {
  const { signIn } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-hero">
        <div className="row"><Logo size={32} /><b style={{ fontSize: 16 }}>AuthorityForge</b></div>
        <div>
          <div className="label" style={{ marginBottom: 18 }}>Brand authority for search, maps &amp; AI</div>
          <h1>Own your <span className="serif">brand</span> everywhere people search.</h1>
          <p className="muted" style={{ maxWidth: 460, fontSize: 15, marginTop: 18 }}>
            See how your brand shows up across Google Search, Google Maps, AI Overviews, AI Mode and Gemini —
            and exactly what to build next.
          </p>
        </div>
        <div className="row wrap" style={{ gap: 28 }}>
          {[["Search", "footprint"], ["Maps", "presence"], ["AI", "visibility"]].map(([a, b]) => (
            <div key={a}>
              <div className="mono" style={{ fontSize: 20, fontWeight: 600 }}>{a}</div>
              <div className="label">{b}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="auth-form">
        <form onSubmit={submit} className="stack-lg">
          <div>
            <h2 style={{ fontSize: 26 }}>Sign in</h2>
            <p className="muted" style={{ margin: "6px 0 0" }}>Sign in with your AuthorityForge account.</p>
          </div>
          {error && <div className="callout bad">{error}</div>}
          <label className="field">
            <span>Email</span>
            <input className="input" type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="field">
            <span>Password</span>
            <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button className="btn primary block" style={{ height: 42 }} disabled={busy}>
            {busy ? <Spinner /> : "Sign in"}
          </button>
          <p className="faint" style={{ fontSize: 12, margin: 0 }}>
            <a href="#" style={{ color: "var(--accent)" }} onClick={(e) => { e.preventDefault(); void openExternal(apiUrl() + "/account/password"); }}>Forgot your password?</a>
            {" · "}Need an account? <a href="#" style={{ color: "var(--accent)" }} onClick={(e) => { e.preventDefault(); void openExternal("https://authorityforge.org/#pricing"); }}>Subscribe on authorityforge.org</a>
          </p>
        </form>
      </div>
    </div>
  );
}
