import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { UsageKind, UsageStatus } from "../lib/types";
import { Panel, Spinner, useAction, useLoad } from "./ui";
import { Icon } from "./Icon";

const NAMES: Record<UsageKind, [string, string]> = {
  maps: ["Google Maps grid scan", "Google Maps grid scans"],
  audit: ["content audit", "content audits"],
  compare: ["competitor compare", "competitor compares"],
};

/** This month's free runs of a limited tool for a brand, and what extras cost. Hidden when unlimited. */
export function UsageNote({ brandId, kind, refresh }: { brandId: number; kind: UsageKind; refresh?: unknown }) {
  const d = useLoad(() => api.brandUsage(brandId), [brandId, refresh]);
  const u: UsageStatus | undefined = d.data?.usage[kind];
  if (!u || u.unlimited) return null;
  const left = Math.max(0, u.free - u.used);
  const out = left === 0;
  const [one, many] = NAMES[kind];
  const extra = u.price > 0
    ? `Each extra ${one} costs $${u.price.toFixed(2)} from your credit (balance $${(d.data?.balance ?? 0).toFixed(2)}).`
    : "For more, contact support@info.authorityforge.org.";
  return (
    <div className={`callout ${out ? "warn" : ""}`}><Icon name={out ? "alert" : kind === "maps" ? "map" : "sparkle"} />
      <div>{left} of {u.free} free {many} left this month for this brand{out ? " — they reset on the 1st. " : ". "}{out || u.price > 0 ? extra : ""}</div>
    </div>
  );
}

/** Admin: free runs per brand a month, and the price of each extra (from the customer's credit). */
export function UsageLimitsPanel() {
  const d = useLoad(() => api.admin.usageLimits(), []);
  const { busy, run } = useAction();
  const [st, setSt] = useState<Record<UsageKind, { free: number; price: number }> | null>(null);
  useEffect(() => { if (d.data) setSt(JSON.parse(JSON.stringify(d.data.limits))); }, [d.data]);
  if (!d.data || !st) return <Panel title="Monthly limits per brand"><Spinner /></Panel>;
  const dirty = JSON.stringify(st) !== JSON.stringify(d.data.limits);
  const set = (k: UsageKind, f: "free" | "price", v: string) => setSt((x) => ({ ...x!, [k]: { ...x![k], [f]: Number(v) } }));
  return (
    <Panel title="Monthly limits per brand" action={<button className="btn primary sm" disabled={!dirty || busy === "save"}
      onClick={() => void run("save", async () => { await api.admin.saveUsageLimits(st); await d.reload(); }, "Limits saved")}>{busy === "save" ? <Spinner /> : "Save"}</button>}>
      <p className="hint" style={{ marginTop: 0 }}>These tools run on your keys. Each brand gets this many free every month (reset on the 1st); past that, each run costs the price below from the customer's credit. Price $0 = no extras (customers are told to contact support). Admins and customers you bill per use (credits) aren't limited. A failed run gives its use and charge back.</p>
      <table className="table compact"><thead><tr><th>Tool</th><th>Free per brand / month</th><th>Each extra (from credit)</th></tr></thead><tbody>
        {(["maps", "audit", "compare"] as UsageKind[]).map((k) => (
          <tr key={k}><td>{NAMES[k][1].replace(/^./, (c) => c.toUpperCase())}</td>
            <td><input className="input" type="number" min={0} max={10000} style={{ width: 100 }} value={st[k].free} onChange={(e) => set(k, "free", e.target.value)} /></td>
            <td><div className="row" style={{ gap: 4 }}>$<input className="input" type="number" min={0} max={1000} step={0.25} style={{ width: 100 }} value={st[k].price} onChange={(e) => set(k, "price", e.target.value)} /></div></td></tr>
        ))}
      </tbody></table>
    </Panel>
  );
}
