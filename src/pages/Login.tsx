import { useEffect, useState, type FormEvent } from "react";
import { useSession } from "../lib/session";
import { Logo } from "../components/Icon";
import { Spinner } from "../components/ui";
import { openExternal } from "../lib/secure";
import { api, apiUrl } from "../lib/api";
import type { Pricing } from "../lib/types";

export default function Login() {
  const { signIn } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pricing, setPricing] = useState<Pricing | null>(null);
  useEffect(() => { api.pricing().then(setPricing).catch(() => {}); }, []);
  const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
  const per = pricing?.period === "yr" ? "year" : "month";
  const brandsLine = pricing && pricing.extraBrandPrice > 0
    ? `${pricing.includedBrands} brand${pricing.includedBrands === 1 ? "" : "s"} included, ${money(pricing.extraBrandPrice)} / month for each extra brand or location`
    : "unlimited brands and locations";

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
          </p>
          <hr className="divider" />
          <div className="stack" style={{ gap: 10 }}>
            <div>
              <b>New to AuthorityForge?</b>
              <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>Subscribe in your browser{pricing && pricing.price > 0 ? <> — {money(pricing.price)} / {per}</> : ""}, every feature, {brandsLine}. Right after you pay we email you a link to set your password, then sign in here.</p>
            </div>
            <button type="button" className="btn block" style={{ height: 42 }} onClick={() => void openExternal(apiUrl() + "/v1/billing/checkout")}>Subscribe</button>
            {(!pricing || pricing.member) && <p className="faint" style={{ fontSize: 12, margin: 0 }}>
              Learning Center member? <a href="#" style={{ color: "var(--accent)" }} onClick={(e) => { e.preventDefault(); void openExternal("https://learn.jordanpearce.com/member/authorityforge"); }}>Get the {money(pricing?.memberPrice || 59)} / month member price</a> (sign in to the Learning Center first).
            </p>}
          </div>
        </form>
      </div>
    </div>
  );
}
