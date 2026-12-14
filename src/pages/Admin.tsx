import { Fragment, useState } from "react";
import { UserWebDesigner } from "./webdesigner/GitHubConnect";
import { useNavigate } from "react-router-dom";
import { ApisPanel, UserApiAccess } from "./AdminApis";
import { AdminCreditsPanel, UserBillingMode, UserCredit, UserOwnKeys } from "./AdminCredits";
import { AdminPhonePanel, UserAddons } from "./AdminPhone";
import { AdminBillingPanel } from "./Billing";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { cap, fmtDate, fmtPrice, timeAgo } from "../lib/format";
import type { Order, Plan, Preflight, Property, User } from "../lib/types";
import { Empty, ErrorNote, Field, Kpi, Modal, PageLoader, Panel, Pill, Select, Spinner, Switch, Tabs, Tri, useAction, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";
import { Ext } from "./brand/common";

type Tab = "work" | "users" | "plans" | "apis" | "credits" | "phone" | "billing" | "indexing";

export default function Admin() {
  const { isStaff } = useSession();
  const [tab, setTab] = useState<Tab>("work");
  if (isStaff) return <StaffAdmin />;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Admin</div>
          <h1 style={{ marginTop: 6 }}>Run the <span className="serif">forge</span></h1>
        </div>
      </div>
      <Tabs tabs={[{ id: "work", label: "Citations & properties" }, { id: "users", label: "Users" }, { id: "plans", label: "Plans" }, { id: "apis", label: "APIs" }, { id: "credits", label: "Credits" }, { id: "phone", label: "Phone · SignalWire" }, { id: "billing", label: "Billing" }, { id: "indexing", label: "Indexing" }]} value={tab} onChange={setTab} />
      {tab === "work" && <Work />}
      {tab === "users" && <Users />}
      {tab === "plans" && <Plans />}
      {tab === "apis" && <ApisPanel />}
      {tab === "credits" && <AdminCreditsPanel />}
      {tab === "phone" && <AdminPhonePanel />}
      {tab === "billing" && <AdminBillingPanel />}
      {tab === "indexing" && <Indexing />}
    </div>
  );
}

// ---------------- orders & properties ----------------

