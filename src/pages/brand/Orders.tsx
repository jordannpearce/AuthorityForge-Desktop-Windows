import { useState } from "react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { fmtDate, timeAgo } from "../../lib/format";
import type { OrderContact, ServiceItem, ServiceOrder } from "../../lib/types";
import { Empty, Modal, Panel, Pill, Select, Spinner, useAction, useLoad } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext, type TabProps } from "./common";

export const ORDER_STATUS: Record<ServiceOrder["status"], [string, "good" | "warn" | "bad" | undefined]> = {
  requested: ["Requested", undefined], in_progress: ["In progress", "warn"], delivered: ["Delivered", "good"], cancelled: ["Cancelled", "bad"],
};

const CAT_ICON: Record<string, "globe" | "send" | "link" | "pin" | "file" | "star"> = {
  microsite: "globe", press_release: "send", authority_links: "link", citations: "pin", content: "file", other: "star",
};

function OrderForm({ brandId, s, brand, onClose, onDone }: { brandId: number; s: ServiceItem; brand: { name: string; phone: string }; onClose: () => void; onDone: () => void }) {
  const { user } = useSession();
  const [contact, setContact] = useState<OrderContact>({ name: user?.name ?? "", email: user?.email ?? "", phone: brand.phone ?? "", company: brand.name, role: "Owner", bestTime: "" });
  const setC = (k: keyof OrderContact, v: string) => setContact((x) => ({ ...x, [k]: v }));
  const contactOk = contact.name.trim() && /@/.test(contact.email) && contact.phone.replace(/\D/g, "").length >= 7;
  const [inputs, setInputs] = useState<Record<string, string>>(() => Object.fromEntries(s.fields.filter((f) => f.type === "select" && f.options?.length).map((f) => [f.key, f.options![0]])));
  const [notes, setNotes] = useState("");
  const { busy, run } = useAction();
  const missing = s.fields.some((f) => f.required && !inputs[f.key]?.trim()) || !contactOk;
  return (
    <Modal title={`Order: ${s.name}`} onClose={onClose} footer={
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!!busy || missing} onClick={() => run("o", async () => { await api.placeOrder(brandId, { serviceId: s.id, inputs, notes, contact }); onDone(); }, "Order placed — we'll be in touch")}>
          {busy ? <Spinner /> : <Icon name="check" size={14} />}Place order
        </button>
      </div>
    }>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>{s.description}</p>
        <div className="row wrap" style={{ gap: 6 }}>
          {s.price && <span className="chip on">{s.price}</span>}
          {s.turnaround && <span className="chip"><Icon name="calendar" size={12} /> {s.turnaround}</span>}
        </div>
        {s.fields.map((f) => (
          <label key={f.key} className="field"><span>{f.label}{f.required ? "" : ""}</span>
            {f.type === "textarea" ? <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 80 }} value={inputs[f.key] ?? ""} onChange={(e) => setInputs((x) => ({ ...x, [f.key]: e.target.value }))} placeholder={f.hint} />
              : f.type === "select" ? <Select value={inputs[f.key] ?? ""} onChange={(v) => setInputs((x) => ({ ...x, [f.key]: v }))} options={(f.options ?? []).map((o) => ({ value: o, label: o }))} />
              : <input className="input" type={f.type === "number" ? "number" : "text"} value={inputs[f.key] ?? ""} onChange={(e) => setInputs((x) => ({ ...x, [f.key]: e.target.value }))} placeholder={f.hint ?? (f.type === "url" ? "https://…" : "")} />}
          </label>
        ))}
        <div className="label" style={{ marginTop: 6 }}>Owner / contact</div>
        <div className="grid cols-2">
          <label className="field"><span>Name</span><input className="input" value={contact.name} onChange={(e) => setC("name", e.target.value)} /></label>
          <label className="field"><span>Role</span><input className="input" value={contact.role ?? ""} onChange={(e) => setC("role", e.target.value)} placeholder="Owner, manager…" /></label>
          <label className="field"><span>Email</span><input className="input" type="email" value={contact.email} onChange={(e) => setC("email", e.target.value)} /></label>
          <label className="field"><span>Phone</span><input className="input" value={contact.phone} onChange={(e) => setC("phone", e.target.value)} /></label>
          <label className="field"><span>Business name</span><input className="input" value={contact.company ?? ""} onChange={(e) => setC("company", e.target.value)} /></label>
          <label className="field"><span>Best time to reach (optional)</span><input className="input" value={contact.bestTime ?? ""} onChange={(e) => setC("bestTime", e.target.value)} placeholder="Weekdays after 3pm" /></label>
        </div>
        <label className="field"><span>Anything else we should know? (optional)</span>
          <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 60 }} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <div className="hint">Ordering doesn't charge anything here — we'll confirm the details and invoice you before work starts.</div>
      </div>
    </Modal>
  );
}

