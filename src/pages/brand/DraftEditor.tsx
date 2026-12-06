import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type MouseEvent } from "react";
import type { Draft } from "../../lib/types";
import { annotate, termUsage, type ChangeCounts, type Recommend } from "../../lib/changes";
import {
  cleanHtml, exportHtml, fullPage, htmlToMd, joinTitleMeta, mdToHtml, plainText, sanitizeHtml, splitTitleMeta, toJsx, toWordPressBlocks, wordCount,
} from "../../lib/mdhtml";
import { Modal, Pill, Select, Switch, useAction, useLoad, useToast } from "../../components/ui";
import { api } from "../../lib/api";
import { openExternal } from "../../lib/secure";
import { useSession } from "../../lib/session";
import { reviewHtml, toReviewDoc } from "../../lib/review";
import { Icon } from "../../components/Icon";

type View = "visual" | "markdown" | "html";
type ChangeKey = "add" | "edit" | "del" | "rec" | "ph" | "place";

const LEGEND: { key: ChangeKey; label: string; hint: string; count: (c: ChangeCounts) => number }[] = [
  { key: "add", label: "Added", hint: "New content that isn't on your page", count: (c) => c.added },
  { key: "edit", label: "Edited", hint: "Reworded from your page; brighter words are the new wording", count: (c) => c.edited },
  { key: "del", label: "Removed", hint: "On your page now but cut from the rewrite. Click any removed text to keep it", count: (c) => c.removed },
  { key: "rec", label: "More meaning", hint: "Entities, key phrases and terms the top results use (from Semantic Review and Authority Content)", count: (c) => c.terms },
  { key: "place", label: "Where to place", hint: "Where a new section goes on your page. Left out of exports", count: (c) => c.places },
  { key: "ph", label: "Fill in", hint: "[ADD: …] placeholders only you know. Replace before publishing", count: (c) => c.placeholders },
];

function slug(s: string) { return s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "content"; }

function downloadFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function copyRich(html: string, text: string) {
  try {
    const CI = (window as unknown as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
    if (CI && navigator.clipboard?.write) {
      await navigator.clipboard.write([new CI({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
      return;
    }
  } catch { /* fall back */ }
  await navigator.clipboard?.writeText(text);
}

/** WordPress-style editor for a draft: Visual / Markdown / HTML, with the changes colour-coded. */
const REVIEW: Record<string, [string, "good" | "warn" | undefined]> = {
  ready: ["Approved by agency", "good"], sent: ["Waiting for client", undefined], approved: ["Client approved", "good"], changes: ["Changes requested", "warn"],
};

export function ReviewPill({ status }: { status?: string }) {
  const r = status ? REVIEW[status] : undefined;
  return r ? <Pill tone={r[1]}>{r[0]}</Pill> : null;
}

export default function DraftEditor({ draft, text, onChange, onSave, saving, dirty, brandId, brandName = "", onDraftChange }: {
  draft: Draft; text: string; onChange: (md: string) => void; onSave: () => void; saving: boolean; dirty: boolean; brandId: number; brandName?: string;
  onDraftChange?: (d: Draft) => void;
}) {
  const toast = useToast();
  const ed = useRef<HTMLDivElement | null>(null);
  const meta = (draft.meta ?? {}) as Draft["meta"] & { original?: string; recommend?: Recommend[] };
  const rec = useMemo(() => meta?.recommend ?? [], [meta]);
  const allNew = draft.kind === "sections";
  const hasDiff = !!meta?.original || allNew;

  const init = useMemo(() => splitTitleMeta(text), [draft.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [view, setView] = useState<View>("visual");
  const [title, setTitle] = useState(init.title);
  const [metaDesc, setMetaDesc] = useState(init.meta);
  const [body, setBody] = useState(init.body);
  const [htmlSrc, setHtmlSrc] = useState("");
  const [show, setShow] = useState(true);
  const [hidden, setHidden] = useState<Set<ChangeKey>>(new Set());
  const [counts, setCounts] = useState<ChangeCounts | null>(null);
  const [rk, setRk] = useState(0); // bump to re-render the visual editor from `body`
  const [plain, setPlain] = useState("");
  const [menu, setMenu] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importText, setImportText] = useState("");
  const tick = useRef<number | undefined>(undefined);

  // new draft loaded
  useEffect(() => {
    const p = splitTitleMeta(text);
    setTitle(p.title); setMetaDesc(p.meta); setBody(p.body); setView("visual"); setRk((k) => k + 1);
  }, [draft.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentBody = useCallback(() => {
    if (view === "visual" && ed.current) return htmlToMd(ed.current);
    if (view === "html") return htmlToMd(sanitizeHtml(htmlSrc));
    return body;
  }, [view, body, htmlSrc]);

  const emit = useCallback((b?: string, t = title, m = metaDesc) => onChange(joinTitleMeta(t, m, b ?? currentBody())), [onChange, title, metaDesc, currentBody]);

  // paint the visual editor
  useEffect(() => {
    if (view !== "visual" || !ed.current) return;
    ed.current.innerHTML = mdToHtml(body) || "<p><br></p>";
    setCounts(show ? annotate(ed.current, { original: meta?.original, allNew, recommend: rec }) : null);
    setPlain(ed.current.innerText);
  }, [rk, view, show]); // eslint-disable-line react-hooks/exhaustive-deps

  const onInput = () => {
    window.clearTimeout(tick.current);
    tick.current = window.setTimeout(() => { if (ed.current) { setPlain(ed.current.innerText); emit(htmlToMd(ed.current)); } }, 250);
  };

  const switchView = (v: View) => {
    if (v === view) return;
    const b = currentBody();
    setBody(b);
    if (v === "html") setHtmlSrc(exportHtml(cleanHtml(mdToHtml(b), { dropPlacement: false })));
    setView(v); setRk((k) => k + 1);
    emit(b);
  };

  const recheck = () => { const b = currentBody(); setBody(b); setRk((k) => k + 1); emit(b); };

  const exec = (cmd: string, arg?: string) => { ed.current?.focus(); document.execCommand(cmd, false, arg); onInput(); };
  const link = () => { const u = window.prompt("Link URL", "https://"); if (u) exec("createLink", u); };

  const onPaste = (e: ClipboardEvent) => {
    const html = e.clipboardData.getData("text/html");
    const txt = e.clipboardData.getData("text/plain");
    e.preventDefault();
    if (html) document.execCommand("insertHTML", false, sanitizeHtml(html));
    else if (/^(#{1,6}\s|[-*]\s|\d+\.\s)/m.test(txt)) document.execCommand("insertHTML", false, mdToHtml(txt));
    else document.execCommand("insertText", false, txt);
    onInput();
  };

  // click removed text to keep it
  const onClick = (e: MouseEvent) => {
    const del = (e.target as HTMLElement).closest(".chg-del") as HTMLElement | null;
    if (!del || !ed.current?.contains(del)) return;
    if (del.classList.contains("chg-block")) { del.classList.remove("chg-del", "chg-block"); del.removeAttribute("title"); }
    else del.replaceWith(document.createTextNode(del.textContent ?? ""));
    setCounts((c) => (c ? { ...c, removed: Math.max(0, c.removed - 1) } : c));
    onInput();
    toast("Kept");
  };

  // the colour-coded review, built off-screen from the current text so it matches what you see
  const { can } = useSession();
  const { busy: sbusy, run } = useAction();
  const shares = useLoad(() => api.draftShares(brandId, draft.id), [brandId, draft.id]);
  const [shareDays, setShareDays] = useState("30");
  const reviewDoc = () => {
    const div = document.createElement("div");
    div.innerHTML = mdToHtml(currentBody());
    const c = annotate(div, { original: meta?.original, allNew, recommend: rec });
    return toReviewDoc(div, { title, meta: metaDesc, keyword: draft.keyword ?? "", url: draft.target_url ?? "", kind: draft.kind, counts: c });
  };
  const copyLink = async (u: string) => { try { await navigator.clipboard.writeText(u); toast("Link copied"); } catch { toast(u); } };
  const liveShares = (shares.data?.shares ?? []).filter((x) => !x.revoked_at && !(x.expires_at && new Date(x.expires_at) < new Date()));
  const [sendTo, setSendTo] = useState<number | null>(null);
  const [toAddr, setToAddr] = useState("");
  const [toMsg, setToMsg] = useState("");
  const status = draft.review_status ?? "draft";

  const clean = () => cleanHtml(view === "visual" && ed.current ? ed.current.innerHTML : mdToHtml(currentBody()));
  const docTitle = title || draft.title;
  const exportsList: { label: string; hint: string; run: () => void | Promise<void> }[] = [
    { label: "WordPress (block editor)", hint: "Copies blocks. In WordPress: ⋮ → Code editor, paste, then back to Visual. The title goes in the Title field.", run: async () => { await navigator.clipboard?.writeText(toWordPressBlocks(clean())); toast("WordPress blocks copied"); } },
    { label: "WordPress (classic) / HTML", hint: "Clean HTML for the Text tab, Elementor's HTML widget, Webflow embeds or any CMS.", run: async () => { await navigator.clipboard?.writeText(exportHtml(clean())); toast("HTML copied"); } },
    { label: "Formatted text", hint: "Paste straight into Google Docs, Wix, Squarespace, Webflow, Shopify or WordPress visual editors.", run: async () => { const h = exportHtml(clean()); await copyRich(h, plainText(h)); toast("Formatted text copied"); } },
    { label: "Markdown", hint: "For Ghost, GitHub, Notion, static sites and docs tools.", run: async () => { await navigator.clipboard?.writeText(joinTitleMeta(title, metaDesc, htmlToMd(clean()))); toast("Markdown copied"); } },
    { label: "React / JSX component", hint: "For Next.js, Gatsby and other JavaScript sites.", run: async () => { await navigator.clipboard?.writeText(toJsx(clean())); toast("JSX copied"); } },
    { label: "Plain text", hint: "No formatting.", run: async () => { await navigator.clipboard?.writeText(plainText(clean())); toast("Text copied"); } },
  ];
  const downloads: { label: string; run: () => void }[] = [
    { label: ".html page", run: () => downloadFile(`${slug(docTitle)}.html`, fullPage(docTitle, metaDesc, clean()), "text/html;charset=utf-8") },
    { label: ".md", run: () => downloadFile(`${slug(docTitle)}.md`, joinTitleMeta(title, metaDesc, htmlToMd(clean())), "text/markdown;charset=utf-8") },
    { label: ".json", run: () => downloadFile(`${slug(docTitle)}.json`, JSON.stringify({ title, metaDescription: metaDesc, html: exportHtml(clean()), markdown: htmlToMd(clean()), wordpressBlocks: toWordPressBlocks(clean()), keyword: draft.keyword, url: draft.target_url || undefined }, null, 2), "application/json") },
    { label: "Word (.doc)", run: () => downloadFile(`${slug(docTitle)}.doc`, fullPage(docTitle, metaDesc, clean()), "application/msword") },
  ];

  const doImport = () => {
    const src = importText.trim();
    if (!src) return;
    const md = /<\/?[a-z][\s\S]*>/i.test(src) ? htmlToMd(sanitizeHtml(src.replace(/<!--[\s\S]*?-->/g, ""))) : src;
    const p = splitTitleMeta(md);
    if (p.title) setTitle(p.title);
    if (p.meta) setMetaDesc(p.meta);
    setBody(p.body); setView("visual"); setRk((k) => k + 1); setImporting(false); setImportText("");
    onChange(joinTitleMeta(p.title || title, p.meta || metaDesc, p.body));
    toast("Imported");
  };

  const wc = wordCount(view === "visual" ? plain : view === "markdown" ? body : htmlSrc.replace(/<[^>]+>/g, " "));
  const usage = useMemo(() => termUsage(view === "visual" ? plain : body, rec), [plain, body, rec, view]);
  const usedN = usage.filter((u) => u.used).length;
  const edClass = ["wp-doc", show ? "" : "chg-off", ...Array.from(hidden).map((h) => `hide-${h}`)].join(" ");

  return (
    <div className="wp-editor">
      <div className="wp-main">
        <input className="wp-title" value={title} placeholder="Add title (SEO title)" onChange={(e) => { setTitle(e.target.value); emit(undefined, e.target.value); }} />
        <div className="wp-bar">
          <div className="wp-tools">
            {view === "visual" ? (
              <>
                <select className="wp-select" defaultValue="" onChange={(e) => { if (e.target.value) exec("formatBlock", e.target.value); e.target.value = ""; }} title="Paragraph style">
                  <option value="">Paragraph style</option>
                  <option value="P">Paragraph</option><option value="H2">Heading 2</option><option value="H3">Heading 3</option><option value="H4">Heading 4</option><option value="H1">Heading 1</option><option value="BLOCKQUOTE">Quote</option>
                </select>
                <button className="wp-btn" title="Bold (Ctrl+B)" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("bold")}><b>B</b></button>
                <button className="wp-btn" title="Italic (Ctrl+I)" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("italic")}><i>I</i></button>
                <button className="wp-btn" title="Bulleted list" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("insertUnorderedList")}>• ≡</button>
                <button className="wp-btn" title="Numbered list" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("insertOrderedList")}>1.≡</button>
                <button className="wp-btn" title="Insert link" onMouseDown={(e) => e.preventDefault()} onClick={link}><Icon name="link" size={13} /></button>
                <button className="wp-btn" title="Remove link" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("unlink")}>⛓̸</button>
                <button className="wp-btn" title="Horizontal line" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("insertHorizontalRule")}>―</button>
                <button className="wp-btn" title="Clear formatting" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("removeFormat")}>T̸</button>
                <span className="wp-sep" />
                <button className="wp-btn" title="Undo (Ctrl+Z)" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("undo")}>↶</button>
                <button className="wp-btn" title="Redo (Ctrl+Y)" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("redo")}>↷</button>
              </>
            ) : <span className="hint">{view === "markdown" ? "Editing Markdown" : "Editing HTML. Switch back to Visual to see the colours."}</span>}
          </div>
          <div className="wp-tabs">
            {(["visual", "markdown", "html"] as View[]).map((v) => (
              <button key={v} className={`wp-tab${view === v ? " on" : ""}`} onClick={() => switchView(v)}>{v === "visual" ? "Visual" : v === "markdown" ? "Markdown" : "HTML"}</button>
            ))}
          </div>
        </div>
        {view === "visual" && (
          <div className="wp-legend">
            <span className="row" style={{ gap: 6, marginRight: 4 }}><Switch on={show} onChange={(v) => { setBody(currentBody()); setShow(v); }} label="Show changes" /><span className="hint">Show changes</span></span>
            {show && LEGEND.filter((l) => !counts || l.count(counts) > 0 || (l.key === "rec" && rec.length > 0) || (hasDiff && (l.key === "add" || l.key === "edit" || l.key === "del"))).map((l) => (
              <button key={l.key} title={l.hint} className={`wp-key key-${l.key}${hidden.has(l.key) ? " off" : ""}`}
                onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(l.key)) n.delete(l.key); else n.add(l.key); return n; })}>
                <i />{l.label}{counts ? <span className="n">{l.count(counts)}</span> : null}
              </button>
            ))}
            {show && <button className="btn ghost sm" title="Re-colour after your edits" onClick={recheck}><Icon name="refresh" size={12} />Re-check</button>}
          </div>
        )}
        <div className="wp-surface">
          {view === "visual" && (
            <div ref={ed} className={edClass} contentEditable suppressContentEditableWarning spellCheck onInput={onInput} onPaste={onPaste} onClick={onClick} />
          )}
          {view === "markdown" && <textarea className="wp-code" value={body} spellCheck onChange={(e) => { setBody(e.target.value); emit(e.target.value); }} />}
          {view === "html" && <textarea className="wp-code" value={htmlSrc} spellCheck={false} onChange={(e) => { setHtmlSrc(e.target.value); emit(htmlToMd(sanitizeHtml(e.target.value))); }} />}
        </div>
        <div className="wp-status">
          <span>Word count: {wc.toLocaleString()}</span>
          <span>~{Math.max(1, Math.round(wc / 230))} min read</span>
          {meta?.original ? <span>Compared with your live page</span> : allNew ? <span>Everything here is new content</span> : null}
          <span style={{ marginLeft: "auto" }}>{dirty ? "Unsaved changes" : "Saved"}</span>
        </div>
      </div>

      <aside className="wp-side">
        <div className="wp-box">
          <div className="wp-box-h">Publish</div>
          <div className="stack" style={{ gap: 8 }}>
            <button className="btn primary" disabled={!dirty || saving} onClick={onSave}>{saving ? "Saving…" : "Save draft"}</button>
            <div style={{ position: "relative" }}>
              <button className="btn" style={{ width: "100%" }} onClick={() => setMenu((m) => !m)}><Icon name="upload" size={13} />Send to your website ▾</button>
              {menu && (
                <div className="wp-menu" onMouseLeave={() => setMenu(false)}>
                  <div className="wp-menu-h">Copy for…</div>
                  {exportsList.map((x) => (
                    <button key={x.label} className="wp-menu-i" onClick={() => { void x.run(); setMenu(false); }}><b>{x.label}</b><span>{x.hint}</span></button>
                  ))}
                  <div className="wp-menu-h">Download</div>
                  <div className="row wrap" style={{ gap: 6, padding: "4px 10px 10px" }}>
                    {downloads.map((d) => <button key={d.label} className="btn sm" onClick={() => { d.run(); setMenu(false); }}><Icon name="download" size={12} />{d.label}</button>)}
                  </div>
                </div>
              )}
            </div>
            <button className="btn ghost sm" onClick={() => setImporting(true)}><Icon name="file" size={13} />Import HTML, WordPress or Markdown</button>
          </div>
        </div>

        <div className="wp-box">
          <div className="wp-box-h">Client approval <ReviewPill status={status} /></div>
          {draft.review_note && status !== "draft" && <p className="hint" style={{ margin: "0 0 8px" }}>{draft.review_note}{draft.reviewed_at ? ` · ${new Date(draft.reviewed_at).toLocaleDateString()}` : ""}</p>}
          <div className="row wrap" style={{ gap: 6, marginBottom: 10 }}>
            {status === "draft" || status === "changes"
              ? <button className="btn sm primary" disabled={!!sbusy || dirty} title={dirty ? "Save the draft first" : "Mark the changes as approved by your team, ready to send to the client"} onClick={() => run("appr", async () => { const r = await api.reviewDraft(brandId, draft.id, "ready"); onDraftChange?.(r.draft); }, "Changes approved")}><Icon name="check" size={12} />Approve changes</button>
              : <button className="btn sm ghost" disabled={!!sbusy} onClick={() => run("unappr", async () => { const r = await api.reviewDraft(brandId, draft.id, "draft"); onDraftChange?.(r.draft); }, "Back to draft")}>Back to draft</button>}
          </div>
          <p className="hint" style={{ margin: "0 0 8px" }}>Share a colour-coded copy with a legend. The client can approve it or request changes right on the page, and you're emailed their answer.</p>
          <div className="stack" style={{ gap: 8 }}>
            {can("share_reports") && (
              <div className="row" style={{ gap: 6 }}>
                <Select value={shareDays} onChange={setShareDays} style={{ flex: 1 }} options={[{ value: "7", label: "Link expires in 7 days" }, { value: "30", label: "Expires in 30 days" }, { value: "90", label: "Expires in 90 days" }, { value: "0", label: "Never expires" }]} />
                <button className="btn primary sm" disabled={!!sbusy} onClick={() => run("rshare", async () => { const r = await api.createDraftShare(brandId, draft.id, { doc: reviewDoc(), days: Number(shareDays) }); await shares.reload(); await copyLink(r.share.url); })}><Icon name="share" size={12} />Create link</button>
              </div>
            )}
            {liveShares.map((x) => (
              <div key={x.id} className="wp-share">
                <div style={{ minWidth: 0 }}>
                  <div className="hint">Link · {x.views} view{x.views === 1 ? "" : "s"} · {x.expires_at ? `expires ${new Date(x.expires_at).toLocaleDateString()}` : "never expires"}{x.sent_to ? ` · sent to ${x.sent_to}` : ""}</div>
                  {x.decision && <div className={`wp-decision ${x.decision.outdated ? "old" : x.decision.decision}`}>
                    <b>{x.decision.decision === "approved" ? "✓ Approved" : "✎ Changes requested"} by {x.decision.name}</b> · {new Date(x.decision.created_at).toLocaleDateString()}{x.decision.outdated ? " · for an earlier version" : ""}
                    {x.decision.comment && <div className="wp-decision-c">“{x.decision.comment}”</div>}
                  </div>}
                  {sendTo === x.id && (
                    <div className="stack" style={{ gap: 6, marginTop: 6 }}>
                      <input className="input" placeholder="client@example.com" value={toAddr} onChange={(e) => setToAddr(e.target.value)} />
                      <textarea className="input" style={{ minHeight: 60, fontFamily: "var(--font-sans)" }} placeholder="Message (optional)" value={toMsg} onChange={(e) => setToMsg(e.target.value)} />
                      <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                        <button className="btn ghost sm" onClick={() => setSendTo(null)}>Cancel</button>
                        <button className="btn primary sm" disabled={!!sbusy || !toAddr.trim()} onClick={() => run("send", async () => { await api.sendDraftShare(brandId, draft.id, x.id, { to: [toAddr], message: toMsg }); setSendTo(null); setToAddr(""); setToMsg(""); await shares.reload(); onDraftChange?.({ ...draft, review_status: status === "approved" || status === "changes" ? status : "sent" }); }, "Sent for approval")}><Icon name="mail" size={12} />Send</button>
                      </div>
                    </div>
                  )}
                </div>
                <div className="row" style={{ gap: 4, alignSelf: "flex-start" }}>
                  {can("share_reports") && <button className="btn ghost sm" title="Email this link to the client for approval" onClick={() => setSendTo(sendTo === x.id ? null : x.id)}><Icon name="mail" size={12} /></button>}
                  <button className="btn ghost sm" title="Copy link" onClick={() => void copyLink(x.url)}><Icon name="copy" size={12} /></button>
                  <button className="btn ghost sm" title="Open" onClick={() => void openExternal(x.url)}><Icon name="external" size={12} /></button>
                  {can("share_reports") && <button className="btn ghost sm" title="Replace what the link shows with the current draft" disabled={!!sbusy} onClick={() => run("rup", async () => { await api.updateDraftShare(brandId, draft.id, x.id, { doc: reviewDoc() }); await shares.reload(); }, "Link updated with this version")}>Update</button>}
                  {can("share_reports") && <button className="btn ghost sm" disabled={!!sbusy} onClick={() => run("rrv", async () => { await api.revokeDraftShare(brandId, draft.id, x.id); await shares.reload(); }, "Link revoked")}>Revoke</button>}
                </div>
              </div>
            ))}
            <div className="row wrap" style={{ gap: 6 }}>
              <button className="btn sm" onClick={() => downloadFile(`${slug(docTitle)}-review.html`, reviewHtml(reviewDoc(), brandName), "text/html;charset=utf-8")}><Icon name="download" size={12} />Review copy (.html)</button>
              <button className="btn sm" onClick={() => downloadFile(`${slug(docTitle)}-review.doc`, reviewHtml(reviewDoc(), brandName), "application/msword")}><Icon name="download" size={12} />Word (.doc)</button>
            </div>
            <span className="hint">The .html copy opens in any browser; print it to save a PDF with the colours.</span>
          </div>
        </div>

        <div className="wp-box">
          <div className="wp-box-h">Search preview</div>
          <div className="serp">
            <div className="serp-t">{title || draft.title}</div>
            <div className="serp-u">{draft.target_url || "your-site.com › page"}</div>
            <div className="serp-d">{metaDesc || "Add a meta description."}</div>
          </div>
          <label className="field" style={{ marginTop: 10 }}><span>Meta description</span>
            <textarea className="input" style={{ minHeight: 70, fontFamily: "var(--font-sans)" }} value={metaDesc} onChange={(e) => { setMetaDesc(e.target.value); emit(undefined, title, e.target.value); }} />
          </label>
          <LenBar label="Title" n={title.length} max={60} />
          <LenBar label="Meta" n={metaDesc.length} max={155} min={120} />
        </div>

        {rec.length > 0 && (
          <div className="wp-box">
            <div className="wp-box-h">More meaning <span className="hint">{usedN}/{usage.length} used</span></div>
            <p className="hint" style={{ margin: "0 0 8px" }}>From the comparison and Authority Content. Click one to add it where your cursor is.</p>
            <div className="wp-terms">
              {usage.map((u) => (
                <button key={u.kind + u.text} className={`wp-term${u.used ? " used" : ""}`} title={u.used ? "Already in the draft" : u.kind === "question" ? "A question people ask: answer it in its own section" : "Not in the draft yet"}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const s = window.getSelection();
                    if (view === "visual" && ed.current && s?.rangeCount && ed.current.contains(s.anchorNode)) { exec("insertText", u.text); }
                    else { void navigator.clipboard?.writeText(u.text); toast("Copied"); }
                  }}>
                  {u.used ? "✓ " : u.kind === "question" ? "? " : "+ "}{u.text}<em>{u.kind}</em>
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>

      {importing && (
        <Modal title="Import content" onClose={() => setImporting(false)}
          footer={<><button className="btn" onClick={() => setImporting(false)}>Cancel</button><button className="btn primary" disabled={!importText.trim()} onClick={doImport}>Import</button></>}>
          <p className="muted" style={{ marginTop: 0 }}>Paste HTML (from a page's source, WordPress's Code editor or Text tab, Elementor, Webflow) or Markdown. It replaces what's in the editor. Scripts, styles and layout code are stripped out.</p>
          <textarea className="input" style={{ minHeight: 280 }} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="<h2>…</h2><p>…</p>  or  ## Heading" />
        </Modal>
      )}
    </div>
  );
}

function LenBar({ label, n, max, min = 30 }: { label: string; n: number; max: number; min?: number }) {
  const tone = n === 0 ? "bad" : n > max ? "bad" : n < min ? "warn" : "good";
  return (
    <div className="lenbar">
      <div className="row between"><span className="hint">{label}</span><span className={`hint ${tone}`}>{n}/{max}</span></div>
      <div className="track"><i className={tone} style={{ width: `${Math.min(100, (n / max) * 100)}%` }} /></div>
    </div>
  );
}
