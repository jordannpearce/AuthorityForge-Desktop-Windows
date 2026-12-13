import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, download } from "../lib/api";
import { useSession } from "../lib/session";
import { openExternal } from "../lib/secure";
import type { GitHubRepo, PushResult, SiteFamily, SiteMessage, SiteModel, SiteTemplate, WebSite } from "../lib/types";
import { Empty, ErrorNote, Field, Modal, PageLoader, Panel, Select, Spinner, Switch, useAction, useLoad, usePoll } from "../components/ui";
import { Icon } from "../components/Icon";
import { GitHubConnect } from "./webdesigner/GitHubConnect";

/** Web Designer: AI-built websites for a brand, edited by chatting, pushed to GitHub. */
export default function WebDesigner() {
  const { config, seesAll } = useSession();
  const [params, setParams] = useSearchParams();
  const brands = useLoad(() => api.brands(seesAll), [seesAll]);
  const models = useLoad(() => api.siteModels(), []);
  const choices: Choices = { models: models.data?.models ?? [], families: models.data?.families?.length ? models.data.families : famsFrom(models.data?.models ?? []) };
  const brandId = Number(params.get("brand")) || brands.data?.brands[0]?.id || 0;
  const siteId = Number(params.get("site")) || 0;
  const setQ = (k: string, v: string | number | null) => {
    const p: Record<string, string> = {};
    params.forEach((val, key) => { p[key] = val; });
    if (v == null || v === "" || v === 0) delete p[k]; else p[k] = String(v);
    setParams(p, { replace: true });
  };
  if (!config?.addons?.webdesigner) {
    return <div className="page"><Empty title="The Web Designer isn't turned on for your account">Ask your administrator to switch it on.</Empty></div>;
  }
  if (brands.loading && !brands.data) return <PageLoader />;
  if (brands.error && !brands.data) return <div className="page"><ErrorNote text={brands.error} onRetry={brands.reload} /></div>;
  const list = brands.data?.brands ?? [];
  if (siteId) return <SiteWorkspace id={siteId} models={choices} onBack={() => setQ("site", null)} />;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Web Designer</div>
          <h1 style={{ marginTop: 6 }}>Design a <span className="serif">website</span></h1>
          <p>AI-built HTML sites from the brand's details. Change anything by chatting, then push to GitHub.</p>
        </div>
        {list.length > 0 && (
          <Select value={String(brandId)} style={{ width: 260 }} onChange={(v) => setQ("brand", v)} options={list.map((b) => ({ value: String(b.id), label: b.name }))} />
        )}
      </div>
      {list.length === 0 ? <Empty title="Add a brand first">The designer builds the site from a brand's name, services, phone and location.</Empty>
        : <SiteList brandId={brandId} models={choices} onOpen={(id) => setQ("site", id)} />}
    </div>
  );
}

type Choices = { models: SiteModel[]; families: SiteFamily[] };

/** Without the server's grouping: one AI per listed model. */
function famsFrom(ms: SiteModel[]): SiteFamily[] {
  return ms.map((m) => ({ key: m.model, label: m.label, default: m.model, models: [m] }));
}

function familyOf(c: Choices, model: string): SiteFamily | undefined {
  return c.families.find((f) => f.models.some((m) => m.model === model));
}

function modelLabel(c: Choices, model: string): string {
  const f = familyOf(c, model);
  const m = f?.models.find((x) => x.model === model);
  if (!f) return "AI";
  return m && m.label !== f.label ? `${f.label} · ${m.label}` : f.label;
}

/** Two dropdowns: which AI, then which version of it. */
function ModelPicker({ c, value, onChange, compact }: { c: Choices; value: string; onChange: (m: string) => void; compact?: boolean }) {
  const fam = familyOf(c, value) ?? c.families[0];
  if (!fam) return null;
  const pickFam = (k: string) => { const f = c.families.find((x) => x.key === k); if (f) onChange(f.default); };
  const famSel = <Select value={fam.key} style={compact ? { width: 120 } : undefined} onChange={pickFam} options={c.families.map((f) => ({ value: f.key, label: f.label }))} />;
  const verSel = <Select value={fam.models.some((m) => m.model === value) ? value : fam.default} style={compact ? { flex: 1, minWidth: 0 } : undefined} onChange={onChange}
    options={fam.models.map((m) => ({ value: m.model, label: m.label === fam.label ? `${m.model.split("/").pop()} (recommended)` : m.label }))} />;
  if (compact) return <div className="row" style={{ gap: 6, flex: 1, minWidth: 0 }}>{famSel}{verSel}</div>;
  return (
    <>
      <label className="field"><span>Designed by</span>{famSel}</label>
      <label className="field"><span>{fam.label} model</span>{verSel}</label>
    </>
  );
}