export default function Orders({ b }: TabProps) {
  const brandId = b.brand.id;
  const { can } = useSession();
  const cat = useLoad(() => api.services(), []);
  const orders = useLoad(() => api.orders(brandId), [brandId]);
  const { busy, run } = useAction();
  const [filter, setFilter] = useState("all");
  const [ordering, setOrdering] = useState<ServiceItem | null>(null);
  const cats = cat.data?.categories ?? {};
  const services = (cat.data?.services ?? []).filter((s) => filter === "all" || s.category === filter);
  const present = Object.keys(cats).filter((k) => (cat.data?.services ?? []).some((s) => s.category === k));
  const canOrder = can("order_services");

  return (
    <div className="stack-lg">
      <Panel title="Order authority services" action={
        <div className="subtabs" style={{ margin: 0 }}>
          <button className={`chip ${filter === "all" ? "on" : ""}`} onClick={() => setFilter("all")}>All</button>
          {present.map((k) => <button key={k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>{cats[k]}</button>)}
        </div>
      }>
        {!canOrder && <div className="callout" style={{ marginBottom: 12 }}><Icon name="alert" />Your plan can see services but not order them.</div>}
        {cat.data?.seller && <div className="hint" style={{ marginBottom: 10 }}>Orders go to {cat.data.seller.name}, who'll confirm the details with you.</div>}
        {cat.loading && !cat.data ? <div className="empty"><Spinner /></div> : services.length === 0 ? <Empty title="No services available yet" /> : (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
            {services.map((s) => (
              <div key={s.id} className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="row between" style={{ alignItems: "flex-start" }}>
                  <div className="row" style={{ gap: 8, alignItems: "flex-start" }}><Icon name={CAT_ICON[s.category] ?? "star"} size={18} /><b>{s.name}</b></div>
                  <span className={`chip ${s.price ? "on" : ""}`} style={{ flex: "none" }}>{s.price || "Quote"}</span>
                </div>
                <div className="muted" style={{ fontSize: 13, flex: 1 }}>{s.description}</div>
                <div className="row between">
                  <span className="hint">{cats[s.category]}{s.turnaround ? ` · ${s.turnaround}` : ""}</span>
                  <button className="btn primary sm" disabled={!canOrder} onClick={() => setOrdering(s)}>Order</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title={`Orders for ${b.brand.name}`}>
        {!orders.data?.orders.length ? <Empty title="No orders yet" /> : (
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>Service</th><th>Details</th><th>Status</th><th>Delivered</th><th>Ordered</th><th /></tr></thead>
              <tbody>{orders.data.orders.map((o) => {
                const [label, tone] = ORDER_STATUS[o.status] ?? [o.status, undefined];
                return (
                  <tr key={o.id}>
                    <td><b>{o.service_name}</b>{o.price && <div className="hint">{o.price}</div>}</td>
                    <td style={{ maxWidth: 320 }}>
                      {Object.entries(o.inputs ?? {}).map(([k, v]) => <div key={k} className="hint truncate" title={v}>{k}: {v}</div>)}
                      {o.admin_notes && <div className="hint" style={{ marginTop: 4 }}><b>Update:</b> {o.admin_notes}</div>}
                    </td>
                    <td><Pill tone={tone} dot>{label}</Pill></td>
                    <td>{(o.deliverables ?? []).length ? (o.deliverables ?? []).map((d) => <div key={d.url}><Ext url={d.url} max={40} />{d.label && <span className="hint"> · {d.label}</span>}</div>) : <span className="faint">—</span>}</td>
                    <td title={fmtDate(o.created_at)}>{timeAgo(o.created_at)}</td>
                    <td>{o.status === "requested" && canOrder && (
                      <button className="btn ghost sm" disabled={!!busy} onClick={() => { if (window.confirm("Cancel this order?")) void run("c" + o.id, async () => { await api.cancelOrder(brandId, o.id); await orders.reload(); }, "Order cancelled"); }}>Cancel</button>
                    )}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
        <div className="hint" style={{ marginTop: 10 }}>Delivered links are added to Live links automatically, so you can track whether they stay live and get indexed.</div>
      </Panel>

      {ordering && <OrderForm brandId={brandId} s={ordering} brand={{ name: b.brand.name, phone: b.brand.phone }} onClose={() => setOrdering(null)} onDone={() => { setOrdering(null); void orders.reload(); }} />}
    </div>
  );
}
