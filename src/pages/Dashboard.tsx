import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { fmtInt, timeAgo, grade } from "../lib/format";
import { Empty, ErrorNote, PageLoader, Panel, Pill, ScoreRing, Stat, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";

export default function Dashboard() {
  const nav = useNavigate();
  const { user } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.dashboard());

  if (loading && !data) return <PageLoader />;
  if (error && !data) return <div className="page"><ErrorNote text={error} onRetry={reload} /></div>;
  if (!data) return null;

  const first = (user?.name || "").split(" ")[0];
  const limit = data.plan.scansPerMonth;
  const ranked = [...data.brands].sort((a, b) => (b.latestScore ?? -1) - (a.latestScore ?? -1));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Overview</div>
          <h1 style={{ marginTop: 6 }}>{first ? <>Welcome back, <span className="serif">{first}</span></> : <>Your <span className="serif">brand</span> authority</>}</h1>
        </div>
        <button className="btn primary" onClick={() => nav("/brands?new=1")}><Icon name="plus" size={16} />Add brand</button>
      </div>

      {!data.canScan && (
        <div className="callout warn" style={{ marginBottom: 20 }}>
          <Icon name="alert" />
          <div><b>Your {data.plan.label} plan includes reports and activity.</b> Upgrade to Growth or Agency to run new scans.</div>
        </div>
      )}

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Brands" value={fmtInt(data.brandCount)} sub={data.plan.brandLimit ? `of ${data.plan.brandLimit} on ${data.plan.label}` : undefined} />
        <Stat label="Avg authority" value={data.averageScore || "—"} sub="across scanned brands" />
        <Stat label="Scans this month" value={fmtInt(data.scansThisMonth)} sub={limit ? `of ${fmtInt(limit)} included` : user?.role === "admin" ? "unlimited (admin)" : undefined} />
        <Stat label="Plan" value={<span style={{ fontFamily: "var(--font-sans)" }}>{data.plan.label}</span>} sub={user?.paid ? "Active" : "Billing pending"} />
      </div>

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.35fr) minmax(0,1fr)", gap: 16 }}>
        <Panel title="Brands by authority" action={<button className="btn ghost sm" onClick={() => nav("/brands")}>View all</button>}>
          {ranked.length === 0 ? (
            <Empty title="No brands yet" action={<button className="btn primary" onClick={() => nav("/brands?new=1")}>Add your first brand</button>}>
              Add a brand to see how it shows up across search, maps and AI.
            </Empty>
          ) : (
            <div className="list">
              {ranked.slice(0, 8).map((b) => (
                <div key={b.id} className="list-item click" onClick={() => nav(`/brands/${b.id}`)}>
                  <ScoreRing score={b.latestScore} size={44} label={false} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 600 }}>{b.name}</div>
                    <div className="faint truncate" style={{ fontSize: 12 }}>{[b.city, b.region].filter(Boolean).join(", ") || b.website || "—"}</div>
                  </div>
                  <div className="faint" style={{ fontSize: 12 }}>{b.lastScanAt ? `Scanned ${timeAgo(b.lastScanAt)}` : "Not scanned"}</div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Recent activity">
          {data.recentScans.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Scans you run will show up here.</p>
          ) : (
            <div className="list">
              {data.recentScans.map((s) => (
                <div key={s.id} className="list-item click" onClick={() => nav(`/brands/${s.brandId}`)}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 500 }}>{s.brandName}</div>
                    <div className="faint" style={{ fontSize: 12 }}>{timeAgo(s.createdAt)} · {s.modules.length} checks</div>
                  </div>
                  {s.status === "done" && typeof s.score === "number" ? (
                    <Pill tone={grade(s.score)}>{s.score}</Pill>
                  ) : s.status === "failed" ? (
                    <Pill tone="bad">Failed</Pill>
                  ) : (
                    <Pill>{s.status === "queued" ? "Queued" : `${s.progress}%`}</Pill>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
