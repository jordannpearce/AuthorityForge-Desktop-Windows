import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { fmtInt, timeAgo, grade, cap } from "../lib/format";
import { Empty, ErrorNote, PageLoader, Panel, Pill, ScoreRing, Stat, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";
import type { Activity } from "../lib/types";

const ACT: Record<string, string> = { check: "Authority check", crawl: "Site crawl", backlinks: "Backlink check", rank: "Ranking check" };

function activityBadge(a: Activity) {
  if (a.kind === "check") return <Pill tone={grade(Number(a.detail))}>{a.detail}</Pill>;
  const st = a.kind === "rank" ? a.detail.split(":")[1] : a.detail;
  if (st === "failed") return <Pill tone="bad">Failed</Pill>;
  if (st === "done") return <Pill tone="good">Done</Pill>;
  return <Pill>{cap(st)}</Pill>;
}

export default function Dashboard() {
  const nav = useNavigate();
  const { user, plan, can, isAdmin } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.dashboard());

  if (loading && !data) return <PageLoader />;
  if (error && !data) return <div className="page"><ErrorNote text={error} onRetry={reload} /></div>;
  if (!data) return null;

  const first = (user?.name || "").split(" ")[0];
  const ranked = [...data.brands].sort((a, b) => (b.last_score ?? -1) - (a.last_score ?? -1));
  const viewOnly = !can("run_checks") && !can("run_scans");

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Overview</div>
          <h1 style={{ marginTop: 6 }}>{first ? <>Welcome back, <span className="serif">{first}</span></> : <>Your <span className="serif">brand</span> authority</>}</h1>
        </div>
        {can("manage_brands") && <button className="btn primary" onClick={() => nav("/brands?new=1")}><Icon name="plus" size={16} />Add brand</button>}
      </div>

      {viewOnly && (
        <div className="callout warn" style={{ marginBottom: 20 }}>
          <Icon name="alert" />
          <div><b>Your {plan?.name ?? "current"} plan includes reports and activity.</b> Our team runs the work for you — reach out to upgrade and run checks yourself.</div>
        </div>
      )}

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Brands" value={fmtInt(data.brands.length)} sub={plan && !isAdmin ? `${plan.max_brands} included on ${plan.name}` : undefined} />
        <Stat label="Avg authority" value={data.averageScore || "—"} sub="across checked brands" />
        <Stat label="Checks today" value={fmtInt(data.checksToday)} sub={isAdmin ? "unlimited (admin)" : data.dailyCap ? `of ${fmtInt(data.dailyCap)} per day` : undefined} />
        <Stat label="Plan" value={<span style={{ fontFamily: "var(--font-sans)" }}>{isAdmin ? "Admin" : plan?.name ?? "—"}</span>} sub={user?.paid ? "Active" : "Billing pending"} />
      </div>

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.35fr) minmax(0,1fr)", gap: 16 }}>
        <Panel title="Brands by authority" action={<button className="btn ghost sm" onClick={() => nav("/brands")}>View all</button>}>
          {ranked.length === 0 ? (
            <Empty title="No brands yet" action={can("manage_brands") && <button className="btn primary" onClick={() => nav("/brands?new=1")}>Add your first brand</button>}>
              Add a brand to see how it shows up across search, maps and AI.
            </Empty>
          ) : (
            <div className="list">
              {ranked.slice(0, 8).map((b) => (
                <div key={b.id} className="list-item click" onClick={() => nav(`/brands/${b.id}`)}>
                  <ScoreRing score={b.last_score} size={44} label={false} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 600 }}>{b.name}</div>
                    <div className="faint truncate" style={{ fontSize: 12 }}>{[b.city, b.state_iso].filter(Boolean).join(", ") || b.website || "—"}</div>
                  </div>
                  <div className="faint" style={{ fontSize: 12 }}>{b.last_checked ? `Checked ${timeAgo(b.last_checked)}` : "Not checked"}</div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Recent activity">
          {data.activity.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Checks, crawls and scans will show up here.</p>
          ) : (
            <div className="list">
              {data.activity.map((a, i) => (
                <div key={i} className="list-item click" onClick={() => nav(`/brands/${a.brand_id}`)}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 500 }}>{a.brand}</div>
                    <div className="faint" style={{ fontSize: 12 }}>{ACT[a.kind] ?? a.kind}{a.kind === "rank" ? ` · ${a.detail.split(":")[0] === "ai" ? "AI" : "Google"}` : ""} · {timeAgo(a.at)}</div>
                  </div>
                  {activityBadge(a)}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
