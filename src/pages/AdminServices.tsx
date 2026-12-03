import { useState } from "react";
import { api } from "../lib/api";
import { fmtDate, timeAgo } from "../lib/format";
import type { Deliverable, ServiceField, ServiceItem, ServiceOrder } from "../lib/types";
import { Empty, Modal, Panel, Pill, Select, Spinner, Switch, useAction, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";
import { ORDER_STATUS } from "./brand/Orders";

// ---------- service orders queue ----------

export function FulfilModal({ o, agency, onClose, onDone }: { o: ServiceOrder; agency?: boolean; onClose: () => void; onDone: () => void }) {
  const [status, setStatus] = useState<string>(o.status);
  const [notes, setNotes] = useState(o.admin_notes);
  const [ds, setDs] = useState<Deliverable[]>(o.deliverables?.length ? o.deliverables : [{ url: "", label: "" }]);
  const { busy, run } = useAction();
  return (
    <Modal wide title={`${o.service_name} · ${o.brand_name}`} onClose={onClose} footer={
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button className="btn ghost" onClick={onClose}>Close</button>
        <button className="btn primary" disabled={!!busy} onClick={() => run("s", async () => {
          const body = { status, adminNotes: notes, deliverables: ds.filter((d) => d.url.trim()) };
          if (agency) await api.agencyUpdateOrder(o.id, body); else await api.adminUpdateServiceOrder(o.id, body);
          onDone();
        }, "Order updated")}>{busy ? <Spinner /> : "Save"}</button>
      </div>
    }>
      <div className="stack">
        <div className="grid cols-2">
          <div><div className="label">Account</div><div>{o.user_email || "—"}</div>{o.agency_email && !agency && <div className="hint">Client of agency {o.agency_email}</div>}</div>
          <div><div className="label">Brand</div><div>{o.brand_name}{o.brand_website && <div className="hint">{o.brand_website}</div>}</div></div>
          {o.contact?.name && <div><div className="label">Owner / contact</div><div className="selectable">{o.contact.name}{o.contact.role ? ` · ${o.contact.role}` : ""}</div>
            <div className="hint selectable">{o.contact.email} · {o.contact.phone}</div>{o.contact.bestTime && <div className="hint">Best time: {o.contact.bestTime}</div>}</div>}
          <div><div className="label">Price</div><div>{agency ? (o.client_price || "Quote") : (o.price || "Quote")}{!agency && o.agency_id && <div className="hint">Agency charges client {o.client_price || "a quote"}</div>}{agency && <div className="hint">Your cost {o.cost || "quote"}</div>}</div></div>
        </div>
        {Object.keys(o.inputs ?? {}).length > 0 && (
          <div className="list">{Object.entries(o.inputs).map(([k, v]) => <div key={k} className="list-item" style={{ alignItems: "flex-start" }}><span className="label" style={{ width: 120, flex: "none" }}>{k}</span><span className="selectable" style={{ whiteSpace: "pre-wrap" }}>{v}</span></div>)}</div>
        )}
        {o.notes && <div className="callout"><Icon name="mail" />{o.notes}</div>}
        {o.linked_kind && <div className="hint">Also created a {o.linked_kind === "citation_order" ? "citation order" : "branded property request"} (#{o.linked_id}) — submit it from Orders &amp; properties.</div>}
        <label className="field"><span>Status</span>
          <Select value={status} onChange={setStatus} options={Object.entries(ORDER_STATUS).map(([k, [l]]) => ({ value: k, label: l }))} />
        </label>
        <label className="field"><span>Update for the customer (shown on their Order tab)</span>
          <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 60 }} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <div className="label">Delivered links (tracked in the brand's Live links)</div>
        {ds.map((d, i) => (
          <div key={i} className="row">
            <input className="input" style={{ flex: 2 }} placeholder="https://…" value={d.url} onChange={(e) => setDs((x) => x.map((y, j) => (j === i ? { ...y, url: e.target.value } : y)))} />
            <input className="input" style={{ flex: 1 }} placeholder="Label (optional)" value={d.label} onChange={(e) => setDs((x) => x.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
            <button className="btn ghost sm" onClick={() => setDs((x) => x.filter((_, j) => j !== i))}><Icon name="x" size={13} /></button>
          </div>
        ))}
        <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => setDs((x) => [...x, { url: "", label: "" }])}><Icon name="plus" size={13} />Add link</button>
      </div>
    </Modal>
  );
}

export function ServiceOrdersPanel() {
  const [status, setStatus] = useState("");
  const { data, reload } = useLoad(() => api.adminServiceOrders(status), [status]);
  const [open, setOpen] = useState<ServiceOrder | null>(null);
  return (
    <Panel title="Service orders" action={
      <Select value={status} onChange={setStatus} style={{ width: 160 }} options={[{ value: "", label: "All statuses" }, ...Object.entries(ORDER_STATUS).map(([k, [l]]) => ({ value: k, label: l }))]} />
    }>
      {!data?.orders.length ? <Empty title="No service orders" /> : (
        <div className="table-wrap">
          <table className="table compact">
            <thead><tr><th>Service</th><th>Brand</th><th>Customer</th><th>Contact</th><th>Status</th><th>Delivered</th><th>Ordered</th><th /></tr></thead>
            <tbody>{data.orders.map((o) => {
              const [l, t] = ORDER_STATUS[o.status] ?? [o.status, undefined];
              return (
                <tr key={o.id} className="click" onClick={() => setOpen(o)}>
                  <td><b>{o.service_name}</b>{o.price && <div className="hint">{o.price}</div>}</td>
                  <td>{o.brand_name}</td><td>{o.user_email}{o.agency_email && <div className="hint">via {o.agency_email}</div>}</td>
                  <td>{o.contact?.name}<div className="hint">{o.contact?.phone}</div></td>
                  <td><Pill tone={t} dot>{l}</Pill></td>
                  <td className="num">{(o.deliverables ?? []).length || "—"}</td>
                  <td title={fmtDate(o.created_at)}>{timeAgo(o.created_at)}</td>
                  <td><button className="btn sm">Open</button></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {open && <FulfilModal o={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); void reload(); }} />}
    </Panel>
  );
}

// ---------- catalog editor ----------

const FIELD_TYPES = ["text", "textarea", "url", "select", "number"];

function ServiceModal({ s, cats, fulfil, onClose, onDone }: {
  s: Partial<ServiceItem>; cats: Record<string, string>; fulfil: { value: string; label: string }[]; onClose: () => void; onDone: () => void;
}) {
  const [f, setF] = useState<Partial<ServiceItem>>({ category: "other", fulfillment: "manual", active: true, sort: 100, fields: [], ...s });
  const { busy, run } = useAction();
  const set = <K extends keyof ServiceItem>(k: K, v: ServiceItem[K]) => setF((x) => ({ ...x, [k]: v }));
  const fields = f.fields ?? [];
  const setField = (i: number, patch: Partial<ServiceField>) => set("fields", fields.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <Modal wide title={s.id ? `Edit ${s.name}` : "New service"} onClose={onClose} footer={
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>{s.id && <button className="btn danger" onClick={() => { if (window.confirm("Remove this service from the catalog? Existing orders keep their details.")) void run("d", async () => { await api.adminDeleteService(s.id!); onDone(); }, "Removed"); }}>Delete</button>}</div>
        <div className="row">
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!!busy || !f.name?.trim()} onClick={() => run("s", async () => {
            if (s.id) await api.adminUpdateService(s.id, f); else await api.adminCreateService(f);
            onDone();
          }, "Saved")}>{busy ? <Spinner /> : "Save"}</button>
        </div>
      </div>
    }>
      <div className="stack">
        <div className="grid" style={{ gridTemplateColumns: "1.6fr 1fr 0.8fr", gap: 10 }}>
          <label className="field"><span>Name</span><input className="input" value={f.name ?? ""} onChange={(e) => set("name", e.target.value)} /></label>
          <label className="field"><span>Category</span><Select value={f.category ?? "other"} onChange={(v) => set("category", v)} options={Object.entries(cats).map(([k, l]) => ({ value: k, label: l }))} /></label>
          <label className="field"><span>Price shown</span><input className="input" value={f.price ?? ""} onChange={(e) => set("price", e.target.value)} placeholder="$149 or From $299" /></label>
        </div>
        <label className="field"><span>Description</span><textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 70 }} value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} /></label>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1.4fr 0.6fr auto", gap: 10, alignItems: "end" }}>
          <label className="field"><span>Turnaround</span><input className="input" value={f.turnaround ?? ""} onChange={(e) => set("turnaround", e.target.value)} placeholder="5–7 days" /></label>
          <label className="field"><span>Fulfilment</span><Select value={f.fulfillment ?? "manual"} onChange={(v) => set("fulfillment", v)} options={fulfil} /></label>
          <label className="field"><span>Order</span><input className="input" type="number" value={f.sort ?? 100} onChange={(e) => set("sort", Number(e.target.value))} /></label>
          <div className="row" style={{ gap: 8, paddingBottom: 10 }}><Switch on={!!f.active} onChange={(v) => set("active", v)} label="Active" /><span>Active</span></div>
        </div>
        <div className="label">Order form fields</div>
        {fields.map((x, i) => (
          <div key={i} className="grid" style={{ gridTemplateColumns: "0.8fr 1.6fr 0.8fr 1.4fr auto auto", gap: 8, alignItems: "center" }}>
            <input className="input" placeholder="key" value={x.key} onChange={(e) => setField(i, { key: e.target.value.replace(/[^a-z0-9_]/gi, "").toLowerCase() })} />
            <input className="input" placeholder="Label" value={x.label} onChange={(e) => setField(i, { label: e.target.value })} />
            <Select value={x.type} onChange={(v) => setField(i, { type: v as ServiceField["type"] })} options={FIELD_TYPES.map((t) => ({ value: t, label: t }))} />
            <input className="input" placeholder={x.type === "select" ? "Options, comma separated" : "Hint (optional)"} value={x.type === "select" ? (x.options ?? []).join(", ") : x.hint ?? ""}
              onChange={(e) => setField(i, x.type === "select" ? { options: e.target.value.split(",").map((o: string) => o.trim()).filter(Boolean) } : { hint: e.target.value })} />
            <label className="row" style={{ gap: 4, fontSize: 12 }}><input type="checkbox" checked={!!x.required} onChange={(e) => setField(i, { required: e.target.checked })} />Required</label>
            <button className="btn ghost sm" onClick={() => set("fields", fields.filter((_, j) => j !== i))}><Icon name="x" size={13} /></button>
          </div>
        ))}
        <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => set("fields", [...fields, { key: `field${fields.length + 1}`, label: "", type: "text" }])}><Icon name="plus" size={13} />Add field</button>
        <div className="hint">Citation fulfilment creates a citation order you submit from Orders &amp; properties (more citation providers can be added later). Branded property fulfilment creates a property request.</div>
      </div>
    </Modal>
  );
}

export function CatalogPanel() {
  const { data, reload } = useLoad(() => api.adminServices());
  const [edit, setEdit] = useState<Partial<ServiceItem> | null>(null);
  if (!data) return null;
  const fulfil = [{ value: "manual", label: "Manual (you fulfil it)" },
    ...Object.entries(data.packages).map(([k, v]) => ({ value: `citations:${k}`, label: `Citations · ${v.Label}` })),
    ...Object.entries(data.propertyKinds).map(([k, v]) => ({ value: `property:${k}`, label: `Branded property · ${v}` }))];
  return (
    <Panel title="Service catalog" action={<button className="btn primary sm" onClick={() => setEdit({})}><Icon name="plus" size={13} />New service</button>}>
      <div className="table-wrap">
        <table className="table compact">
          <thead><tr><th>Service</th><th>Category</th><th>Price</th><th>Turnaround</th><th>Fulfilment</th><th>Status</th><th /></tr></thead>
          <tbody>{data.services.map((s) => (
            <tr key={s.id} className="click" onClick={() => setEdit(s)}>
              <td><b>{s.name}</b></td><td>{data.categories[s.category] ?? s.category}</td>
              <td>{s.price || <span className="faint">Not set</span>}</td><td>{s.turnaround}</td>
              <td className="hint">{fulfil.find((x) => x.value === s.fulfillment)?.label ?? s.fulfillment}</td>
              <td>{s.active ? <Pill tone="good">Active</Pill> : <Pill>Hidden</Pill>}</td>
              <td><button className="btn sm">Edit</button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {edit && <ServiceModal s={edit} cats={data.categories} fulfil={fulfil} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void reload(); }} />}
    </Panel>
  );
}