const ago = (t: string | null) => {
  if (!t) return "";
  const s = (Date.now() - new Date(t).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
};

function StatusPill({ s }: { s: WebSite }) {
  if (s.status === "working") return <span className="pill warn" style={{ whiteSpace: "nowrap" }}><Spinner /> {s.progress || "Working"}</span>;
  if (s.status === "failed") return <span className="pill bad">Didn't finish</span>;
  if (s.status === "paused") return <span className="pill warn" style={{ whiteSpace: "nowrap" }}><Icon name="pause" size={11} /> Paused · {s.pending?.length ?? 0} page{s.pending?.length === 1 ? "" : "s"} left</span>;
  return <span className="pill good">Ready</span>;
}

function SiteList({ brandId, models, onOpen }: { brandId: number; models: Choices; onOpen: (id: number) => void }) {
  const { can } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.sites(brandId), [brandId]);
  const [creating, setCreating] = useState(false);
  usePoll(!!data?.sites.some((s) => s.status === "working"), reload, 4000);
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  const sites = data?.sites ?? [];
  return (
    <div className="stack-lg">
      <div className="row between">
        <div className="hint">{sites.length} site{sites.length === 1 ? "" : "s"} for this brand</div>
        {can("create_content") && <button className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />New website</button>}
      </div>
      {sites.length === 0 ? (
        <Empty title="No websites yet" action={can("create_content") ? <button className="btn primary" onClick={() => setCreating(true)}><Icon name="sparkle" size={16} />Design the first one</button> : undefined}>
          Pick a model, say what you want, and the designer builds the pages.
        </Empty>
      ) : (
        <div className="grid cols-3">
          {sites.map((s) => (
            <button key={s.id} className="card click" style={{ textAlign: "left", padding: 16, border: "1px solid var(--border)", borderRadius: 14, background: "var(--raised)", cursor: "pointer", font: "inherit", color: "inherit" }} onClick={() => onOpen(s.id)}>
              <div className="row between" style={{ marginBottom: 8 }}><b className="truncate">{s.name}</b><StatusPill s={s} /></div>
              <div className="hint">{s.kind === "single" ? "One page" : `${s.file_list.filter((f) => f.path.endsWith(".html")).length} pages`} · {modelLabel(models, s.model)} · {ago(s.updated_at)}</div>
              {s.repo && <div className="hint truncate" style={{ marginTop: 6 }}><Icon name="share" size={12} /> {s.repo}{s.pushed_at ? ` · pushed ${ago(s.pushed_at)}` : ""}</div>}
            </button>
          ))}
        </div>
      )}
      {creating && <NewSite brandId={brandId} models={models} onClose={() => setCreating(false)} onMade={(id) => { setCreating(false); onOpen(id); }} />}
    </div>
  );
}

const IDEAS = ["24/7 emergency service banner", "Big \"Call now\" button on every page", "Free estimate request form", "Before & after photo gallery",
  "Customer reviews section", "Service areas with city list", "FAQ section", "Financing available", "Online booking button", "Licensed & insured badges"];
const PROMPT_EXAMPLE = `Example: A modern, trustworthy site for a family-owned plumbing company in Oakland. Main goal: get phone calls and estimate requests.
Hero: "Same-day plumbing repairs" with a big call button and a short estimate form.
Show our services (drain cleaning, water heaters, repiping) with a short paragraph each, why customers pick us, our 5-star reviews, and the cities we serve.
Tone: friendly and confident, not salesy. Lots of white space, rounded cards, bold headings.`;

