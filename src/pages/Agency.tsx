import { useState } from "react";
import { api } from "../lib/api";
import { fmtDate, timeAgo } from "../lib/format";
import type { AgencyService, ServiceOrder } from "../lib/types";
import { Empty, Panel, Pill, Select, Spinner, Switch, Tabs, useAction, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";
import { ORDER_STATUS } from "./brand/Orders";
import { FulfilModal } from "./AdminServices";

function Pricing() {
  const { data, reload } = useLoad(() => api.agencyServices());
  const [draft, setDraft] = useState<Record<number, string>>({});
  const { busy, run } = useAction();
  if (!data) return <div className="empty"><Spinner /></div>;
  const save = (s: AgencyService, price: string, hidden: boolean) =>
    run("p" + s.id, async () => { await api.agencySetPrice(s.id, price, hidden); await reload(); setDraft((d) => { const c = { ...d }; delete c[s.id]; return c; }); }, "Saved");
  return (
    <Panel title="Your prices for clients">
      <p className="muted" style={{ marginTop: 0 }}>Your clients see these prices on their Order tab, and their orders come to you. "Your cost" is what the service costs you from us. Hide anything you don't offer.</p>
      <div className="table-wrap">
        <table className="table compact">
          <thead><tr><th>Service</th><th>Category</th><th>Your cost</th><th style={{ width: 200 }}>Client price</th><th>Offer to clients</th><th /></tr></thead>
          <tbody>{data.services.map((s) => {
            const val = draft[s.id] ?? s.price;
            const dirty = draft[s.id] !== undefined && draft[s.id] !== s.price;
            return (
              <tr key={s.id}>
                <td><b>{s.name}</b><div className="hint">{s.turnaround}</div></td>
                <td>{data.categories[s.category] ?? s.category}</td>
                <td>{s.cost || <span className="faint">Quote</span>}</td>
                <td><input className="input" value={val} placeholder="$299 · blank = quote" onChange={(e) => setDraft((d) => ({ ...d, [s.id]: e.target.value }))} /></td>
                <td><Switch on={!s.hidden} onChange={(on) => void save(s, val, !on)} label="Offer to clients" /></td>
                <td>{dirty && <button className="btn primary sm" disabled={!!busy} onClick={() => void save(s, val, s.hidden)}>{busy === "p" + s.id ? <Spinner /> : "Save"}</button>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </Panel>
  );
}

function ClientOrders() {
  const [status, setStatus] = useState("");
  const { data, reload } = useLoad(() => api.agencyOrders(status), [status]);
  const [open, setOpen] = useState<ServiceOrder | null>(null);
  return (
    <Panel title="Client orders" action={
      <Select value={status} onChange={setStatus} style={{ width: 160 }} options={[{ value: "", label: "All statuses" }, ...Object.entries(ORDER_STATUS).map(([k, [l]]) => ({ value: k, label: l }))]} />
    }>
      {!data?.orders.length ? <Empty title="No client orders yet">When a client orders from their Order tab, it lands here and you get an email.</Empty> : (
        <div className="table-wrap">
          <table className="table compact">
            <thead><tr><th>Service</th><th>Client</th><th>Contact</th><th>Their price</th><th>Your cost</th><th>Status</th><th>Ordered</th></tr></thead>
            <tbody>{data.orders.map((o) => {
              const [l, t] = ORDER_STATUS[o.status] ?? [o.status, undefined];
              return (
                <tr key={o.id} className="click" onClick={() => setOpen(o)}>
                  <td><b>{o.service_name}</b></td>
                  <td>{o.brand_name}<div className="hint">{o.user_email}</div></td>
                  <td>{o.contact?.name}<div className="hint">{o.contact?.phone}</div></td>
                  <td>{o.client_price || "Quote"}</td><td>{o.cost || "Quote"}</td>
                  <td><Pill tone={t} dot>{l}</Pill></td>
                  <td title={fmtDate(o.created_at)}>{timeAgo(o.created_at)}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {open && <FulfilModal o={open} agency onClose={() => setOpen(null)} onDone={() => { setOpen(null); void reload(); }} />}
    </Panel>
  );
}

function Clients() {
  const { data } = useLoad(() => api.agencyClients());
  return (
    <Panel title="Your clients">
      {!data?.clients.length ? <Empty title="No clients linked yet">Ask us to link client accounts to your agency.</Empty> : (
        <div className="table-wrap">
          <table className="table compact">
            <thead><tr><th>Client</th><th>Plan</th><th>Status</th><th className="num">Brands</th><th className="num">Orders</th><th>Since</th></tr></thead>
            <tbody>{data.clients.map((c) => (
              <tr key={c.id}><td><b>{c.name || c.email}</b>{c.name && <div className="hint">{c.email}</div>}</td><td>{c.plan}</td>
                <td>{c.status === "active" ? <Pill tone="good" dot>Active</Pill> : <Pill tone="bad" dot>Suspended</Pill>}</td>
                <td className="num">{c.brands}</td><td className="num">{c.orders}</td><td>{fmtDate(c.created_at)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export default function Agency() {
  const [tab, setTab] = useState<"orders" | "pricing" | "clients">("orders");
  return (
    <div className="page">
      <div className="page-head"><div><div className="label">Agency</div><h1 style={{ marginTop: 6 }}>Your <span className="serif">clients</span></h1></div></div>
      <Tabs tabs={[{ id: "orders", label: "Client orders" }, { id: "pricing", label: "Pricing" }, { id: "clients", label: "Clients" }]} value={tab} onChange={setTab} />
      {tab === "orders" && <ClientOrders />}
      {tab === "pricing" && <Pricing />}
      {tab === "clients" && <Clients />}
      <div className="hint" style={{ marginTop: 12 }}><Icon name="alert" size={12} /> Fulfil client orders yourself, or order the same service from your own Order tab and pass on the delivered links.</div>
    </div>
  );
}
