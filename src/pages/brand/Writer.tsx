import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { fmtInt, timeAgo } from "../../lib/format";
import type { Draft, WriteRequest } from "../../lib/types";
import { Empty, Panel, Pill, Select, Spinner, useAction, useLoad } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { writerOptions } from "../../lib/models";
import { ErrorBoundary } from "../../components/ErrorBoundary";
import { Ext } from "./common";
import DraftEditor, { ReviewPill } from "./DraftEditor";

export const WRITER_LABEL: Record<string, string> = { claude: "Claude", gemini: "Gemini", openai: "ChatGPT", meta: "Meta Muse", plan: "Page review" };

/** Selector for content-analysis engines. */
export function EngineSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { config } = useSession();
  const e = config?.contentEngines;
  const opts = [{ value: "", label: "Engine: auto" }];
  if (e?.claude) opts.push({ value: "claude", label: "Engine: Claude" });
  if (e?.gemini) opts.push({ value: "gemini", label: "Engine: Gemini" });
  if (e?.openai) opts.push({ value: "openai", label: "Engine: ChatGPT" });
  if (e?.meta) opts.push({ value: "meta", label: "Engine: Meta Muse" });
  if (opts.length <= 2) return null;
  return <Select value={value} onChange={onChange} options={opts} style={{ width: 170 }} />;
}

export interface WriterPrefill { kind: string; keyword?: string; target?: string; location?: string; compareId?: number; writer?: string; instructions?: string; nonce: number;
  /** Open this saved draft in the editor (e.g. the optimised page from the page review). */
  openDraft?: number }

