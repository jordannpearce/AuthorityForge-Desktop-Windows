import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { openExternal } from "../lib/secure";
import { cap, fmtDate, timeAgo } from "../lib/format";
import type { BillingInfo } from "../lib/types";
import { Empty, ErrorNote, Field, PageLoader, Panel, Pill, Select, Spinner, Switch, useAction, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";

const money = (b: BillingInfo) => (b.price != null ? `$${b.price % 1 ? b.price.toFixed(2) : b.price}${b.period === "yr" ? " / year" : b.period === "mo" ? " / month" : ""}` : "");
const isTrouble = (s: string) => s === "on_hold" || s === "past_due";

/** Reload billing (and the plan) when the user comes back from the browser. */
function useRefocus(fn: () => void) {
  useEffect(() => {
    const on = () => fn();
    window.addEventListener("focus", on);
    return () => window.removeEventListener("focus", on);
  }, [fn]);
}

export function BillingPanel() {
  const { user, refresh } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.billing());
  const { busy, run } = useAction();
  useRefocus(() => { void reload(); void refresh(); });
  if (user?.role !== "user") return null;
  if (loading && !data) return <Panel title="Billing"><Spinner /></Panel>;
  if (error && !data) return <Panel title="Billing"><ErrorNote text={error} onRetry={reload} /></Panel>;
  if (!data || (!data.enabled && data.status === "none")) return null;
  const go = (kind: "portal" | "checkout") => run(kind, async () => {
    const r = kind === "portal" ? await api.billingPortal() : await api.billingCheckout();
    await openExternal(r.url);
  }, "Opened in your browser");
  const st = data.status;
  const active = st === "active" || isTrouble(st);
  const until = data.paidUntil ? fmtDate(String(data.paidUntil)) : "";
  return (
    <Panel title={<span>Billing {data.testMode && <Pill tone="warn">Test mode</Pill>}</span>}>
      <div className="stack">
        <div className="row between wrap" style={{ gap: 12 }}>
          <div>
            <div style={{ fontWeight: 600 }}>{data.planName || "AuthorityForge"} {money(data) && <span className="muted" style={{ fontWeight: 400 }}>· {money(data)}</span>}{data.member && <> <Pill tone="good">Learning Center member price</Pill></>}</div>
            <div className="hint" style={{ marginTop: 4 }}>
              {st === "active" && !data.cancelAtEnd && data.renews && <>Renews {fmtDate(data.renews)}</>}
              {st === "active" && data.cancelAtEnd && <>Cancels on {fmtDate(data.renews ?? undefined)} — you keep full access until then.</>}
              {isTrouble(st) && <span className="bad">Your last payment didn't go through. Update your card to keep your plan.</span>}
              {st === "cancelled" && (until ? <>Cancelled — full access until {until}.</> : <>Cancelled.</>)}
              {(st === "expired" || st === "failed" || st === "paused") && <>Your subscription has ended. Your brands and history are kept — subscribe again any time.</>}
              {st === "none" && <>You're not subscribed yet.</>}
            </div>
          </div>
          <div>{active ? <Pill tone={isTrouble(st) ? "bad" : data.cancelAtEnd ? "warn" : "good"} dot>{isTrouble(st) ? "Payment failed" : data.cancelAtEnd ? "Cancelling" : "Active"}</Pill>
            : st !== "none" && <Pill>{cap(st)}</Pill>}</div>
        </div>
        {data.brands && (data.brands.price > 0 || data.brands.extra > 0) && (
          <div className="hint">{data.brands.brands} brand{data.brands.brands === 1 ? "" : "s"} · {data.brands.included} included
            {data.brands.extra > 0 && <> · {data.brands.extra} extra × ${data.brands.price.toFixed(2)}/month = <b>${(data.brands.extra * data.brands.price).toFixed(2)}/month</b>{data.brands.subscribed ? " on your subscription" : ""}</>}
            {data.brands.extra === 0 && data.brands.price > 0 && <> · each brand after that is ${data.brands.price.toFixed(2)}/month</>}</div>
        )}
        <div className="row wrap" style={{ gap: 8 }}>
          {data.canManage && <button className={`btn ${isTrouble(st) ? "primary" : ""}`} disabled={!!busy} onClick={() => go("portal")}>
            {busy === "portal" ? <Spinner /> : <Icon name="external" size={14} />}{isTrouble(st) ? "Update card" : "Manage billing"}</button>}
          {!active && data.enabled && <button className="btn primary" disabled={!!busy} onClick={() => go("checkout")}>
            {busy === "checkout" ? <Spinner /> : <Icon name="sparkle" size={14} />}{st === "none" ? "Subscribe" : "Subscribe again"}{money(data) ? ` · ${money(data)}` : ""}</button>}
          <button className="btn ghost" disabled={loading} onClick={() => { void reload(); void refresh(); }}>Refresh</button>
        </div>
        <div className="hint">{data.canManage ? "Manage billing opens your secure billing page in the browser: change card, download invoices, or cancel." : "Checkout opens in your browser. Your plan updates here as soon as the payment goes through."}</div>
      </div>
    </Panel>
  );
}

/** A banner across the app when a payment failed or the subscription ended. */
export function BillingBanner() {
  const { user } = useSession();
  const { data } = useLoad(() => (user && user.role === "user" ? api.billing() : Promise.resolve(null)), [user?.id]);
  const { busy, run } = useAction();
  const [hidden, setHidden] = useState(false);
  if (!data || hidden) return null;
  const trouble = isTrouble(data.status);
  const ended = data.status === "expired" || data.status === "failed" || (data.status === "cancelled" && (!data.paidUntil || new Date(String(data.paidUntil)) < new Date(new Date().toDateString())));
  if (!trouble && !ended) return null;
  return (
    <div className="update-banner" style={trouble ? { background: "color-mix(in srgb, var(--danger) 12%, transparent)", borderColor: "color-mix(in srgb, var(--danger) 40%, transparent)" } : undefined}>
      <Icon name={trouble ? "alert" : "sparkle"} size={16} />
      <div style={{ flex: 1 }}>
        {trouble ? <><b>Your last payment didn't go through.</b> Update your card to keep full access.</> : <><b>Your subscription has ended.</b> You can still view everything; subscribe again to run checks and create content.</>}
      </div>
      <button className="btn ghost sm" onClick={() => setHidden(true)}>Later</button>
      <button className="btn primary sm" disabled={!!busy} onClick={() => run("b", async () => {
        const r = trouble && data.canManage ? await api.billingPortal() : await api.billingCheckout();
        await openExternal(r.url);
      }, "Opened in your browser")}>{busy ? <Spinner /> : trouble ? "Update card" : "Subscribe again"}</button>
    </div>
  );
}

/** Admin → Billing: connect the Dodo product, choose plans, see every subscription. */
export function AdminBillingPanel() {
  const { data, error, loading, reload } = useLoad(() => api.admin.billing());
  const plans = useLoad(() => api.admin.plans());
  const { busy, run } = useAction();
  const [f, setF] = useState<null | { productId: string; plan: string; lapsedPlan: string; trialDays: string; holdNew: boolean; downloadUrl: string; memberProductId: string; memberPrice: string; price: string; signupText: string; memberText: string;
    extraBrandAddonId: string; extraBrandPrice: string }>(null);
  useEffect(() => {
    if (data) setF({ ...data.settings, memberProductId: data.settings.memberProductId ?? "", trialDays: String(data.settings.trialDays || 0), memberPrice: String(data.settings.memberPrice || 59), price: String(data.settings.price || ""), signupText: data.settings.signupText ?? "", memberText: data.settings.memberText ?? "",
      extraBrandAddonId: data.settings.extraBrandAddonId ?? "", extraBrandPrice: String(data.settings.extraBrandPrice || 30) });
  }, [data]);
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data || !f) return null;
  const planOpts = (plans.data?.plans ?? []).map((p) => ({ value: p.key, label: p.key === "free" ? "No plan (view-only)" : p.name }));
  const copy = (t: string) => run("copy", () => navigator.clipboard.writeText(t), "Copied");
  const set = <K extends keyof NonNullable<typeof f>>(k: K, v: NonNullable<typeof f>[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const counts = data.subscriptions.reduce<Record<string, number>>((a, s) => ({ ...a, [s.status]: (a[s.status] ?? 0) + 1 }), {});
  return (
    <div className="stack-lg">
      <Panel title="Payments connection">
        <div className="stack">
          <div className="row wrap" style={{ gap: 8 }}>
            <Pill tone={data.connected ? "good" : "bad"} dot>{data.connected ? "API key connected" : "API key missing"}</Pill>
            <Pill tone={data.webhookConnected ? "good" : "bad"} dot>{data.webhookConnected ? "Webhook secret set" : "Webhook secret missing"}</Pill>
            <Pill tone={data.emailReady ? "good" : "warn"} dot>{data.emailReady ? "Welcome emails ready" : "Email not set up"}</Pill>
            {data.connected && <Pill tone={data.testMode ? "warn" : "good"}>{data.testMode ? "Test mode" : "Live mode"}</Pill>}
          </div>
          {(!data.connected || !data.webhookConnected) && <div className="hint">Add <span className="code">DODO_PAYMENTS_API_KEY</span>, <span className="code">DODO_PAYMENTS_WEBHOOK_KEY</span> and <span className="code">DODO_PAYMENTS_ENVIRONMENT</span> (test_mode or live_mode) to the server's variables.</div>}
          <div className="grid cols-2">
            <div><div className="label">Webhook address (paste in Dodo → Developer → Webhooks)</div>
              <div className="row" style={{ gap: 6, marginTop: 4 }}><span className="code selectable truncate">{data.webhookUrl}</span><button className="btn ghost sm" onClick={() => copy(data.webhookUrl)}>Copy</button></div></div>
            <div><div className="label">Website Subscribe link</div>
              <div className="row" style={{ gap: 6, marginTop: 4 }}><span className="code selectable truncate">{data.checkoutUrl}</span><button className="btn ghost sm" onClick={() => copy(data.checkoutUrl)}>Copy</button></div></div>
          </div>
        </div>
      </Panel>

      <Panel title="Subscription settings">
        <div className="stack">
          <div className="grid cols-2">
            <Field label="Dodo product ID (the monthly subscription)" placeholder="pdt_…" value={f.productId} onChange={(e) => set("productId", e.target.value)} />
            <Field label="Subscription price shown in the app ($ / month — match the Dodo product)" type="number" min={0} step="0.01" value={f.price} onChange={(e) => set("price", e.target.value)} />
            <Field label="Free trial (days, 0 = none)" type="number" min={0} max={90} value={f.trialDays} onChange={(e) => set("trialDays", e.target.value)} />
            <label className="field"><span>Plan subscribers get</span><Select value={f.plan} onChange={(v) => set("plan", v)} options={planOpts.length ? planOpts : [{ value: f.plan, label: f.plan }]} /></label>
            <label className="field"><span>Plan when a subscription ends (view-only)</span><Select value={f.lapsedPlan} onChange={(v) => set("lapsedPlan", v)} options={planOpts.length ? planOpts : [{ value: f.lapsedPlan, label: f.lapsedPlan }]} /></label>
            <Field label="Download link in the welcome email" value={f.downloadUrl} onChange={(e) => set("downloadUrl", e.target.value)} />
          </div>
          <hr className="divider" />
          <b>Sign-in screen</b>
          <label className="field"><span>Text under "New to AuthorityForge?" (blank = default; {"{price}"} and {"{memberPrice}"} are filled in)</span>
            <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 70 }} maxLength={600} placeholder="Subscribe in your browser — {price} / month, every feature. Right after you pay we email you a link to set your password, then sign in here."
              value={f.signupText} onChange={(e) => set("signupText", e.target.value)} /></label>
          <Field label="Learning Center link text (blank = default)" maxLength={300} placeholder="Get the {memberPrice} / month member price" value={f.memberText} onChange={(e) => set("memberText", e.target.value)} />
          <hr className="divider" />
          <b>Extra brands</b>
          <div className="grid cols-2">
            <Field label="Price per extra brand / location ($ / month, 0 = no extras)" type="number" min={0} step="0.01" value={f.extraBrandPrice} onChange={(e) => set("extraBrandPrice", e.target.value)} />
            <Field label="Dodo add-on ID for an extra brand" placeholder="adn_…" value={f.extraBrandAddonId} onChange={(e) => set("extraBrandAddonId", e.target.value)} />
          </div>
          <div className="hint">How many brands each plan includes is set per plan under <b>Admin → Plans → Brands included</b>. In Dodo, create an <b>add-on</b> priced at the extra-brand price per month and attach it to your subscription product. When a customer adds a brand past what's included, they confirm the price and the add-on quantity on their subscription goes up (prorated); deleting a brand lowers it. Customers you set up by hand (no Dodo subscription) can't go past their plan's brands — to give one more, open the user in Admin → Users and set <b>Brands allowed</b> (no charge through the app).</div>
          <hr className="divider" />
          <div className="row between wrap" style={{ gap: 8 }}>
            <b>Learning Center member price</b>
            <Pill tone={data.learningCenterConnected ? "good" : "warn"} dot>{data.learningCenterConnected ? "Learning Center linked" : "LEARNING_CENTER_SECRET not set"}</Pill>
          </div>
          <div className="grid cols-2">
            <Field label="Dodo product ID for the member price" placeholder="pdt_… (a separate, lower-priced product)" value={f.memberProductId} onChange={(e) => set("memberProductId", e.target.value)} />
            <Field label="Member price shown in the app ($ / month — match the Dodo product)" type="number" min={0} value={f.memberPrice} onChange={(e) => set("memberPrice", e.target.value)} />
          </div>
          <div className="hint">Only approved Learning Center members can reach this price: the button in the Learning Center sends them here with a signed, 30-minute link locked to their email. They get the same full plan.</div>
          <div className="row" style={{ gap: 8 }}><Switch on={f.holdNew} onChange={(v) => set("holdNew", v)} label="Hold new accounts" />
            <span>Hold new subscribers for my approval <span className="hint">(off = their account is created and the welcome email goes out as soon as they pay)</span></span></div>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button className="btn primary" disabled={!!busy} onClick={() => run("save", async () => { await api.admin.saveBilling({ ...f, trialDays: Number(f.trialDays) || 0, memberPrice: Number(f.memberPrice) || 0, price: Number(f.price) || 0,
              extraBrandPrice: Number(f.extraBrandPrice) || 0 }); await reload(); }, "Billing settings saved")}>{busy === "save" ? <Spinner /> : "Save"}</button>
          </div>
        </div>
      </Panel>

      <Panel title={<span>Subscriptions <span className="faint" style={{ fontWeight: 400 }}>({data.subscriptions.length})</span></span>}
        action={<span className="hint">{Object.entries(counts).map(([k, v]) => `${v} ${k.replace("_", " ")}`).join(" · ")}</span>}>
        {!data.subscriptions.length ? <Empty title="No subscriptions yet">They appear here as soon as someone pays.</Empty> : (
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Customer</th><th>Status</th><th>Next charge</th><th>Account plan</th><th className="num">Brands</th><th>Last update</th><th /></tr></thead>
              <tbody>{data.subscriptions.map((s) => (
                <tr key={s.id}>
                  <td><b>{s.user_name || s.email}</b>{f.memberProductId && s.product_id === f.memberProductId && <> <Pill tone="good">Member price</Pill></>}<div className="hint">{s.email} · <span className="selectable">{s.id}</span></div></td>
                  <td><Pill tone={s.status === "active" ? (s.cancel_at_period_end ? "warn" : "good") : isTrouble(s.status) ? "bad" : undefined}>{s.cancel_at_period_end && s.status === "active" ? "Cancelling" : cap(s.status.replace("_", " "))}</Pill></td>
                  <td className="muted">{s.next_billing_date ? fmtDate(s.next_billing_date) : "—"}</td>
                  <td className="muted">{s.user_plan || (s.user_id ? "—" : "No account")}</td>
                  <td className="num">{s.brands ?? 0}{(s.extra_brands ?? 0) > 0 && <div className="hint">{s.extra_brands} extra billed</div>}</td>
                  <td className="faint">{timeAgo(s.updated_at)}<div className="hint">{s.last_event}</div></td>
                  <td><button className="btn ghost sm" disabled={!!busy} title="Re-read this subscription from Dodo (if a webhook was missed)" onClick={() => run("sync" + s.id, async () => { await api.admin.syncSubscription(s.id); await reload(); }, "Synced")}><Icon name="refresh" size={12} />Sync</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
