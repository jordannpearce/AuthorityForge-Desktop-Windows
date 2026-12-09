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
  const { isAdmin, isStaff, seesAll, can } = useSession();
  const [params, setParams] = useSearchParams();
  const [all, setAll] = useState(isStaff);
  const [q, setQ] = useState("");
  const [ownerF, setOwnerF] = useState("");
  const { data, error, loading, reload } = useLoad(() => api.brands(all), [all]);
  const creating = params.get("new") === "1";

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.brands ?? []).filter((b) => (!s || `${b.name} ${b.city} ${b.website} ${b.owner_name ?? ""} ${b.owner_email ?? ""}`.toLowerCase().includes(s))
      && (!all || !ownerF || (ownerF === "__me" ? b.mine : b.owner_email === ownerF)));
  }, [data, q, all, ownerF]);
  const owners = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>();
    for (const b of data?.brands ?? []) {
      if (!b.owner_email || b.mine) continue;
      const x = m.get(b.owner_email) ?? { name: b.owner_name || b.owner_email, n: 0 };
      x.n++; m.set(b.owner_email, x);
    }
    return [...m.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  }, [data]);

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

      {((data?.brands.length ?? 0) > 6 || (all && owners.length > 0)) && (
        <div className="row wrap" style={{ gap: 10, marginBottom: 16 }}>
          <div className="search" style={{ maxWidth: 420, flex: "1 1 260px" }}>
            <Icon name="search" />
            <input className="input" style={{ height: 40, fontSize: 14 }} placeholder={all ? "Filter by brand or owner" : "Filter brands"} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {all && owners.length > 0 && (
            <select className="input" style={{ height: 40, width: 280 }} value={ownerF} onChange={(e) => setOwnerF(e.target.value)} aria-label="Owner">
              <option value="">Every owner ({data?.brands.length ?? 0})</option>
              <option value="__me">Me ({(data?.brands ?? []).filter((b) => b.mine).length})</option>
              {owners.map(([email, x]) => <option key={email} value={email}>{x.name}{x.name !== email ? ` · ${email}` : ""} ({x.n})</option>)}
            </select>
          )}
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
                  <div className="faint truncate" style={{ fontSize: 12 }}>{b.website.replace(/^https?:\/\/(www\.)?/, "") || "No website"}</div>
                </div>
              </div>
              {seesAll && all && b.owner_email && (
                <div className="row" style={{ gap: 6, marginTop: 12, fontSize: 12, minWidth: 0 }} title={b.owner_email}>
                  <Icon name="user" size={13} />
                  {b.mine ? <span className="pill good">Managed by you</span> : (
                    <span className="truncate"><span className="faint">Managed by </span><b>{b.owner_name || b.owner_email}</b>{b.owner_name ? <span className="faint"> · {b.owner_email}</span> : null}{b.owner_plan ? <span className="faint"> · {b.owner_plan}</span> : null}</span>
                  )}
                </div>
              )}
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