export default function Writer({ brandId, prefill, brandName = "" }: { brandId: number; prefill: WriterPrefill | null; brandName?: string }) {
  const { can, config } = useSession();
  const { busy, run } = useAction();
  const list = useLoad(() => api.drafts(brandId), [brandId]);
  const kw = useLoad(() => api.visibility(brandId).catch(() => null), [brandId]);
  const writers = Object.entries(config?.writers ?? {}).filter(([, on]) => on).map(([k]) => k);
  const kinds = config?.writeKinds ?? {};
  const [f, setF] = useState<WriteRequest & { words?: number }>({ kind: "brief", writer: "", keyword: "", location: "", target: "", tone: "", instructions: "" });
  const [sel, setSel] = useState<number | null>(null);
  const [cur, setCur] = useState<Draft | null>(null);
  const [text, setText] = useState("");

  useEffect(() => {
    if (!prefill) return;
    setF((x) => ({ ...x, kind: prefill.kind, keyword: prefill.keyword ?? x.keyword, target: prefill.target ?? x.target, location: prefill.location ?? x.location, compareId: prefill.compareId, writer: prefill.writer ?? x.writer, instructions: prefill.instructions ?? x.instructions }));
    if (prefill.openDraft) { void list.reload(); setSel(prefill.openDraft); }
    document.getElementById("writer-panel")?.scrollIntoView({ behavior: "smooth" });
  }, [prefill]);
  useEffect(() => {
    if (!sel) { setCur(null); return; }
    api.draft(brandId, sel).then((r) => { setCur(r.draft); setText(r.draft.output ?? ""); }).catch(() => setCur(null));
  }, [brandId, sel]);

  const canWrite = can("run_scans") && writers.length > 0;
  const needsKw = f.kind !== "schema" && f.kind !== "custom";
  const needsPage = f.kind === "improve" || f.kind === "sections";
  const set = (k: keyof WriteRequest, v: string | number | undefined) => setF((x) => ({ ...x, [k]: v, ...(k === "keyword" ? { compareId: undefined } : {}) }));
  const drafts = list.data?.drafts ?? [];
  const dirty = cur && text !== (cur.output ?? "");

  return (
    <Panel title="Write content" action={null}>
      <div id="writer-panel" className="stack">
        {writers.length === 0 ? (
          <div className="callout warn"><Icon name="alert" />Content writing isn't connected yet. Add a Claude or Gemini API key on the server{can("own_keys") ? " or under Settings → Your API connections" : ""}.</div>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Drafts use the brand's real details, the live page, and the latest comparison for the keyword (missing subtopics, terms, questions). Anything the writer can't know — reviews, prices, licences, years — is left as an <span className="code">[ADD: …]</span> placeholder for you to fill in.</p>
        )}
        {canWrite && (
          <>
            <div className="grid" style={{ gridTemplateColumns: "1.2fr 0.8fr 1.3fr 1fr", gap: 10 }}>
              <label className="field"><span>What to write</span>
                <Select value={f.kind} onChange={(v) => set("kind", v)} options={Object.entries(kinds).map(([k, l]) => ({ value: k, label: l }))} />
              </label>
              <label className="field"><span>Writer</span>
                <Select value={f.writer ?? ""} onChange={(v) => set("writer", v)} options={writerOptions(config)} />
              </label>
              <label className="field"><span>Keyword{needsKw ? "" : " (optional)"}</span>
                <input className="input" list="writer-kw" value={f.keyword} onChange={(e) => set("keyword", e.target.value)} placeholder="plumber oakland" />
                <datalist id="writer-kw">{(kw.data?.queries ?? []).filter((q) => q.kind === "serp").map((q) => <option key={q.id} value={q.text} />)}</datalist>
              </label>
              <label className="field"><span>Location (optional)</span>
                <input className="input" value={f.location} onChange={(e) => set("location", e.target.value)} placeholder="Oakland, CA" />
              </label>
            </div>
            <div className="grid" style={{ gridTemplateColumns: "1.6fr 1fr 110px", gap: 10 }}>
              <label className="field"><span>Your page{needsPage ? "" : " (optional)"}</span>
                <input className="input" value={f.target} onChange={(e) => set("target", e.target.value)} placeholder="https://…" />
              </label>
              <label className="field"><span>Tone (optional)</span>
                <input className="input" value={f.tone} onChange={(e) => set("tone", e.target.value)} placeholder="friendly, plain-spoken" />
              </label>
              <label className="field"><span>Words</span>
                <input className="input" type="number" min={150} max={4000} value={f.words ?? ""} onChange={(e) => set("words", e.target.value ? Number(e.target.value) : undefined)} placeholder="900" />
              </label>
            </div>
            <label className="field"><span>{f.kind === "custom" ? "Instructions" : "Extra instructions (optional)"}</span>
              <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 70 }} value={f.instructions} onChange={(e) => set("instructions", e.target.value)} placeholder={f.kind === "custom" ? "e.g. Write a 300-word intro for our water heater page aimed at landlords" : "e.g. Mention we serve Alameda County"} />
            </label>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="hint">{f.compareId ? "Using the comparison you picked." : "Uses the latest finished comparison for this keyword, if there is one."}</span>
              <button className="btn primary" disabled={!!busy || (needsKw && !f.keyword?.trim()) || (needsPage && !f.target?.trim()) || (f.kind === "custom" && !f.instructions?.trim())}
                onClick={() => run("w", async () => { const r = await api.write(brandId, f); await list.reload(); setSel(r.draft.id); }, "Draft ready")}>
                {busy === "w" ? <><Spinner /> Writing… (up to a minute)</> : <><Icon name="edit" size={14} />Write</>}
              </button>
            </div>
          </>
        )}

        {drafts.length === 0 ? (writers.length > 0 && <Empty title="No drafts yet" />) : cur ? (
          <div className="stack">
            <div className="row between wrap">
              <div className="row wrap" style={{ gap: 6 }}>
                <button className="btn ghost sm" onClick={() => { if (!dirty || window.confirm("Leave without saving your changes?")) setSel(null); }}>← All drafts</button>
                <Select value={String(cur.id)} onChange={(v) => { if (!dirty || window.confirm("Leave without saving your changes?")) setSel(Number(v)); }}
                  options={drafts.map((d) => ({ value: String(d.id), label: `${d.title} · ${timeAgo(d.created_at)}` }))} style={{ width: 340 }} />
                <Pill>{kinds[cur.kind] ?? cur.kind}</Pill><span className="chip">{WRITER_LABEL[cur.writer] ?? cur.writer} · {cur.model}</span>
                {cur.meta?.usedResearch && <span className="chip on">Used comparison</span>}
                {cur.meta?.usedPage && <span className="chip on">Read the page</span>}
              </div>
              <div className="row">
                <button className="btn ghost sm" title="Delete draft" onClick={() => { if (window.confirm("Delete this draft?")) void run("del", async () => { await api.deleteDraft(brandId, cur.id); setSel(null); await list.reload(); }, "Deleted"); }}><Icon name="trash" size={13} /></button>
              </div>
            </div>
            {cur.target_url && <div className="hint">Page: <Ext url={cur.target_url} max={80} /></div>}
            <ErrorBoundary area="content editor"><DraftEditor draft={cur} brandId={brandId} brandName={brandName} onDraftChange={(d) => { setCur(d); void list.reload(); }} text={text} onChange={setText} dirty={!!dirty} saving={busy === "save"}
              onSave={() => void run("save", async () => { const r = await api.saveDraft(brandId, cur.id, { output: text }); setCur(r.draft); await list.reload(); }, "Saved")} /></ErrorBoundary>
            {cur.meta && ((cur.meta as { fromPlan?: boolean; applied?: number }).fromPlan
              ? <div className="hint" style={{ fontSize: 11 }}>Your page with {(cur.meta as { applied?: number }).applied ?? 0} changes from the page review</div>
              : <div className="hint mono" style={{ fontSize: 11 }}>{fmtInt(cur.meta.inputTokens)} input · {fmtInt(cur.meta.outputTokens)} output tokens · {((cur.meta.ms ?? 0) / 1000).toFixed(1)}s</div>)}
          </div>
        ) : (
          <div className="list" style={{ maxHeight: 620, overflow: "auto" }}>
            {drafts.map((d) => (
              <div key={d.id} className="list-item click" style={{ alignItems: "flex-start" }} onClick={() => setSel(d.id)}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b className="truncate" style={{ display: "block" }}>{d.title} <ReviewPill status={d.review_status} /></b>
                  <div className="hint truncate">{kinds[d.kind] ?? d.kind} · {WRITER_LABEL[d.writer] ?? d.writer} · {timeAgo(d.created_at)}{d.chars ? ` · ${Math.round(d.chars / 5.5)} words` : ""}</div>
                </div>
                <span className="hint">Open →</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}
