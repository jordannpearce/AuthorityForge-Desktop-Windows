import { Fragment, useEffect, useState } from "react";
import { api } from "../lib/api";
import type { AdminApis, ApiRouting, ModelKind, ModelOpt, UserApis } from "../lib/types";
import { ErrorNote, PageLoader, Panel, Pill, Select, Spinner, Switch, useAction, useLoad } from "../components/ui";
import { Icon } from "../components/Icon";
import { SocialRoutingPanel } from "./AdminPhone";

/**
 * Admin → APIs: which APIs every user can use (with per-user overrides on each user), and how features
 * that more than one provider can do are routed between the direct providers and Eden AI.
 */

const ROUTE3 = [{ value: "auto", label: "Auto: direct first, Eden AI as the backup" }, { value: "direct", label: "Direct providers only" }, { value: "eden", label: "Eden AI only" }];

type RouteKey = "entities" | "topics" | "phrases" | "embeddings" | "writer" | "claude" | "muse" | "reader" | "grammar" | "imageEngine" | "videoEngine" | "keyframes";
const ROUTES: { key: RouteKey; label: string; hint: string; options: { value: string; label: string }[] }[] = [
  { key: "embeddings", label: "BERT / MUVERA scoring (embeddings)", hint: "Direct: Gemini embeddings. Eden AI: OpenAI's embedding model (pick it below).", options: ROUTE3 },
  { key: "muse", label: "Muse (Meta AI writing & websites)", hint: "Direct: your Meta Model API key. Eden AI: Muse through Eden's chat models (Muse Spark; Eden may not have Muse Wonder). Auto uses Meta's key, and Eden whenever Meta's key can't use a model.", options: [{ value: "auto", label: "Auto: Meta direct first, Eden AI as the backup" }, { value: "direct", label: "Meta direct only" }, { value: "eden", label: "Eden AI only" }] },
  { key: "claude", label: "Claude (analysis & writing)", hint: "Direct: your Anthropic key. Eden AI: Claude through Eden's chat models. Auto uses Eden when a user has no direct Claude.", options: ROUTE3 },
  { key: "writer", label: "Gemini writer", hint: "Direct: your Gemini API key. Eden AI: Gemini through Eden's chat models.", options: ROUTE3 },
  { key: "reader", label: "Page reader (pages that won't load)", hint: "Direct: Parallel. Eden AI: Firecrawl scraping.", options: ROUTE3 },
  { key: "imageEngine", label: "Studio images", hint: "Which engines users get when no image models are listed below.", options: [{ value: "auto", label: "Auto: every connected engine" }, { value: "gemini", label: "Gemini images (direct) only" }, { value: "eden", label: "Eden AI only" }] },
  { key: "videoEngine", label: "Studio video (reels)", hint: "Which engines users get when no video models are listed below. Claude Motion stays available.", options: [{ value: "auto", label: "Auto: every connected engine" }, { value: "omni", label: "Gemini Omni Flash only" }, { value: "veo", label: "Veo only" }, { value: "eden", label: "Eden AI only" }] },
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

const KIND_LABEL: Record<ModelKind, string> = { chat: "Writing", image: "Images", video: "Video" };
const ENGINE_LABEL: Record<string, string> = { claude: "Claude (direct)", gemini: "Gemini (direct)", openai: "OpenAI / ChatGPT (direct)", meta: "Meta AI (direct)", eden: "Eden AI", omni: "Gemini Omni Flash (direct)", veo: "Veo (direct)" };
const DIRECT_KEY: Record<string, string> = { "chat:claude": "claude", "chat:gemini": "gemini", "chat:openai": "openai", "chat:meta": "meta", "image:gemini": "gemini_image", "image:meta": "meta_image", "video:meta": "meta_video", "video:omni": "omni", "video:veo": "veo" };

/** The models users may pick for one kind; the first is the default. */
function ModelList({ kind, d, value, onChange }: { kind: ModelKind; d: AdminApis; value: ModelOpt[]; onChange: (v: ModelOpt[]) => void }) {
  const engines = d.engines?.[kind] ?? [];
  const cat = (eng: string) => d.catalog?.[kind]?.[eng] ?? [];
  const suggest = (eng: string) => {
    const live = cat(eng).map((m) => m.model);
    return live.length ? live : eng === "eden" ? d.models[kind] ?? [] : d.direct?.[DIRECT_KEY[`${kind}:${eng}`]] ?? [];
  };
  const labelOf = (eng: string, m: string) => cat(eng).find((x) => x.model === m)?.label || short(m);
  const addAll = (eng: string) => {
    const have = new Set(value.map((v) => `${v.engine}:${v.model}`));
    onChange([...value, ...suggest(eng).filter((m) => !have.has(`${eng}:${m}`)).map((m) => ({ engine: eng, model: m, label: "" }))]);
  };
  const upd = (i: number, p: Partial<ModelOpt>) => onChange(value.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const move = (i: number, by: number) => { const n = [...value]; const [x] = n.splice(i, 1); n.splice(i + by, 0, x); onChange(n); };
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row between"><b>{KIND_LABEL[kind]}</b><span className="hint">{value.length ? `Users pick from these ${value.length}. The first is the default.` : `No list: users get every model (${engines.reduce((n, e) => n + suggest(e).length, 0)}) of every engine they can use.`}</span></div>
      {value.map((m, i) => {
        const sug = suggest(m.engine);
        const listed = !m.model || sug.includes(m.model);
        return (
          <div key={i} className="row wrap" style={{ gap: 6, alignItems: "center" }}>
            <span className="faint mono" style={{ width: 18 }}>{i + 1}</span>
            <div style={{ width: 190 }}><Select value={m.engine} onChange={(v) => upd(i, { engine: v, model: "" })} options={engines.map((e) => ({ value: e, label: ENGINE_LABEL[e] ?? e }))} /></div>
            <div style={{ flex: "1 1 260px", minWidth: 220 }}>
              {listed ? <Select value={m.model} onChange={(v) => upd(i, { model: v === "__other" ? " " : v })}
                options={[{ value: "", label: "Engine default" }, ...sug.map((x) => ({ value: x, label: labelOf(m.engine, x) })), { value: "__other", label: "Other model…" }]} />
                : <input className="input mono" value={m.model.trim()} placeholder="model name exactly as the provider shows it" onChange={(e) => upd(i, { model: e.target.value })} />}
            </div>
            <input className="input" style={{ width: 200 }} value={m.label} placeholder="Name users see (optional)" maxLength={60} onChange={(e) => upd(i, { label: e.target.value })} />
            <button className="btn ghost sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
            <button className="btn ghost sm" disabled={i === value.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
            <button className="btn ghost sm" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="trash" size={13} /></button>
          </div>
        );
      })}
      <div className="row wrap" style={{ gap: 6 }}>
        <button className="btn sm" onClick={() => onChange([...value, { engine: engines[engines.length - 1] ?? "eden", model: "", label: "" }])}><Icon name="plus" size={13} />Add a model</button>
        {engines.map((e) => suggest(e).length > 0 && <button key={e} className="btn ghost sm" onClick={() => addAll(e)}>Add all {ENGINE_LABEL[e] ?? e} ({suggest(e).length})</button>)}
        {value.length > 0 && <button className="btn ghost sm" onClick={() => onChange([])}>Clear (every model)</button>}
      </div>
    </div>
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
      <Panel title="Entities & content analysis">
        <p className="hint" style={{ margin: 0 }}>Entities, salience, key phrases, sentiment (for the page and for each thing on it), syntax and topics all come from <b>Google Natural Language</b>. Spelling and grammar use <b>Sapling</b>. Set Google with <span className="code">GOOGLE_NL_API_KEY</span> or a service account key in <span className="code">GOOGLE_NL_SERVICE_ACCOUNT_JSON</span>.</p>
      </Panel>
      <UserKeysPanel />
      <SocialRoutingPanel />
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
              <Select value={rt[r.key] ?? "auto"} onChange={(v) => setRt({ ...rt, [r.key]: v } as ApiRouting)} options={r.options} />
              <span className="hint">{r.hint}</span>
            </label>
          ))}
        </div>
        <div className="row between" style={{ marginTop: 18 }}><div className="label">Models users can pick</div>
          <button className="btn ghost sm" disabled={busy === "cat"} onClick={() => void run("cat", async () => { setD(await api.admin.saveApis({ refreshCatalog: true })); }, "Model lists refreshed")}><Icon name="refresh" size={13} />Refresh model lists</button></div>
        <p className="hint" style={{ margin: "4px 0 10px" }}>With no list, users can pick every model each engine offers (read live from the providers, refreshed hourly). Add models to a list to limit users to those. Users see the name you give each one (or the provider's name for it). Only engines a user has access to are offered to them.</p>
        <div className="stack-lg">
          {(["chat", "image", "video"] as ModelKind[]).map((k) => (
            <ModelList key={k} kind={k} d={d} value={rt.models?.[k] ?? []} onChange={(v) => setRt({ ...rt, models: { ...(rt.models ?? {}), [k]: v } })} />
          ))}
        </div>
        <div className="label" style={{ marginTop: 18 }}>Web Designer models</div>
        <p className="hint" style={{ margin: "4px 0 10px" }}>The models customers can design websites with (Eden AI chat model ids). Leave empty for Claude, ChatGPT, Gemini and Muse.</p>
        <SiteModelList value={rt.siteModels ?? []} onChange={(v) => setRt({ ...rt, siteModels: v })} />
        <div className="label" style={{ marginTop: 18 }}>Eden AI defaults</div>
        <p className="hint" style={{ margin: "4px 0 10px" }}>Used for Eden AI when a list above has no Eden model, or an Eden entry is set to "Engine default".</p>
        <div className="grid cols-3">
          <ModelPick label="Claude" value={rt.claudeModel ?? ""} list={d.models.claude ?? []} onChange={(v) => setRt({ ...rt, claudeModel: v })} />
          <ModelPick label="Embeddings (BERT / MUVERA)" value={rt.embedModel ?? ""} list={d.models.embed ?? []} onChange={(v) => setRt({ ...rt, embedModel: v })} />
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

function SiteModelList({ value, onChange }: { value: { model: string; label: string }[]; onChange: (v: { model: string; label: string }[]) => void }) {
  const rows = value.length ? value : [];
  const upd = (i: number, k: "model" | "label", v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="stack" style={{ gap: 6 }}>
      {rows.map((r, i) => (
        <div key={i} className="row">
          <input className="input" style={{ flex: 2 }} placeholder="anthropic/claude-sonnet-latest" value={r.model} onChange={(e) => upd(i, "model", e.target.value)} />
          <input className="input" style={{ flex: 1 }} placeholder="Label (e.g. Claude)" value={r.label} onChange={(e) => upd(i, "label", e.target.value)} />
          <button className="btn ghost sm" title="Remove" onClick={() => onChange(rows.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      <div className="row">
        <button className="btn sm" onClick={() => onChange([...rows, { model: "", label: "" }])}>Add a model</button>
        {rows.length === 0 && <button className="btn ghost sm" onClick={() => onChange([
          { model: "anthropic/claude-sonnet-latest", label: "Claude" }, { model: "openai/gpt-6.3-astra", label: "ChatGPT" },
          { model: "google/gemini-pro-latest", label: "Gemini" }, { model: "meta/muse-wonder-1.0", label: "Muse" }])}>Start from the defaults</button>}
      </div>
    </div>
  );
}

/** Which of their own API accounts customers may connect (Settings → Your API connections). */
function UserKeysPanel() {
  const d = useLoad(() => api.admin.userKeys());
  const { busy, run } = useAction();
  if (!d.data) return null;
  const set = (id: string, v: boolean) => run("uk" + id, async () => { await api.admin.saveUserKeys({ ...d.data!.allowed, [id]: v }); await d.reload(); }, v ? "Customers can connect it" : "Switched off for customers");
  return (
    <Panel title="Customers' own API accounts">
      <p className="hint" style={{ marginTop: 0 }}>Customers on a plan with "own API keys" can connect these accounts in Settings, and their runs then use their own account (never charged from credit). Switch one off to hide it; a key already saved stops being used.</p>
      <div className="table-wrap">
        <table className="table compact">
          <tbody>{d.data.providers.map((p) => (
            <tr key={p.id}>
              <td style={{ width: 220 }}><b>{p.name}</b></td>
              <td className="hint">{p.use}</td>
              <td style={{ width: 70 }}><Switch on={d.data!.allowed[p.id] !== false} disabled={busy === "uk" + p.id} onChange={(v) => void set(p.id, v)} label={p.name} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Panel>
  );
}
