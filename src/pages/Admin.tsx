import { useState } from "react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import type { Plan, PlanPrice, User } from "../lib/types";
import { cap, fmtDate, fmtMoney, timeAgo } from "../lib/format";
import { ErrorNote, Field, Modal, PageLoader, Panel, Pill, Spinner, Switch, Tabs, useLoad, useToast } from "../components/ui";
import { Icon } from "../components/Icon";

export default function Admin() {
  const [tab, setTab] = useState<"users" | "plans">("users");
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Admin</div>
          <h1 style={{ marginTop: 6 }}>Accounts &amp; <span className="serif">plans</span></h1>
          <p>Accounts are invite-only — only admins can create them.</p>
        </div>
      </div>
      <Tabs tabs={[{ id: "users", label: "Users" }, { id: "plans", label: "Plans & pricing" }]} value={tab} onChange={setTab} />
      {tab === "users" ? <Users /> : <Plans />}
    </div>
  );
}

function Users() {
  const toast = useToast();
  const { user: me } = useSession();
  const { data, setData, error, loading, reload } = useLoad(() => api.users());
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [q, setQ] = useState("");

  async function patch(u: User, change: Partial<User>) {
    try {
      const nu = await api.updateUser(u.id, change);
      setData((xs) => xs?.map((x) => (x.id === nu.id ? nu : x)) ?? null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Update failed.", "bad");
    }
  }

  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorNote text={error} onRetry={reload} />;
  const list = (data ?? []).filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <Panel title={<div className="search" style={{ width: 320 }}><Icon name="search" /><input className="input" style={{ height: 36, fontSize: 13 }} placeholder="Search users" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
        action={<button className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />New user</button>}>
        <table className="table">
          <thead><tr><th>User</th><th>Plan</th><th>Role</th><th>Paid</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td>
                  <div style={{ fontWeight: 600 }}>{u.name || "—"}</div>
                  <div className="faint" style={{ fontSize: 12 }}>{u.email}</div>
                </td>
                <td>
                  <select className="input" style={{ height: 32, width: 120 }} value={u.plan} onChange={(e) => patch(u, { plan: e.target.value as Plan })}>
                    <option value="starter">Starter</option><option value="growth">Growth</option><option value="agency">Agency</option>
                  </select>
                </td>
                <td>{u.role === "admin" ? <Pill tone="good">Admin</Pill> : <Pill>User</Pill>}</td>
                <td><Switch on={u.paid} label="Paid" onChange={(v) => patch(u, { paid: v })} /></td>
                <td>
                  <button className={`btn sm ${u.status === "active" ? "" : "danger"}`} disabled={u.id === me?.id}
                    onClick={() => patch(u, { status: u.status === "active" ? "suspended" : "active" })}>
                    {u.status === "active" ? "Active" : "Suspended"}
                  </button>
                </td>
                <td className="faint">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : "Never"}</td>
                <td style={{ textAlign: "right" }}><button className="btn ghost sm" onClick={() => setEditing(u)}><Icon name="edit" size={14} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      {creating && <CreateUser onClose={() => setCreating(false)} onCreated={(u) => setData((xs) => [u, ...(xs ?? [])])} />}
      {editing && <EditUser user={editing} isMe={editing.id === me?.id} onClose={() => setEditing(null)}
        onSaved={(u) => { setData((xs) => xs?.map((x) => (x.id === u.id ? u : x)) ?? null); setEditing(null); toast("User updated"); }} />}
    </>
  );
}

