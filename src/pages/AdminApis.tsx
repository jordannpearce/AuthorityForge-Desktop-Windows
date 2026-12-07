import { Fragment, useEffect, useState } from "react";
import { api } from "../lib/api";
import type { AdminApis, ApiRouting, UserApis } from "../lib/types";
import { ErrorNote, PageLoader, Panel, Pill, Select, Spinner, Switch, useAction, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";

/**
 * Admin → APIs: which APIs every user can use (with per-user overrides on each user), and how features
 * that more than one provider can do are routed between the direct providers and Eden AI.
 */

const ROUTE3 = [{ value: "auto", label: "Auto: direct first, Eden AI as the backup" }, { value: "direct", label: "Direct providers only" }, { value: "eden", label: "Eden AI only" }];

const ROUTES: { key: keyof ApiRouting; label: string; hint: string; options: { value: string; label: string }[] }[] = [
  { key: "entities", label: "Entities (Authority Content)", hint: "Direct: Google Natural Language, then AWS Comprehend. Eden AI: Amazon's entity model.", options: ROUTE3 },
  { key: "topics", label: "Topics / content categories", hint: "Direct: Google Natural Language. Eden AI: Google's topic model.", options: ROUTE3 },
  { key: "writer", label: "Gemini writer", hint: "Direct: your Gemini API key. Eden AI: Gemini through Eden's chat models.", options: ROUTE3 },
  { key: "reader", label: "Page reader (pages that won't load)", hint: "Direct: Parallel. Eden AI: Firecrawl scraping.", options: ROUTE3 },
  { key: "grammar", label: "Spelling & grammar", hint: "Sapling either way. Direct: your Sapling key. Eden AI: Sapling's model through Eden.", options: ROUTE3 },
  { key: "imageEngine", label: "Studio images", hint: "Post photos, the image creator and reel keyframes.", options: [{ value: "auto", label: "Auto: Gemini, then Eden AI" }, { value: "gemini", label: "Gemini images (direct)" }, { value: "eden", label: "Eden AI (model below)" }] },
  { key: "videoEngine", label: "Studio video (reels)", hint: "Users get this engine; Claude Motion stays available.", options: [{ value: "auto", label: "Auto: Omni, then Veo, then Eden AI" }, { value: "omni", label: "Gemini Omni Flash" }, { value: "veo", label: "Veo" }, { value: "eden", label: "Eden AI (model below)" }] },
  { key: "keyframes", label: "Reel keyframes", hint: "Make a still with the image engine, then animate it. Costs one image per keyframe.", options: [{ value: "off", label: "Off: text to video" }, { value: "first", label: "First scene" }, { value: "every", label: "Every scene" }] },
];

const short = (m: string) => m.split("/").slice(2).join(" / ") || m;

function ModelPick({ label, value, list, onChange }: { label: string; value: string; list: string[]; onChange: (v: string) => void }) {
  const known = !value || list.includes(value);
  const [custom, setCustom] = useState(!known);
  return (
    <label className="field"><span>{label}</span>
      {custom ? (
        <div className="row" style={{ gap: 6 }}>
          <input className="input mono" value={value} placeholder="feature/subfeature/provider/model" onChange={(e) => onChange(e.target.value.trim())} />
          <button className="btn ghost sm" onClick={() => { setCustom(false); onChange(""); }}>List</button>
        </div>
      ) : (
        <Select value={value} onChange={(v) => (v === "__custom" ? setCustom(true) : onChange(v))}
          options={[{ value: "", label: "Default" }, ...list.map((m) => ({ value: m, label: short(m) })), { value: "__custom", label: "Other model…" }]} />
      )}
    </label>
  );
}

export function ApisPanel() {
  const { data, error, loading, reload } = useLoad(() => api.admin.apis());
  const { busy, run } = useAction();
  const [rt, setRt] = useState<ApiRouting | null>(null);
  const [d, setD] = useState<AdminApis | null>(null);
  useEffect(() => { if (data) { setD(data); setRt(data.routing); } }, [data]);
  if (loading && !d) return <PageLoader />;
  if (error && !d) return <ErrorNote text={error} onRetry={reload} />;
  if (!d || !rt) return null;
  const groups = [...new Set(d.apis.map((a) => a.group))];
  const toggle = (id: string, on: boolean) => run("def", async () => {
    const next = { ...d.defaults, [id]: on };
    setD(await api.admin.saveApis({ defaults: next }));
  }, on ? "Turned on for everyone" : "Turned off for everyone");
  const saveRouting = () => run("rt", async () => { const r = await api.admin.saveApis({ routing: rt }); setD(r); setRt(r.routing); }, "Routing saved");
  const dirty = JSON.stringify(rt) !== JSON.stringify(d.routing);

  return (
    <div className="stack-lg">
      <Panel title="Which APIs users can use" action={<span className="hint">Defaults for everyone. Change one user under Users → the user → API access.</span>}>
        <div className="callout" style={{ marginBottom: 12 }}><Icon name="key" />The rule applies to every request, scheduled check and background job, and to users' own keys. Admins always have everything.</div>
        <div className="table-wrap">
          <table className="table compact">
            <thead><tr><th>API</th><th>Used for</th><th>Server key</th><th>On for everyone</th></tr></thead>
            <tbody>{groups.map((g) => (
              <Fragment key={g}>
                <tr><td colSpan={4} className="label" style={{ paddingTop: 14 }}>{g}</td></tr>
                {d.apis.filter((a) => a.group === g).map((a) => (
                  <tr key={a.id}>
                    <td><b>{a.label}</b></td>
                    <td className="hint" style={{ maxWidth: 420 }}>{a.what}</td>
                    <td>{d.configured[a.id] ? <Pill tone="good" dot>Set</Pill> : <Pill dot>Not set</Pill>}</td>
                    <td><Switch on={d.defaults[a.id] !== false} disabled={busy === "def"} onChange={(v) => void toggle(a.id, v)} label={`${a.label} for everyone`} /></td>
                  </tr>
                ))}
              </Fragment>
            ))}</tbody>
          </table>
        </div>
        {!d.configured.eden_text && <p className="hint" style={{ marginTop: 10 }}>To use Eden AI, add <span className="code">EDENAI_API_KEY</span> to the API service's variables.</p>}
      </Panel>

      <Panel title="Routing" action={<button className="btn primary sm" disabled={!dirty || busy === "rt"} onClick={() => void saveRouting()}>{busy === "rt" ? <Spinner /> : "Save routing"}</button>}>
        <div className="grid cols-2">
          {ROUTES.map((r) => (
            <label key={r.key} className="field"><span>{r.label}</span>
              <Select value={rt[r.key]} onChange={(v) => setRt({ ...rt, [r.key]: v } as ApiRouting)} options={r.options} />
              <span className="hint">{r.hint}</span>
            </label>
          ))}
        </div>
        <div className="label" style={{ marginTop: 16 }}>Eden AI models</div>
        <p className="hint" style={{ margin: "4px 0 10px" }}>Users never see model or provider names; they get whatever you pick here.</p>
        <div className="grid cols-3">
          <ModelPick label="Gemini writer" value={rt.chatModel} list={d.models.chat} onChange={(v) => setRt({ ...rt, chatModel: v })} />
          <ModelPick label="Images" value={rt.imageModel} list={d.models.image} onChange={(v) => setRt({ ...rt, imageModel: v })} />
          <ModelPick label="Video" value={rt.videoModel} list={d.models.video} onChange={(v) => setRt({ ...rt, videoModel: v })} />
        </div>
      </Panel>
    </div>
  );
}

/** One user's overrides: follow the default, or force on / off. */
export function UserApiAccess({ uid }: { uid: string }) {
  const all = useLoad(() => api.admin.apis());
  const mine = useLoad(() => api.admin.userApis(uid), [uid]);
  const { busy, run } = useAction();
  const [ov, setOv] = useState<Record<string, boolean> | null>(null);
  const [eff, setEff] = useState<UserApis | null>(null);
  useEffect(() => { if (mine.data) { setOv(mine.data.overrides ?? {}); setEff(mine.data); } }, [mine.data]);
  if (!all.data || !ov || !eff) return <div className="hint"><Spinner /> Loading API access…</div>;
  const set = (id: string, v: string) => setOv((o) => { const n = { ...o! }; if (v === "") delete n[id]; else n[id] = v === "on"; return n; });
  const save = () => run("ua", async () => { const r = await api.admin.saveUserApis(uid, ov); setEff(r); setOv(r.overrides ?? {}); }, "API access saved");
  const dirty = JSON.stringify(ov) !== JSON.stringify(eff.overrides ?? {});
  return (
    <div className="stack">
      <div className="row between">
        <div className="label">API access</div>
        <button className="btn sm" disabled={!dirty || busy === "ua"} onClick={() => void save()}>{busy === "ua" ? <Spinner /> : "Save API access"}</button>
      </div>
      {eff.admin && <div className="hint">Admins always have every API.</div>}
      <div className="table-wrap" style={{ maxHeight: 300, overflow: "auto" }}>
        <table className="table compact">
          <thead><tr><th>API</th><th>Rule</th><th>Result</th></tr></thead>
          <tbody>{all.data.apis.map((a) => {
            const def = all.data!.defaults[a.id] !== false;
            const v = a.id in ov ? (ov[a.id] ? "on" : "off") : "";
            return (
              <tr key={a.id}>
                <td>{a.label}</td>
                <td style={{ width: 220 }}><Select value={v} onChange={(x) => set(a.id, x)} options={[{ value: "", label: `Default (${def ? "on" : "off"})` }, { value: "on", label: "On" }, { value: "off", label: "Off" }]} /></td>
                <td>{eff.effective[a.id] ? <Pill tone="good">On</Pill> : <Pill tone="bad">Off</Pill>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </div>
  );
}