function NewSite({ brandId, models, onClose, onMade }: { brandId: number; models: Choices; onClose: () => void; onMade: (id: number) => void }) {
  const [f, setF] = useState({ name: "", model: models.families[0]?.default ?? models.models[0]?.model ?? "", kind: "multi" as "multi" | "single", pages: "Home, Services, About, Contact", style: "", colors: "", prompt: "", refs: "" });
  const [more, setMore] = useState(false);
  const [start, setStart] = useState<"scratch" | "template">("scratch");
  const [tpl, setTpl] = useState("");
  const templates = useLoad(() => api.siteTemplates(), []);
  const tpls: SiteTemplate[] = templates.data?.templates ?? [];
  const chosen = start === "template" ? (tpls.find((t) => t.key === tpl) ?? tpls[0]) : undefined;
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const addIdea = (t: string) => setF((x) => ({ ...x, prompt: (x.prompt.trim() ? x.prompt.trimEnd() + "\n" : "") + "- " + t }));
  const { busy, run } = useAction();
  const make = () => run("make", async () => {
    const refs = f.refs.split(/[\s,]+/).map((r) => r.trim()).filter((r) => /^https?:\/\//.test(r));
    const r = await api.createSite(brandId, { name: f.name, model: f.model, brief: chosen
      ? { kind: "single", template: chosen.key, colors: f.colors, prompt: f.prompt, refs }
      : { kind: f.kind, pages: f.kind === "multi" ? f.pages.split(",").map((p) => p.trim()).filter(Boolean) : [], style: f.style, colors: f.colors, prompt: f.prompt, refs } });
    onMade(r.site.id);
  });
  return (
    <Modal wide title={<>New <span className="serif">website</span></>} onClose={onClose} footer={<>
      <span className="hint" style={{ marginRight: "auto" }}>Using {modelLabel(models, f.model)}</span>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy || !f.model} onClick={() => void make()}>{busy ? <Spinner /> : <Icon name="sparkle" size={16} />}{chosen ? "Build from template" : "Design it"}</button>
    </>}>
      <div className="stack-lg">
        <div className="segmented">
          <button className={start === "scratch" ? "on" : ""} onClick={() => setStart("scratch")}>Design from scratch</button>
          <button className={start === "template" ? "on" : ""} disabled={!tpls.length} onClick={() => { setStart("template"); if (!tpl && tpls[0]) setTpl(tpls[0].key); }}>Start from a template</button>
        </div>
        {start === "template" && (
          <div className="grid cols-2">
            {tpls.map((t) => (
              <button key={t.key} type="button" className="card" onClick={() => setTpl(t.key)}
                style={{ textAlign: "left", padding: 0, overflow: "hidden", cursor: "pointer", outline: chosen?.key === t.key ? "2px solid var(--accent)" : undefined, background: "var(--raised)", border: "1px solid var(--border)", borderRadius: 12 }}>
                <img src={t.preview} alt="" style={{ width: "100%", height: 130, objectFit: "cover", display: "block" }} />
                <div style={{ padding: "10px 12px" }}>
                  <div style={{ fontWeight: 700 }}>{t.name}</div>
                  <div className="hint" style={{ marginTop: 4 }}>{t.about}</div>
                  <div className="hint" style={{ marginTop: 6 }}>Sections: {t.pages.join(", ")}</div>
                </div>
              </button>
            ))}
          </div>
        )}
        <div className="grid cols-2">
          <ModelPicker c={models} value={f.model} onChange={(v) => set("model", v)} />
          <Field label="Site name (optional)" placeholder="e.g. Main website" value={f.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <label className="field"><span>Describe the website you want</span>
            <textarea className="input prompt-box" style={{ fontFamily: "var(--font-sans)" }} maxLength={8000} rows={9} placeholder={PROMPT_EXAMPLE} value={f.prompt} onChange={(e) => set("prompt", e.target.value)} />
          </label>
          <div className="row between" style={{ gap: 12 }}><span className="hint">The more detail, the closer the first draft: goal, sections, tone, what makes this business different.</span><span className="hint" style={{ whiteSpace: "nowrap" }}>{f.prompt.length.toLocaleString()} / 8,000</span></div>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="label" style={{ marginRight: 4 }}>Add:</span>
          {IDEAS.map((t) => <button key={t} type="button" className="chip" onClick={() => addIdea(t)}><Icon name="plus" size={11} />{t}</button>)}
        </div>
        {!chosen && <>
          <div className="segmented">
            <button className={f.kind === "multi" ? "on" : ""} onClick={() => set("kind", "multi")}>Multi-page site</button>
            <button className={f.kind === "single" ? "on" : ""} onClick={() => set("kind", "single")}>Single landing page</button>
          </div>
          {f.kind === "multi" && <Field label="Pages (separated by commas; the first is the home page)" value={f.pages} onChange={(e) => set("pages", e.target.value)} />}
        </>}
        {chosen && <div className="hint">The AI writes the words for your business (services, areas, about) and keeps the template's design. It takes about a minute. Then ask for any changes in the chat.</div>}
        <button type="button" className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setMore((v) => !v)}><Icon name={more ? "x" : "plus"} size={13} />Style, colors and sites you like</button>
        {more && (
          <div className="stack">
            <div className="grid cols-2">
              <Field label="Look and feel" placeholder="e.g. clean and modern, bold, friendly, premium" value={f.style} onChange={(e) => set("style", e.target.value)} />
              <Field label="Brand colors" placeholder="e.g. navy #12345a and orange" value={f.colors} onChange={(e) => set("colors", e.target.value)} />
            </div>
            <Field label="Websites you like (links, up to 5)" placeholder="https://example.com, https://another.com" value={f.refs} onChange={(e) => set("refs", e.target.value)} />
          </div>
        )}
        <div className="hint">The designer also uses the brand's name, services, phone and location. It leaves marked spots for your own photos and real reviews rather than inventing them. A multi-page site takes a few minutes.</div>
      </div>
    </Modal>
  );
}

// ---------- one site ----------

const WIDTHS = { desktop: "100%", tablet: "820px", phone: "390px" } as const;

/** The page as the preview shows it: local styles and scripts folded in. */
function previewDoc(files: Record<string, string>, page: string): string {
  let html = files[page] ?? "";
  html = html.replace(/<link\b[^>]*href=["']?([^"' >]+\.css)["']?[^>]*>/gi, (tag, href: string) => {
    const f = files[href.replace(/^\.?\//, "")];
    return f != null ? `<style>${f}</style>` : tag;
  });
  return html;
}

function SiteWorkspace({ id, models, onBack }: { id: number; models: Choices; onBack: () => void }) {
  const { can, isAdmin } = useSession();
  const { data, error, loading, reload, setData } = useLoad(() => api.site(id), [id]);
  const [page, setPage] = useState("index.html");
  const [view, setView] = useState<"preview" | "code">("preview");
  const [width, setWidth] = useState<keyof typeof WIDTHS>("desktop");
  const [pushing, setPushing] = useState(false);
  const { busy, run } = useAction();
  const working = data?.site.status === "working";
  usePoll(working, reload, 3000);
  const files = data?.site.files ?? {};
  const pages = useMemo(() => Object.keys(files).filter((p) => p.endsWith(".html")).sort((a, b) => (a === "index.html" ? -1 : b === "index.html" ? 1 : a.localeCompare(b))), [files]);
  useEffect(() => { if (pages.length && !files[page]) setPage(pages[0]); }, [pages, files, page]);
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <div className="page"><ErrorNote text={error} onRetry={reload} /></div>;
  if (!data) return null;
  const s = data.site;
  const editable = can("create_content");
  return (
    <div className="page" style={{ maxWidth: "none" }}>
      <div className="row between" style={{ marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
        <div className="row" style={{ minWidth: 0 }}>
          <button className="btn ghost sm" onClick={onBack}><Icon name="arrowLeft" size={16} /></button>
          <div style={{ minWidth: 0 }}>
            <h2 className="truncate" style={{ margin: 0 }}>{s.name}</h2>
            <div className="hint">{s.repo ? <>GitHub: <a href="#" onClick={(e) => { e.preventDefault(); void openExternal(`https://github.com/${s.repo}`); }}>{s.repo}</a>{s.pushed_at ? ` · pushed ${ago(s.pushed_at)}` : ""}</> : "Not on GitHub yet"}
              {s.pages_url && <> · <a href="#" onClick={(e) => { e.preventDefault(); void openExternal(s.pages_url); }}>live site</a></>}</div>
          </div>
          <StatusPill s={s} />
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {editable && working && <>
            <button className="btn sm" disabled={!!busy || s.progress.startsWith("Paus") || s.progress === "Stopping"} title="Let the pages being written finish, then stop. You can resume later."
              onClick={() => void run("pause", async () => { await api.pauseSite(id); await reload(); }, "Pausing after the pages being written")}><Icon name="pause" size={14} />Pause</button>
            <button className="btn sm" disabled={!!busy || s.progress === "Stopping"} title="Stop right away. Finished pages are kept, and you can resume the rest."
              onClick={() => void run("stop", async () => { await api.stopSite(id); await reload(); }, "Stopped")}><Icon name="stop" size={14} />Stop</button>
          </>}
          {editable && !working && !!s.pending?.length && <button className="btn primary sm" disabled={!!busy} title={`Design the pages still to do: ${s.pending.join(", ")}`}
            onClick={() => void run("resume", async () => { await api.resumeSite(id); await reload(); })}><Icon name="play" size={14} />Resume ({s.pending.length} left)</button>}
          {editable && <button className="btn sm" disabled={working || !!busy || !s.versions} title="Go back to the version before the last change" onClick={() => void run("undo", async () => { await api.undoSite(id); await reload(); }, "Went back one version")}><Icon name="refresh" size={14} />Undo</button>}
          <button className="btn sm" disabled={!pages.length} onClick={() => void run("zip", () => download(`/v1/sites/${id}/zip`, "website.zip"))}><Icon name="download" size={14} />Download</button>
          {editable && <button className="btn primary sm" disabled={working || !pages.length} onClick={() => setPushing(true)}><Icon name="upload" size={14} />Push to GitHub</button>}
          {editable && <button className="btn ghost sm" disabled={working || !!busy} title="Delete this site" onClick={() => { if (window.confirm(`Delete "${s.name}"? This can't be undone (anything already pushed stays on GitHub).`)) void run("del", async () => { await api.deleteSite(id); onBack(); }, "Site deleted"); }}><Icon name="trash" size={14} /></button>}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 360px", gap: 16, alignItems: "start" }}>
        <Panel title={
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <Select value={page} style={{ width: 200 }} onChange={setPage} options={(view === "code" ? Object.keys(files).sort() : pages).map((p) => ({ value: p, label: p }))} />
            <div className="segmented">
              <button className={view === "preview" ? "on" : ""} onClick={() => { setView("preview"); if (!page.endsWith(".html")) setPage(pages[0] ?? "index.html"); }}>Preview</button>
              <button className={view === "code" ? "on" : ""} onClick={() => setView("code")}>Code</button>
            </div>
            {view === "preview" && <div className="segmented">
              {(Object.keys(WIDTHS) as (keyof typeof WIDTHS)[]).map((w) => <button key={w} className={width === w ? "on" : ""} onClick={() => setWidth(w)}>{w[0].toUpperCase() + w.slice(1)}</button>)}
            </div>}
          </div>}>
          {!pages.length ? (
            s.status === "failed" ? <ErrorNote text={s.error || "The design didn't finish."} /> : s.status === "paused" ? <Empty title="Paused before the first page was finished">Press Resume to carry on.</Empty> : <div className="empty" style={{ minHeight: 420 }}><Spinner /><div className="hint" style={{ marginTop: 10 }}>{s.progress || "Designing"}… a multi-page site takes a few minutes.</div></div>
          ) : view === "preview" ? (
            <Preview files={files} page={page} width={WIDTHS[width]} onNavigate={(p) => { if (files[p]) setPage(p); }} />
          ) : (
            <CodeEditor key={page + s.updated_at} siteId={id} path={page} value={files[page] ?? ""} editable={editable && !working}
              onSaved={(content) => setData((d) => (d ? { ...d, site: { ...d.site, files: { ...files, [page]: content } } } : d))} />
          )}
        </Panel>
        <Chat site={s} messages={data.messages} models={models} page={page} editable={editable} onSent={reload} />
      </div>
      {pushing && <PushModal site={s} asAdmin={isAdmin} onClose={() => setPushing(false)} onDone={() => { void reload(); }} />}
    </div>
  );
}

function Preview({ files, page, width, onNavigate }: { files: Record<string, string>; page: string; width: string; onNavigate: (p: string) => void }) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const doc = useMemo(() => previewDoc(files, page), [files, page]);
  const nav = useRef(onNavigate);
  nav.current = onNavigate;
  const onLoad = () => {
    const d = ref.current?.contentDocument;
    if (!d) return;
    d.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      if (href.startsWith("#")) return; // in-page anchors scroll
      e.preventDefault();
      if (/^(https?:|mailto:|tel:)/i.test(href)) return; // outside links don't open from the preview
      const p = href.split("#")[0].split("?")[0].replace(/^\.?\//, "");
      if (p) nav.current(p);
    });
  };
  return (
    <div style={{ background: "var(--bg)", borderRadius: 10, padding: width === "100%" ? 0 : 12, display: "flex", justifyContent: "center" }}>
      {/* sandbox: no scripts run inside; same-origin only so links can be followed between pages */}
      <iframe ref={ref} title="Website preview" sandbox="allow-same-origin" srcDoc={doc} onLoad={onLoad}
        style={{ width, maxWidth: "100%", height: "72vh", border: "1px solid var(--border)", borderRadius: 10, background: "#fff" }} />
    </div>
  );
}

function CodeEditor({ siteId, path, value, editable, onSaved }: { siteId: number; path: string; value: string; editable: boolean; onSaved: (v: string) => void }) {
  const [v, setV] = useState(value);
  const { busy, run } = useAction();
  const dirty = v !== value;
  return (
    <div className="stack">
      <textarea className="input" spellCheck={false} readOnly={!editable} value={v} onChange={(e) => setV(e.target.value)}
        style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, minHeight: "64vh", whiteSpace: "pre", tabSize: 2 }} />
      {editable && <div className="row" style={{ justifyContent: "flex-end" }}>
        {dirty && <button className="btn ghost sm" onClick={() => setV(value)}>Discard</button>}
        <button className="btn primary sm" disabled={!dirty || !!busy} onClick={() => void run("save", async () => { await api.saveSiteFile(siteId, path, v); onSaved(v); }, "Saved")}>{busy ? <Spinner /> : "Save file"}</button>
      </div>}
    </div>
  );
}

const QUICK = ["Make it look more premium", "Stronger call-to-action above the fold", "Improve the mobile layout", "Add a FAQ section", "Add a reviews section", "Tighten the copy, fewer words"];

function Chat({ site, messages, models, page, editable, onSent }: { site: WebSite; messages: SiteMessage[]; models: Choices; page: string; editable: boolean; onSent: () => void }) {
  const [text, setText] = useState("");
  const [model, setModel] = useState(site.model);
  const { busy, run } = useAction();
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length]);
  const working = site.status === "working";
  const send = () => run("send", async () => { await api.chatSite(site.id, text, model, page); setText(""); onSent(); });
  return (
    <Panel title="Ask for changes">
      <div className="stack" style={{ maxHeight: "52vh", overflow: "auto", gap: 8, marginBottom: 12 }}>
        {messages.length === 0 && <div className="hint">Say what to change: "make the header darker", "add a FAQ page", "move the phone number to the top".</div>}
        {messages.map((m) => (
          <div key={m.id} style={{ alignSelf: m.role === "user" ? "flex-end" : "stretch", maxWidth: m.role === "user" ? "88%" : "100%",
            background: m.role === "user" ? "var(--accent-soft)" : m.role === "error" ? "var(--danger-soft)" : "var(--raised)",
            border: "1px solid var(--border)", borderRadius: 12, padding: "8px 12px", fontSize: 13, whiteSpace: "pre-wrap" }}>
            {m.role === "system" && <Icon name="check" size={12} />} {m.text}
          </div>
        ))}
        {working && <div className="hint"><Spinner /> {site.progress || "Working"}…</div>}
        <div ref={end} />
      </div>
      {editable && <div className="stack" style={{ gap: 8 }}>
        <div className="row wrap" style={{ gap: 6 }}>
          {QUICK.map((q) => <button key={q} type="button" className="chip" disabled={working} onClick={() => setText((t) => (t.trim() ? t.trimEnd() + "\n" : "") + q)}>{q}</button>)}
        </div>
        <textarea className="input prompt-box" style={{ fontFamily: "var(--font-sans)" }} rows={Math.min(14, Math.max(4, text.split("\n").length + 1))} placeholder={`Describe what to change on ${page}, or across the whole site. Be specific: what, where, and how it should look.`} maxLength={8000}
          value={text} disabled={working} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { const k = e as unknown as { key: string; ctrlKey: boolean; metaKey: boolean }; if (k.key === "Enter" && (k.ctrlKey || k.metaKey) && text.trim()) void send(); }} />
        <div className="row between wrap" style={{ gap: 8 }}>
          <ModelPicker compact c={models} value={model} onChange={setModel} />
          <span className="hint">Ctrl + Enter to send · {text.length.toLocaleString()} / 8,000</span>
          <button className="btn primary sm" disabled={working || !!busy || !text.trim()} onClick={() => void send()}>{busy ? <Spinner /> : <Icon name="send" size={14} />}Send</button>
        </div>
      </div>}
    </Panel>
  );
}

