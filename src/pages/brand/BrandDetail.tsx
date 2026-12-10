import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { timeAgo } from "../../lib/format";
import { BrandForm } from "../../components/BrandForm";
import { ErrorNote, PageLoader, Select, Tabs, useAction, useLoad } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { Ext } from "./common";
import Overview from "./Overview";
import Citations from "./Citations";
import VisibilityTab from "./Visibility";
import Local from "./Local";
import Crawl from "./Crawl";
import Content from "./Content";
import SearchCrawl from "./SearchCrawl";
import FootprintTab from "./Footprint";
import Backlinks from "./Backlinks";
import Links from "./Links";
import Report from "./Report";
import Studio from "./Studio";
import Orders from "./Orders";
import Calls from "./Calls";
import Google from "./Google";

const TABS = [
  { id: "overview", label: "Authority" },
  { id: "citations", label: "Citations" },
  { id: "visibility", label: "Rankings & AI" },
  { id: "local", label: "Local" },
  { id: "crawl", label: "Site crawl" },
  { id: "google", label: "Search & traffic" },
  { id: "content", label: "Content" },
  { id: "studio", label: "Studio" },
  { id: "calls", label: "Calls & SMS" },
  { id: "search", label: "Search crawl" },
  { id: "footprint", label: "Footprint" },
  { id: "backlinks", label: "Backlinks" },
  { id: "links", label: "Live links" },
  { id: "orders", label: "Order" },
  { id: "report", label: "Report" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function BrandDetail() {
  const { id } = useParams();
  const brandId = Number(id);
  const nav = useNavigate();
  const { can, config, isAdmin } = useSession();
  const [params, setParams] = useSearchParams();
  const { data, error, loading, reload } = useLoad(() => api.brand(brandId), [brandId]);
  const tabs = TABS.filter((t) => (t.id !== "calls" || !!(data?.addons ? data.addons.calltracking : config?.addons?.calltracking)) && (t.id !== "google" || !!config?.studio?.zernio));
  const tab = (tabs.find((t) => t.id === params.get("tab"))?.id ?? "overview") as TabId;
  const [editing, setEditing] = useState(false);
  const { busy, run } = useAction();

  if (loading && !data) return <PageLoader />;
  if (error && !data) return <div className="page"><ErrorNote text={error} onRetry={reload} /></div>;
  if (!data) return null;
  const b = data.brand;

  async function remove() {
    if (!window.confirm(`Delete ${b.name}? This removes its checks, crawls, backlinks and links.`)) return;
    const ok = await run("del", () => api.deleteBrand(brandId), "Brand deleted");
    if (ok) nav("/brands");
  }

  const props = { b: data, reload };
  return (
    <div className="page">
      <div className="page-head">
        <div style={{ minWidth: 0 }}>
          <button className="btn ghost sm" style={{ marginLeft: -8, marginBottom: 6 }} onClick={() => nav("/brands")}><Icon name="arrowLeft" size={14} />Brands</button>
          <h1 className="truncate">{b.name}</h1>
          <div className="row wrap muted" style={{ gap: 12, marginTop: 6, fontSize: 13 }}>
            {b.website && <Ext url={b.website} max={40} />}
            {b.category && <span>{b.category}</span>}
            {(b.city || b.state_iso) && <span><Icon name="pin" size={12} /> {[b.city, b.state_iso].filter(Boolean).join(", ")}</span>}
            {b.phone && <span className="mono">{b.phone}</span>}
            {b.owner_email && b.mine === false && <span className="chip">{b.owner_email}</span>}
            <span className="faint">{data.audits[0] ? `Checked ${timeAgo(data.audits[0].created_at)}` : "Not checked yet"}</span>
          </div>
        </div>
        {(can("manage_brands") || isAdmin) && (
          <div className="row">
            {isAdmin && config?.studio?.zernio && (
              <Select value={b.calltracking === true ? "on" : b.calltracking === false ? "off" : "follow"} style={{ width: 210 }}
                onChange={(v) => void run("ct", async () => { await api.admin.brandAddons(brandId, v === "on" ? true : v === "off" ? false : null); await reload(); }, "Saved")}
                options={[{ value: "follow", label: "Calls & SMS: as customer" }, { value: "on", label: "Calls & SMS: on" }, { value: "off", label: "Calls & SMS: off" }]} />
            )}
            <button className="btn" onClick={() => setEditing(true)}><Icon name="edit" size={15} />Edit</button>
            <button className="btn ghost" disabled={busy === "del"} onClick={remove} title="Delete brand"><Icon name="trash" size={15} /></button>
          </div>
        )}
      </div>

      <Tabs tabs={tabs.map((t) => ({ id: t.id, label: t.label }))} value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} />

      {tab === "overview" && <Overview {...props} />}
      {tab === "citations" && <Citations {...props} />}
      {tab === "visibility" && <VisibilityTab {...props} />}
      {tab === "local" && <Local {...props} />}
      {tab === "crawl" && <Crawl {...props} />}
      {tab === "content" && <Content {...props} />}
      {tab === "studio" && <Studio {...props} />}
      {tab === "calls" && <Calls {...props} />}
      {tab === "google" && <Google {...props} />}
      {tab === "search" && <SearchCrawl {...props} />}
      {tab === "footprint" && <FootprintTab {...props} />}
      {tab === "backlinks" && <Backlinks {...props} />}
      {tab === "links" && <Links {...props} />}
      {tab === "orders" && <Orders {...props} />}
      {tab === "report" && <Report {...props} />}

      {editing && <BrandForm brand={b} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void reload(); }} />}
    </div>
  );
}
