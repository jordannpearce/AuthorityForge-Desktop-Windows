import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { timeAgo } from "../lib/format";
import { BrandForm } from "../components/BrandForm";
import { Empty, ErrorNote, PageLoader, ScoreRing, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";

export default function Brands() {
  const nav = useNavigate();
  const { isAdmin, can } = useSession();
  const [params, setParams] = useSearchParams();
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const { data, error, loading, reload } = useLoad(() => api.brands(all), [all]);
  const creating = params.get("new") === "1";

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.brands ?? []).filter((b) => !s || `${b.name} ${b.city} ${b.website}`.toLowerCase().includes(s));
  }, [data, q]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Brands</div>
          <h1 style={{ marginTop: 6 }}>Your <span className="serif">brands</span></h1>
          <p>Every brand gets an authority score across search, maps and AI.</p>
        </div>
        <div className="row">
          {isAdmin && (
            <div className="segmented">
              <button className={!all ? "on" : ""} onClick={() => setAll(false)}>Mine</button>
              <button className={all ? "on" : ""} onClick={() => setAll(true)}>All accounts</button>
            </div>
          )}
          {can("manage_brands") && <button className="btn primary" onClick={() => setParams({ new: "1" })}><Icon name="plus" size={16} />Add brand</button>}
        </div>
      </div>

      {(data?.brands.length ?? 0) > 6 && (
        <div className="search" style={{ marginBottom: 16, maxWidth: 420 }}>
          <Icon name="search" />
          <input className="input" style={{ height: 40, fontSize: 14 }} placeholder="Filter brands" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}

      {loading && !data ? <PageLoader /> : error ? <ErrorNote text={error} onRetry={reload} /> : list.length === 0 ? (
        <div className="panel">
          <Empty title={q ? "No brands match" : "No brands yet"}
            action={!q && can("manage_brands") && <button className="btn primary" onClick={() => setParams({ new: "1" })}>Add your first brand</button>}>
            {!q && "Search for the business and we'll fill in the details."}
          </Empty>
        </div>
      ) : (
        <div className="grid cols-3">
          {list.map((b) => (
            <div key={b.id} className="panel brand-card" onClick={() => nav(`/brands/${b.id}`)}>
              <div className="row" style={{ gap: 16 }}>
                <ScoreRing score={b.last_score} size={64} label={false} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h3 className="truncate">{b.name}</h3>
                  <div className="faint truncate" style={{ fontSize: 12 }}>{[b.category, b.city].filter(Boolean).join(" · ") || "—"}</div>
                  <div className="faint truncate" style={{ fontSize: 12 }}>{b.website.replace(/^https?:\/\/(www\.)?/, "") || "No website"}{all && b.owner_email ? ` · ${b.owner_email}` : ""}</div>
                </div>
              </div>
              <hr className="divider" style={{ margin: "14px 0 10px" }} />
              <div className="row between faint" style={{ fontSize: 12 }}>
                <span className="label" style={{ fontSize: 10 }}>{b.last_checked ? "Last check" : "Status"}</span>
                <span>{b.last_checked ? timeAgo(b.last_checked) : "Not checked yet"}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {creating && (
        <BrandForm onClose={() => setParams({})} onSaved={(b) => { setParams({}); nav(`/brands/${b.id}`); }} />
      )}
    </div>
  );
}