function PushModal({ site, asAdmin, onClose, onDone }: { site: WebSite; asAdmin: boolean; onClose: () => void; onDone: () => void }) {
  const gh = useLoad(() => api.github(), []);
  const [mode, setMode] = useState<"existing" | "new">(site.repo ? "existing" : "new");
  const [repos, setRepos] = useState<GitHubRepo[] | null>(null);
  const [f, setF] = useState({ repo: site.repo, create: site.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), priv: false, branch: site.branch || "", message: "", pages: !!site.pages_url });
  const [done, setDone] = useState<PushResult | null>(null);
  const { busy, run } = useAction();
  useEffect(() => {
    if (gh.data?.connected && repos === null) void api.githubRepos().then((r) => setRepos(r.repos), () => setRepos([]));
  }, [gh.data?.connected, repos]);
  const push = () => run("push", async () => {
    const r = await api.pushSite(site.id, mode === "new" ? { create: f.create, private: f.priv, branch: f.branch, message: f.message, pages: f.pages }
      : { repo: f.repo, branch: f.branch, message: f.message, pages: f.pages });
    setDone(r);
    onDone();
  });
  return (
    <Modal title={<>Push to <span className="serif">GitHub</span></>} onClose={onClose} footer={done ? <button className="btn primary" onClick={onClose}>Done</button> : <>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      {gh.data?.connected && <button className="btn primary" disabled={!!busy || (mode === "existing" ? !f.repo : !f.create)} onClick={() => void push()}>{busy ? <Spinner /> : <Icon name="upload" size={16} />}Push</button>}
    </>}>
      {gh.loading && !gh.data ? <Spinner /> : done ? (
        <div className="stack">
          <div className="callout good"><Icon name="check" /><div>Pushed to <b>{done.repo}</b> ({done.branch}).</div></div>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button className="btn sm" onClick={() => void openExternal(done.repoUrl)}><Icon name="external" size={14} />Open the repository</button>
            <button className="btn sm" onClick={() => void openExternal(done.url)}><Icon name="external" size={14} />See the commit</button>
            {done.pagesUrl && <button className="btn sm" onClick={() => void openExternal(done.pagesUrl!)}><Icon name="globe" size={14} />Open the live site</button>}
          </div>
          {done.pagesUrl && <div className="hint">GitHub Pages can take a minute or two to show the first time.</div>}
          {done.pagesError && <div className="callout warn"><Icon name="alert" /><div>{done.pagesError}</div></div>}
        </div>
      ) : !gh.data?.connected ? (
        <div className="stack">
          <p className="muted" style={{ margin: 0 }}>{asAdmin ? "Pushing uses the site owner's GitHub. Connect GitHub for this account first." : "Connect your GitHub account first."}</p>
          <GitHubConnect onChange={() => void gh.reload()} />
        </div>
      ) : (
        <div className="stack-lg">
          <div className="hint">Signed in to GitHub as <b>{gh.data.login}</b>.</div>
          <div className="segmented">
            <button className={mode === "new" ? "on" : ""} onClick={() => setMode("new")}>New repository</button>
            <button className={mode === "existing" ? "on" : ""} onClick={() => setMode("existing")}>Existing repository</button>
          </div>
          {mode === "new" ? (
            <div className="grid cols-2">
              <Field label="Repository name" value={f.create} onChange={(e) => setF({ ...f, create: e.target.value })} />
              <label className="row" style={{ gap: 8, alignSelf: "end", paddingBottom: 10 }}><Switch on={f.priv} onChange={(v) => setF({ ...f, priv: v })} />Private</label>
            </div>
          ) : repos === null ? <div className="hint"><Spinner /> Loading your repositories…</div> : (
            <label className="field"><span>Repository</span><Select value={f.repo} onChange={(v) => setF({ ...f, repo: v })}
              options={[{ value: "", label: repos.length ? "Pick one" : "No repositories you can push to" }, ...repos.map((r) => ({ value: r.full_name, label: `${r.full_name}${r.private ? " (private)" : ""}` }))]} /></label>
          )}
          <div className="grid cols-2">
            <Field label="Branch (blank = the main branch)" placeholder="main" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })} />
            <Field label="Commit message (optional)" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
          </div>
          <label className="row" style={{ gap: 8 }}><Switch on={f.pages} onChange={(v) => setF({ ...f, pages: v })} />Publish it with GitHub Pages (a free live link; private repositories need a paid GitHub plan)</label>
          <div className="hint">Every file of the site is sent as one commit. Files you removed since the last push are removed from the repository too.</div>
        </div>
      )}
    </Modal>
  );
}