function CreateUser({ onClose, onCreated }: { onClose: () => void; onCreated: (u: User) => void }) {
  const [f, setF] = useState({ name: "", email: "", plan: "starter" as Plan, role: "user" as User["role"], paid: false, password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ user: User; temporaryPassword?: string } | null>(null);
  const toast = useToast();

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const res = await api.createUser({ ...f, password: f.password || undefined });
      onCreated(res.user);
      setDone(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't create user.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Modal title="User created" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
        <div className="stack">
          <p className="muted" style={{ margin: 0 }}>Send these sign-in details to <b style={{ color: "var(--text)" }}>{done.user.email}</b>.</p>
          {done.temporaryPassword ? (
            <div className="panel raised row between">
              <div><div className="label">Temporary password</div><div className="mono selectable" style={{ fontSize: 16, marginTop: 4 }}>{done.temporaryPassword}</div></div>
              <button className="btn sm" onClick={() => { void navigator.clipboard.writeText(done.temporaryPassword!); toast("Copied"); }}><Icon name="copy" size={14} />Copy</button>
            </div>
          ) : <p className="muted">They can sign in with the password you set.</p>}
          <div className="callout warn"><Icon name="alert" /><div>This password is shown only once. Ask them to change it in Settings after signing in.</div></div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="New user" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !f.email} onClick={submit}>{busy ? <Spinner /> : "Create user"}</button></>}>
      <div className="stack">
        {err && <div className="callout bad">{err}</div>}
        <div className="grid cols-2">
          <Field label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
          <Field label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <label className="field"><span>Plan</span>
            <select className="input" value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value as Plan })}>
              <option value="starter">Starter (reports only)</option><option value="growth">Growth</option><option value="agency">Agency</option>
            </select>
          </label>
          <label className="field"><span>Role</span>
            <select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as User["role"] })}>
              <option value="user">User</option><option value="admin">Admin</option>
            </select>
          </label>
        </div>
        <Field label="Password (leave blank to generate one)" type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <label className="row" style={{ cursor: "pointer" }}><Switch on={f.paid} onChange={(v) => setF({ ...f, paid: v })} /> Mark as paid</label>
      </div>
    </Modal>
  );
}

function EditUser({ user, isMe, onClose, onSaved }: { user: User; isMe: boolean; onClose: () => void; onSaved: (u: User) => void }) {
  const [f, setF] = useState({ name: user.name, email: user.email, role: user.role, password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      onSaved(await api.updateUser(user.id, { name: f.name, email: f.email, role: f.role, ...(f.password ? { password: f.password } : {}) }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Edit user" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy} onClick={save}>{busy ? <Spinner /> : "Save"}</button></>}>
      <div className="stack">
        {err && <div className="callout bad">{err}</div>}
        <Field label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Field label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <label className="field"><span>Role</span>
          <select className="input" value={f.role} disabled={isMe} onChange={(e) => setF({ ...f, role: e.target.value as User["role"] })}>
            <option value="user">User</option><option value="admin">Admin</option>
          </select>
        </label>
        <Field label="Reset password (optional)" type="text" placeholder="At least 10 characters" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <div className="faint" style={{ fontSize: 12 }}>Created {fmtDate(user.createdAt)} · {cap(user.plan)} plan</div>
      </div>
    </Modal>
  );
}

function Plans() {
  const toast = useToast();
  const { data, setData, error, loading, reload } = useLoad(() => api.plans());
  const [saving, setSaving] = useState<Plan | null>(null);

  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorNote text={error} onRetry={reload} />;

  const update = (p: Plan, change: Partial<PlanPrice>) => setData((xs) => xs?.map((x) => (x.plan === p ? { ...x, ...change } : x)) ?? null);
  async function save(p: PlanPrice) {
    setSaving(p.plan);
    try {
      await api.updatePlan(p);
      toast(`${p.label} saved`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Save failed.", "bad");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="grid cols-3">
      {(data ?? []).map((p) => (
        <Panel key={p.plan} title={<div><div className="label">{p.plan}</div><h2 style={{ marginTop: 4 }}>{p.label}</h2></div>}
          action={<span className="mono" style={{ fontSize: 20, fontWeight: 600 }}>{fmtMoney(p.monthlyCents)}<span className="faint" style={{ fontSize: 12 }}>/mo</span></span>}>
          <div className="stack">
            <Field label="Display name" value={p.label} onChange={(e) => update(p.plan, { label: e.target.value })} />
            <Field label="Monthly price (USD)" type="number" min={0} step="1" value={p.monthlyCents / 100}
              onChange={(e) => update(p.plan, { monthlyCents: Math.round(Number(e.target.value || 0) * 100) })} />
            <Field label="Brand limit (0 = unlimited)" type="number" min={0} value={p.brandLimit} onChange={(e) => update(p.plan, { brandLimit: Number(e.target.value || 0) })} />
            <Field label="Scans per month (0 = unlimited)" type="number" min={0} value={p.scansPerMonth} disabled={p.plan === "starter"}
              onChange={(e) => update(p.plan, { scansPerMonth: Number(e.target.value || 0) })} />
            {p.plan === "starter" && <div className="faint" style={{ fontSize: 12 }}>Starter can view reports and activity but can't run scans.</div>}
            <button className="btn primary" disabled={saving === p.plan} onClick={() => save(p)}>{saving === p.plan ? <Spinner /> : "Save plan"}</button>
          </div>
        </Panel>
      ))}
    </div>
  );
}