function Work() {
  const { config } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.admin.overview());
  const { busy, run } = useAction();
  const [pre, setPre] = useState<Order | null>(null);
  const [prop, setProp] = useState<Property | null>(null);
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data) return null;
  const s = data.stats;
  return (
    <div className="stack-lg">
      <div className="kpis">
        <Kpi label="Users" value={s.users} /><Kpi label="Brands" value={s.brands} /><Kpi label="Checks (24h)" value={s.checks24h} />
        <Kpi label="Open orders" value={s.openOrders} /><Kpi label="Open properties" value={s.openProperties} /><Kpi label="Index queue" value={s.indexQueue} />
        <Kpi label="Crawls running" value={s.crawlsRunning} />
      </div>
      <Panel title="Citation orders">
        {!data.orders.length ? <Empty title="No orders yet" /> : (
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Brand</th><th>Customer</th><th>Package</th><th>Status</th><th className="num">Live</th><th>Ordered</th><th /></tr></thead>
              <tbody>{data.orders.map((o) => (
                <tr key={o.id}>
                  <td><b>{o.brand_name}</b><div className="hint">{o.website}</div></td>
                  <td className="muted">{o.user_email}</td>
                  <td>{config?.citationPackages[o.package] ?? o.package}</td>
                  <td><Pill tone={o.status === "live" ? "good" : o.status === "failed" ? "bad" : "warn"}>{cap(o.status)}</Pill>{o.error && <div className="hint bad">{o.error}</div>}</td>
                  <td className="num">{o.live_count ?? "—"}{o.site_count ? `/${o.site_count}` : ""}</td>
                  <td>{fmtDate(o.created_at)}</td>
                  <td className="row" style={{ justifyContent: "flex-end" }}>
                    {(o.status === "queued" || o.status === "failed") && <button className="btn primary sm" onClick={() => setPre(o)}>Review & submit</button>}
                    <Select value={o.status} style={{ width: 120 }} onChange={(v) => run("st", async () => { await api.admin.updateOrder(o.id, { status: v }); await reload(); }, "Order updated")}
                      options={["queued", "submitted", "live", "failed", "cancelled"].map((x) => ({ value: x, label: cap(x) }))} />
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel title="Branded property queue">
        {!data.properties.length ? <Empty title="No property requests" /> : (
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Brand</th><th>Type</th><th>Status</th><th>URL</th><th>Requested</th><th /></tr></thead>
              <tbody>{data.properties.map((p) => (
                <tr key={p.id}>
                  <td><b>{p.brand_name}</b><div className="hint">{p.user_email}</div></td>
                  <td>{config?.propertyKinds[p.kind] ?? p.kind}{p.notes && <div className="hint">{p.notes}</div>}</td>
                  <td><Pill tone={p.status === "live" ? "good" : p.status === "cancelled" ? "bad" : "warn"}>{cap(p.status)}</Pill></td>
                  <td>{p.url ? <Ext url={p.url} max={36} /> : "—"}</td>
                  <td>{fmtDate(p.created_at)}</td>
                  <td><button className="btn sm" onClick={() => setProp(p)}>Update</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
      {busy && <span />}
      {pre && <SubmitOrder order={pre} onClose={() => setPre(null)} onDone={() => { setPre(null); void reload(); }} />}
      {prop && <EditProperty p={prop} onClose={() => setProp(null)} onDone={() => { setProp(null); void reload(); }} />}
    </div>
  );
}

function SubmitOrder({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: () => void }) {
  const { data, loading, error } = useLoad(() => api.admin.preflight(order.id), [order.id]);
  const [desc, setDesc] = useState<string | null>(null);
  const [cat, setCat] = useState("");
  const { busy, run } = useAction();
  const p: Preflight | undefined = data?.preflight;
  const description = desc ?? p?.description ?? "";
  return (
    <Modal wide title={<>Submit order · <span className="serif">{order.brand_name}</span></>} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy || !p?.configured || (p?.missing.length ?? 0) > 0} onClick={() => run("go", async () => {
        await api.admin.submitOrder(order.id, { subCategoryId: Number(cat) || p?.subCategoryId || undefined, description });
        onDone();
      }, "Order submitted")}>{busy ? <Spinner /> : "Submit to directories"}</button>
    </>}>
      {loading ? <PageLoader /> : error ? <ErrorNote text={error} /> : p && (
        <div className="stack-lg">
          {!p.configured && <div className="callout warn">Citation publishing isn't connected.</div>}
          {p.missing.length > 0 && <div className="callout bad"><Icon name="alert" />Missing before submitting: {p.missing.join(", ")}</div>}
          <div className="kpis">
            <Kpi label="Sites" value={p.sites} sub={`of ${p.planSites} on the plan`} />
            <Kpi label="Category" value={<span style={{ fontSize: 15 }}>{p.category || "—"}</span>} sub={p.subCategoryId ? `#${p.subCategoryId}` : "not set"} />
            <Kpi label="Location" value={p.existing ? "Update" : "New"} />
          </div>
          {!p.subCategoryId && <Field label="Category ID" value={cat} onChange={(e) => setCat(e.target.value)} placeholder="Sub-category id" />}
          <label className="field"><span>Description ({description.length} chars)</span>
            <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 140 }} value={description} onChange={(e) => setDesc(e.target.value)} />
          </label>
        </div>
      )}
    </Modal>
  );
}

function EditProperty({ p, onClose, onDone }: { p: Property; onClose: () => void; onDone: () => void }) {
  const [status, setStatus] = useState(p.status);
  const [url, setUrl] = useState(p.url);
  const [notes, setNotes] = useState(p.notes);
  const { busy, run } = useAction();
  return (
    <Modal title="Update property" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy} onClick={() => run("s", async () => { await api.admin.updateProperty(p.id, { status, url, notes }); onDone(); }, "Saved")}>{busy ? <Spinner /> : "Save"}</button>
    </>}>
      <div className="stack">
        <Select value={status} onChange={setStatus} options={["requested", "building", "live", "cancelled"].map((x) => ({ value: x, label: cap(x) }))} />
        <Field label="Live URL (adds it to the brand's links)" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        <label className="field"><span>Notes</span><textarea className="input" style={{ fontFamily: "var(--font-sans)" }} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      </div>
    </Modal>
  );
}

// ---------------- users ----------------

/** Compare dotted versions (1.21.2 < 1.22.0). */
function cmpVer(a: string, b: string) {
  const x = a.split(/[.+-]/).map((n) => parseInt(n, 10) || 0), y = b.split(/[.+-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/** Users per app version, newest first, and the newest version anyone is on. */
function versionSummary(users: User[]) {
  const m = new Map<string, number>();
  users.forEach((u) => m.set(u.app_version ?? "", (m.get(u.app_version ?? "") ?? 0) + 1));
  const rows = [...m.entries()].sort((a, b) => (!a[0] ? 1 : !b[0] ? -1 : cmpVer(b[0], a[0])));
  const latest = rows.find(([v]) => v && v !== "web-dev")?.[0] ?? "";
  return { rows, latest };
}

function Users({ readOnly }: { readOnly?: boolean } = {}) {
  const { user: me } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.admin.users());
  const [editing, setEditing] = useState<User | "new" | null>(null);
  const [temp, setTemp] = useState<{ email: string; pw: string } | null>(null);
  const [q, setQ] = useState("");
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data) return null;
  const list = data.users.filter((u) => !q || `${u.email} ${u.name}`.toLowerCase().includes(q.toLowerCase()));
  const vers = versionSummary(data.users);
  return (
    <Panel title={`Users (${data.users.length})`} action={<div className="row">
      <input className="input" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 200 }} />
      {!readOnly && <button className="btn primary" onClick={() => setEditing("new")}><Icon name="plus" size={14} />Invite user</button>}
    </div>}>
      {!readOnly && <div className="callout" style={{ marginBottom: 12 }}><Icon name="user" />Accounts are invite-only. Create the user here, then send them their temporary password — they can change it under Settings.</div>}
      <div className="row wrap" style={{ gap: 6, marginBottom: 12, alignItems: "center" }}>
        <span className="label" style={{ marginRight: 4 }}>App versions</span>
        {vers.rows.map(([v, n]) => <span key={v} className={`chip${v === vers.latest ? " on" : ""}`} title={v ? undefined : "Installed before the app started reporting its version (v1.22.0), or hasn't opened the app since"}>
          {v ? `v${v}` : "Older / not reported"} <b>{n}</b>{v === vers.latest && " · latest"}</span>)}
      </div>
      <div className="table-wrap">
        <table className="table compact">
          <thead><tr><th>User</th><th>Plan</th><th>Status</th><th>Paid until</th><th className="num">Brands</th><th className="num">Checks today</th><th>App version</th><th>Last sign-in</th><th /></tr></thead>
          <tbody>{list.map((u) => (
            <tr key={u.id} className="click" onClick={() => setEditing(u)}>
              <td><b>{u.name || u.email}</b>{u.name && <div className="hint">{u.email}</div>}</td>
              <td>{u.role === "admin" ? <Pill tone="good">Admin</Pill> : u.role === "staff" ? <Pill>Staff</Pill> : planLabel(u.plan)}{u.calltracking && <div className="hint">+ Calls &amp; SMS</div>}{u.webdesigner && <div className="hint">+ Web Designer</div>}{u.role === "user" && u.brand_limit != null && <div className="hint">{u.brand_limit} brand{u.brand_limit === 1 ? "" : "s"} allowed</div>}</td>
              <td>{u.status === "active" ? <Pill tone="good" dot>Active</Pill> : u.status === "pending" ? <Pill tone="warn" dot>Awaiting approval</Pill> : <Pill tone="bad" dot>Suspended</Pill>}{!u.paid && u.role !== "admin" && <div className="hint warn">Unpaid</div>}</td>
              <td>{u.paid_until ? fmtDate(u.paid_until) : "—"}</td>
              <td className="num">{u.brands ?? 0}</td><td className="num">{u.checks_today ?? 0}</td>
              <td>{u.app_version ? <><Pill tone={u.app_version === vers.latest ? "good" : "warn"}>v{u.app_version}</Pill>{u.app_seen_at && <div className="hint">seen {timeAgo(u.app_seen_at)}</div>}</> : <span className="faint" title="Older app, or hasn't opened the app since v1.22.0">—</span>}</td>
              <td className="faint">{u.last_login_at ? timeAgo(u.last_login_at) : "Never"}</td>
              <td>{u.id === me?.id && <span className="chip">You</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {editing && readOnly && editing !== "new" && <UserView u={editing} onClose={() => setEditing(null)} />}
      {editing && !readOnly && <UserModal u={editing === "new" ? null : editing} plans={data.plans} agencies={data.agencies ?? []} self={editing !== "new" && editing.id === me?.id}
        onClose={() => setEditing(null)} onDone={(pw, email) => { setEditing(null); if (pw) setTemp({ pw, email }); void reload(); }} />}
      {temp && (
        <Modal title="Temporary password" onClose={() => setTemp(null)} footer={<button className="btn primary" onClick={() => setTemp(null)}>Done</button>}>
          <p className="muted" style={{ marginTop: 0 }}>Send this to <b>{temp.email}</b>. It's shown only once.</p>
          <div className="temp-pass selectable">{temp.pw}</div>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={() => void navigator.clipboard?.writeText(temp.pw)}><Icon name="copy" size={13} />Copy</button>
        </Modal>
      )}
    </Panel>
  );
}

/** Staff: customers and brands, view only. */
function StaffAdmin() {
  const [tab, setTab] = useState<"users" | "brands">("users");
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Staff · view only</div>
          <h1 style={{ marginTop: 6 }}>Customers &amp; <span className="serif">brands</span></h1>
          <p>You can look at every customer and brand. Changes are made by an admin.</p>
        </div>
      </div>
      <Tabs tabs={[{ id: "users", label: "Customers" }, { id: "brands", label: "Brands" }]} value={tab} onChange={setTab} />
      {tab === "users" && <Users readOnly />}
      {tab === "brands" && <AllBrands />}
    </div>
  );
}

function AllBrands() {
  const nav = useNavigate();
  const { data, error, loading, reload } = useLoad(() => api.admin.brands());
  const [q, setQ] = useState("");
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data) return null;
  const list = data.brands.filter((b) => !q || `${b.name} ${b.city ?? ""} ${b.website ?? ""} ${b.owner_email ?? ""} ${b.owner_name ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Panel title={`Brands (${data.brands.length})`} action={<input className="input" placeholder="Search brand or customer" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />}>
      <div className="table-wrap">
        <table className="table compact">
          <thead><tr><th>Brand</th><th>Customer</th><th>Location</th><th className="num">Score</th><th /></tr></thead>
          <tbody>{list.map((b) => (
            <tr key={b.id} className="click" onClick={() => nav(`/brands/${b.id}`)}>
              <td><b>{b.name}</b>{b.website && <div className="hint">{b.website.replace(/^https?:\/\/(www\.)?/, "")}</div>}</td>
              <td>{b.owner_name || b.owner_email}{b.owner_name && <div className="hint">{b.owner_email}</div>}</td>
              <td>{[b.city, b.state_iso].filter(Boolean).join(", ") || "—"}</td>
              <td className="num">{b.last_score != null ? Math.round(b.last_score) : "—"}</td>
              <td><Icon name="external" size={13} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Panel>
  );
}

function UserView({ u, onClose }: { u: User; onClose: () => void }) {
  const rows: [string, string][] = [["Email", u.email], ["Name", u.name || "—"], ["Role", u.role === "admin" ? "Admin" : u.role === "staff" ? "Staff" : "Customer"],
    ["Plan", planLabel(u.plan)], ["Status", cap(u.status)], ["Paid until", u.paid_until ? fmtDate(u.paid_until) : "—"],
    ["App version", u.app_version ? `v${u.app_version}` : "—"], ["Last sign-in", u.last_login_at ? timeAgo(u.last_login_at) : "Never"]];
  return (
    <Modal title={u.name || u.email} onClose={onClose} footer={<button className="btn" onClick={onClose}>Close</button>}>
      <div className="stack">
        <div className="grid" style={{ gridTemplateColumns: "140px 1fr", gap: "6px 12px" }}>
          {rows.map(([k, v]) => <Fragment key={k}><span className="label">{k}</span><span className="selectable">{v}</span></Fragment>)}
        </div>
        {u.notes && <div><div className="label">Notes</div><div className="hint" style={{ whiteSpace: "pre-wrap" }}>{u.notes}</div></div>}
        <UserBrands email={u.email} onOpen={onClose} />
      </div>
    </Modal>
  );
}

/** The brands a user owns, each opening the brand. */
function UserBrands({ email, onOpen }: { email: string; onOpen: () => void }) {
  const nav = useNavigate();
  const { data } = useLoad(() => api.admin.brands(), [email]);
  if (!data) return <div className="hint"><Spinner /> Loading brands…</div>;
  const mine = data.brands.filter((b) => b.owner_email === email);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="label">Brands ({mine.length})</div>
      {mine.length === 0 ? <div className="hint">No brands yet. To give them one, open a brand → Edit → Owner.</div> : (
        <div className="list" style={{ maxHeight: 220, overflow: "auto" }}>
          {mine.map((b) => (
            <div key={b.id} className="list-item click" onClick={() => { onOpen(); nav(`/brands/${b.id}`); }}>
              <div style={{ flex: 1, minWidth: 0 }}><b className="truncate" style={{ display: "block" }}>{b.name}</b>
                <div className="hint truncate">{[b.city, b.state_iso].filter(Boolean).join(", ")}{b.website ? ` · ${b.website.replace(/^https?:\/\/(www\.)?/, "")}` : ""}</div></div>
              {b.last_score != null && <Pill>{Math.round(b.last_score)}</Pill>}
              <Icon name="external" size={13} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function UserModal({ u, plans, agencies, self, onClose, onDone }: { u: User | null; plans: string[]; agencies: { id: string; email: string; name: string }[]; self: boolean; onClose: () => void; onDone: (tempPw: string | undefined, email: string) => void }) {
  const [f, setF] = useState({
    email: u?.email ?? "", name: u?.name ?? "", plan: u?.plan ?? "starter", role: u?.role ?? "user", status: u?.status ?? "active",
    paid: u?.paid ?? false, paid_until: u?.paid_until?.slice(0, 10) ?? "", notes: u?.notes ?? "", password: "", agency_id: u?.agency_id ?? "",
    brand_limit: u?.brand_limit == null ? "" : String(u.brand_limit),
  });
  const { busy, run } = useAction();
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const save = (reset = false) => run("save", async () => {
    if (!u) {
      const r = await api.admin.createUser({ email: f.email, name: f.name, plan: f.plan, role: f.role as User["role"], paid: f.paid, paidUntil: f.paid_until, notes: f.notes, password: f.password || undefined, agency_id: f.agency_id } as never);
      onDone(r.tempPassword, f.email);
      return;
    }
    const body: Record<string, unknown> = { name: f.name, email: f.email, plan: f.plan, role: f.role, status: f.status, paid: f.paid, paid_until: f.paid_until, notes: f.notes, agency_id: f.agency_id,
      brand_limit: f.brand_limit.trim() === "" ? null : Number(f.brand_limit) };
    if (f.password) body.password = f.password;
    if (reset) body.resetPassword = true;
    const r = await api.admin.updateUser(u.id, body);
    onDone(r.tempPassword, f.email);
  }, u ? "User updated" : "User created");
  return (
    <Modal wide title={u ? <>Edit <span className="serif">{u.name || u.email}</span></> : <>Invite a <span className="serif">user</span></>} onClose={onClose} footer={<>
      {u && !self && <button className="btn danger" style={{ marginRight: "auto" }} disabled={!!busy} onClick={() => { if (window.confirm(`Delete ${u.email} and all their brands?`)) void run("del", async () => { await api.admin.deleteUser(u.id); onDone(undefined, ""); }, "User deleted"); }}>Delete</button>}
      {u && <button className="btn" disabled={!!busy} onClick={() => void save(true)}>Reset password</button>}
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy || !f.email} onClick={() => void save()}>{busy ? <Spinner /> : u ? "Save" : "Create user"}</button>
    </>}>
      <div className="stack-lg">
        <div className="grid cols-2">
          <Field label="Email" value={f.email} onChange={(e) => set("email", e.target.value)} />
          <Field label="Name" value={f.name} onChange={(e) => set("name", e.target.value)} />
          <label className="field"><span>Plan</span><Select value={f.plan} onChange={(v) => set("plan", v)} options={plans.map((p) => ({ value: p, label: planLabel(p) }))} /></label>
          <label className="field"><span>Role</span><Select value={f.role} onChange={(v) => set("role", v)} options={[{ value: "user", label: "Customer" }, { value: "staff", label: "Staff (view only)" }, { value: "admin", label: "Admin" }]} /></label>
          {u && <label className="field"><span>Status</span><Select value={f.status} onChange={(v) => set("status", v)} options={[{ value: "active", label: "Active" }, ...(f.status === "pending" ? [{ value: "pending", label: "Awaiting approval (paid, not yet set up)" }] : []), { value: "suspended", label: "Suspended (signs them out)" }]} /></label>}
          <label className="field"><span>Client of agency</span><Select value={f.agency_id} onChange={(v) => set("agency_id", v)}
            options={[{ value: "", label: "None — orders come to you" }, ...agencies.filter((a) => a.id !== u?.id).map((a) => ({ value: a.id, label: a.name ? `${a.name} (${a.email})` : a.email }))]} /></label>
          <Field label="Paid until" type="date" value={f.paid_until} onChange={(e) => set("paid_until", e.target.value)} />
          <label className="row" style={{ gap: 8, alignSelf: "end", paddingBottom: 10 }}><Switch on={f.paid} onChange={(v) => set("paid", v)} label="Paid" />Paid / billing current</label>
          {u && f.role === "user" && <Field label="Brands allowed (blank = what their plan includes; no per-brand charge when set)" type="number" min={0} placeholder="Follow their plan" value={f.brand_limit} onChange={(e) => set("brand_limit", e.target.value)} />}
          <Field label={u ? "Set a new password (optional)" : "Password (blank = generate one)"} type="password" value={f.password} onChange={(e) => set("password", e.target.value)} />
        </div>
        <label className="field"><span>Notes</span><textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 70 }} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></label>
        {u && <UserBrands email={u.email} onOpen={onClose} />}
        {u && <UserAddons u={u} />}
        {u && u.role === "user" && <UserWebDesigner uid={u.id} />}
        {u && u.role === "user" && <UserBillingMode uid={u.id} value={u.billing_mode ?? ""} />}
        {u && u.role === "user" && <UserOwnKeys uid={u.id} value={u.own_keys} />}
        {u && u.role === "user" && <UserCredit uid={u.id} />}
        {u && <UserApiAccess uid={u.id} />}
      </div>
    </Modal>
  );
}

// ---------------- plans ----------------

/** "free" is "no plan" (invited, or the subscription ended); the one offered plan is "growth". */
const planLabel = (p: string) => (p === "free" ? "No plan" : p === "growth" ? "AuthorityForge" : cap(p));

function Plans() {
  const { data, error, loading, reload } = useLoad(() => api.admin.plans());
  const [edit, setEdit] = useState<Plan | null>(null);
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data) return null;
  return (
    <div className="grid cols-2">
      {data.plans.filter((p) => p.key !== "free").map((p) => (
        <Panel key={p.key} title={<div className="row"><h3>{p.name}</h3>{p.featured && <Pill tone="good">Featured</Pill>}{!p.public && <Pill>Hidden</Pill>}</div>} action={<button className="btn sm" onClick={() => setEdit(p)}><Icon name="edit" size={13} />Edit</button>}>
          <div className="mono" style={{ fontSize: 22 }}>{fmtPrice(p.price, p.period)}</div>
          <p className="muted" style={{ margin: "4px 0 10px" }}>{p.tagline} · {p.max_brands} brand{p.max_brands === 1 ? "" : "s"} included</p>
          <div className="row wrap" style={{ gap: 6 }}>{data.caps.map((c) => <span key={c.Key} className={`chip ${p.caps[c.Key as keyof Plan["caps"]] ? "on" : ""}`}>{c.Label}</span>)}</div>
        </Panel>
      ))}
      {edit && <PlanModal p={edit} caps={data.caps} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void reload(); }} />}
    </div>
  );
}

function PlanModal({ p, caps, onClose, onDone }: { p: Plan; caps: { Key: string; Label: string }[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ ...p, price: p.price === null ? "" : String(p.price), features: p.features.join("\n") });
  const { busy, run } = useAction();
  const set = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Modal wide title={<>Edit <span className="serif">{p.name}</span></>} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy} onClick={() => run("s", async () => {
        await api.admin.updatePlan(p.key, { name: f.name, price: f.price === "" ? null : Number(f.price), period: f.period, tagline: f.tagline, cta: f.cta,
          features: f.features.split("\n").map((x) => x.trim()).filter(Boolean), featured: f.featured, public: f.public, max_brands: Number(f.max_brands), caps: f.caps });
        onDone();
      }, "Plan saved")}>{busy ? <Spinner /> : "Save plan"}</button>
    </>}>
      <div className="stack-lg">
        <div className="grid cols-4">
          <Field label="Name" value={f.name} onChange={(e) => set("name", e.target.value)} />
          <Field label="Price (blank = custom)" type="number" value={f.price} onChange={(e) => set("price", e.target.value)} />
          <Field label="Period" value={f.period} onChange={(e) => set("period", e.target.value)} />
          <Field label="Brands included (extras billed per brand if a price is set in Billing)" type="number" value={f.max_brands} onChange={(e) => set("max_brands", e.target.value)} />
        </div>
        <div className="grid cols-2">
          <Field label="Tagline" value={f.tagline} onChange={(e) => set("tagline", e.target.value)} />
          <Field label="Button text" value={f.cta} onChange={(e) => set("cta", e.target.value)} />
        </div>
        <label className="field"><span>Features (one per line)</span><textarea className="input" style={{ fontFamily: "var(--font-sans)" }} value={f.features} onChange={(e) => set("features", e.target.value)} /></label>
        <div className="row" style={{ gap: 20 }}>
          <label className="row" style={{ gap: 8 }}><Switch on={f.featured} onChange={(v) => set("featured", v)} label="Featured" />Featured</label>
          <label className="row" style={{ gap: 8 }}><Switch on={f.public} onChange={(v) => set("public", v)} label="Public" />Shown on pricing</label>
        </div>
        <div>
          <div className="label" style={{ marginBottom: 8 }}>What this plan can do</div>
          <div className="grid cols-3">
            {caps.map((c) => (
              <label key={c.Key} className="row" style={{ gap: 8 }}>
                <Switch on={!!f.caps[c.Key as keyof Plan["caps"]]} onChange={(v) => set("caps", { ...f.caps, [c.Key]: v })} label={c.Label} />{c.Label}
              </label>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ---------------- indexing ----------------

function Indexing() {
  const { config } = useSession();
  const [mode, setMode] = useState<"brand" | "paste" | "check" | "queue" | "batches">("brand");
  return (
    <div className="stack-lg">
      {!config?.indexer && <div className="callout warn"><Icon name="alert" />The indexer isn't connected — submissions are saved as queued batches.</div>}
      <div className="segmented">
        {([["brand", "By brand"], ["paste", "Paste URLs"], ["check", "Check URLs"], ["queue", "Queue"], ["batches", "Batches"]] as const).map(([k, l]) => <button key={k} className={mode === k ? "on" : ""} onClick={() => setMode(k)}>{l}</button>)}
      </div>
      {mode === "brand" && <ByBrand />}
      {mode === "paste" && <PasteUrls />}
      {mode === "check" && <CheckUrls />}
      {mode === "queue" && <Queue />}
      {mode === "batches" && <Batches />}
    </div>
  );
}

function ByBrand() {
  const brands = useLoad(() => api.admin.brands());
  const [bid, setBid] = useState<number | null>(null);
  const [group, setGroup] = useState("");
  const links = useLoad(() => (bid ? api.admin.brandLinks(bid, group || undefined) : Promise.resolve(null)), [bid, group]);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [drip, setDrip] = useState("");
  const [camp, setCamp] = useState("");
  const { busy, run } = useAction();
  const rows = links.data?.links ?? [];
  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,2.2fr)", gap: 16 }}>
      <Panel title="Brands">
        {brands.loading ? <Spinner /> : (
          <div className="list" style={{ maxHeight: 620, overflow: "auto" }}>
            {(brands.data?.brands ?? []).map((b) => (
              <div key={b.id} className="list-item click" style={{ background: bid === b.id ? "var(--raised)" : undefined }} onClick={() => { setBid(b.id); setSel(new Set()); }}>
                <div style={{ flex: 1, minWidth: 0 }}><b className="truncate">{b.name}</b><div className="hint truncate">{b.owner_email}</div></div>
                <span className="mono faint" style={{ fontSize: 11 }}>{b.indexed}/{b.links}{b.queued ? ` · ${b.queued}q` : ""}</span>
              </div>
            ))}
          </div>
        )}
      </Panel>
      <Panel title={bid ? "Links" : "Pick a brand"} action={bid && (
        <div className="row wrap">
          <button className="btn sm" disabled={!!busy} onClick={() => run("pull", async () => { const r = await api.admin.pullCitations(bid); await links.reload(); return r; }, (r) => `${r.added} citations pulled`)}>Pull citations</button>
          <button className="btn sm" disabled={!!busy} onClick={() => run("chk", async () => { const r = await api.admin.indexCheck(bid, [...sel], true); await links.reload(); return r; }, (r) => `${r.indexed} of ${r.checked} indexed`)}>{busy === "chk" ? <Spinner /> : null}Check index{sel.size ? ` (${sel.size})` : " (all)"}</button>
        </div>
      )}>
        {!bid ? <Empty title="Choose a brand on the left" /> : links.loading && !links.data ? <Spinner /> : (
          <div className="stack">
            <div className="subtabs">{[["", "All"], ["citations", "Citations"], ["backlinks", "Backlinks"], ["properties", "Properties"], ["other", "Other"]].map(([k, l]) => <button key={k} className={`chip ${group === k ? "on" : ""}`} onClick={() => setGroup(k)}>{l}</button>)}</div>
            <div className="table-wrap" style={{ maxHeight: 440, overflow: "auto" }}>
              <table className="table compact">
                <thead><tr><th><input type="checkbox" onChange={(e) => setSel(e.target.checked ? new Set(rows.filter((r) => !r.indexed).map((r) => r.id)) : new Set())} /></th><th>URL</th><th>Live</th><th>Indexed</th><th>Status</th></tr></thead>
                <tbody>{rows.map((l) => (
                  <tr key={l.id}><td><input type="checkbox" checked={sel.has(l.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })} /></td>
                    <td><Ext url={l.url} max={60} /></td><td><Tri v={l.live} /></td><td><Tri v={l.indexed} /></td><td className="muted">{l.index_status.replace("_", " ")}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <div className="row wrap">
              <input className="input" style={{ width: 200 }} placeholder="Campaign name" value={camp} onChange={(e) => setCamp(e.target.value)} />
              <input className="input" style={{ width: 130 }} type="number" min={1} max={30} placeholder="Drip days" value={drip} onChange={(e) => setDrip(e.target.value)} />
              <button className="btn primary" disabled={!!busy} onClick={() => run("sub", async () => { const r = await api.admin.indexBrand(bid, { ids: [...sel], campaign: camp, dripfeed: Number(drip) || undefined }); setSel(new Set()); await links.reload(); return r; }, (r) => (r.sent ? `Submitted ${r.batch.url_count} URLs` : r.error || `Queued ${r.batch.url_count} URLs`))}>
                <Icon name="send" size={14} />{sel.size ? `Submit ${sel.size} selected` : "Submit all not-indexed"}</button>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}

function PasteUrls() {
  const [text, setText] = useState("");
  const [camp, setCamp] = useState("");
  const [drip, setDrip] = useState("");
  const { busy, run } = useAction();
  const n = text.split(/\s+/).filter((x) => /^https?:\/\//i.test(x) || x.includes(".")).length;
  return (
    <Panel title="Submit URLs for indexing">
      <div className="stack">
        <textarea className="input" style={{ minHeight: 240 }} placeholder="Paste URLs — one per line (up to 10,000)" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row wrap">
          <input className="input" style={{ width: 220 }} placeholder="Campaign name" value={camp} onChange={(e) => setCamp(e.target.value)} />
          <input className="input" style={{ width: 130 }} type="number" min={1} max={30} placeholder="Drip days" value={drip} onChange={(e) => setDrip(e.target.value)} />
          <button className="btn primary" disabled={!!busy || !n} onClick={() => run("go", async () => { const r = await api.admin.indexUrls({ text, campaign: camp, dripfeed: Number(drip) || undefined }); if (r.sent) setText(""); return r; }, (r) => (r.sent ? `Submitted ${r.count} URLs` : r.error || "Saved"))}>
            {busy ? <Spinner /> : <Icon name="send" size={14} />}Submit {n || ""}</button>
        </div>
      </div>
    </Panel>
  );
}

function CheckUrls() {
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  const [res, setRes] = useState<{ url: string; indexed: boolean | null; match: string }[]>([]);
  return (
    <Panel title="Check whether URLs are indexed">
      <div className="stack">
        <textarea className="input" style={{ minHeight: 160 }} placeholder="Paste up to 200 URLs" value={text} onChange={(e) => setText(e.target.value)} />
        <div><button className="btn primary" disabled={!!busy || !text.trim()} onClick={() => run("c", async () => setRes((await api.admin.checkUrls(text)).results))}>{busy ? <><Spinner /> Checking…</> : "Check"}</button></div>
        {res.length > 0 && (
          <div className="table-wrap"><table className="table compact"><thead><tr><th>URL</th><th>Indexed</th><th>Match</th></tr></thead>
            <tbody>{res.map((r) => <tr key={r.url}><td><Ext url={r.url} max={70} /></td><td><Tri v={r.indexed} unknown="Check failed" /></td><td className="muted url">{r.match}</td></tr>)}</tbody></table></div>
        )}
        {res.length > 0 && <div className="hint">{res.filter((r) => r.indexed).length} of {res.length} indexed</div>}
      </div>
    </Panel>
  );
}

function Queue() {
  const [status, setStatus] = useState("queued");
  const { data, loading, reload } = useLoad(() => api.admin.queue(status), [status]);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const { busy, run } = useAction();
  const rows = data?.links ?? [];
  return (
    <Panel title="Indexing queue" action={<Select value={status} style={{ width: 160 }} onChange={setStatus} options={["queued", "submitted", "failed", "not_submitted"].map((s) => ({ value: s, label: cap(s.replace("_", " ")) }))} />}>
      {loading && !data ? <Spinner /> : !rows.length ? <Empty title="Nothing here" /> : (
        <div className="stack">
          <div className="table-wrap" style={{ maxHeight: 480, overflow: "auto" }}>
            <table className="table compact">
              <thead><tr><th><input type="checkbox" onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th><th>Brand</th><th>URL</th><th>Indexed</th><th>Submitted</th></tr></thead>
              <tbody>{rows.map((l) => (
                <tr key={l.id}><td><input type="checkbox" checked={sel.has(l.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })} /></td>
                  <td>{l.brand_name}</td><td><Ext url={l.url} max={60} /></td><td><Tri v={l.indexed} /></td><td className="faint">{l.submitted_at ? timeAgo(l.submitted_at) : "—"}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="row wrap">
            {status === "queued" && <button className="btn primary" disabled={!!busy} onClick={() => run("send", async () => { const r = await api.admin.queueSend({ ids: [...sel] }); setSel(new Set()); await reload(); return r; }, (r) => (r.sent ? `Sent ${r.batch.url_count} URLs` : r.error || "Saved"))}><Icon name="send" size={14} />Send {sel.size ? `${sel.size} selected` : "all queued"}</button>}
            {sel.size > 0 && ["submitted", "not_submitted"].filter((s) => s !== status).map((s) => (
              <button key={s} className="btn" disabled={!!busy} onClick={() => run("mark", async () => { await api.admin.queueMark([...sel], s); setSel(new Set()); await reload(); }, "Updated")}>Mark {s.replace("_", " ")}</button>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

function Batches() {
  const { data, loading } = useLoad(() => api.admin.batches());
  return (
    <Panel title="Recent batches">
      {loading ? <Spinner /> : !data?.batches.length ? <Empty title="No batches yet" /> : (
        <div className="table-wrap"><table className="table compact">
          <thead><tr><th>Campaign</th><th>Brand</th><th className="num">URLs</th><th>Status</th><th>By</th><th>When</th></tr></thead>
          <tbody>{data.batches.map((b) => (
            <tr key={b.id}><td><b>{b.campaign || "—"}</b></td><td>{b.brand_name ?? "Pasted URLs"}</td><td className="num">{b.url_count}</td>
              <td><Pill tone={b.status === "sent" ? "good" : b.status === "failed" ? "bad" : "warn"}>{cap(b.status)}</Pill></td><td className="muted">{b.user_email}</td><td>{fmtDate(b.created_at)}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </Panel>
  );
}
