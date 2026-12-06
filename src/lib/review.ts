// Turns the editor's colour-coded view into a structured review document (never raw HTML), used for the
// shared review link (rendered by the server) and the downloadable review copy (rendered here).

import type { ChangeCounts } from "./changes";

export interface ReviewRun { s: string; b?: boolean; i?: boolean; h?: string; c?: string; k?: string }
export interface ReviewBlock { t: string; r?: ReviewRun[]; x?: string; items?: { r: ReviewRun[]; x?: string }[]; rows?: ReviewRun[][][]; s?: string }
export interface ReviewDoc { title: string; meta: string; keyword: string; url: string; kind: string; counts: Record<string, number>; blocks: ReviewBlock[] }

const CHG: [string, string][] = [["chg-ins", "ins"], ["chg-add", "add"], ["chg-edit", "edit"], ["chg-del", "del"], ["chg-rec", "rec"], ["chg-ph", "ph"]];

function runs(el: Node): ReviewRun[] {
  const out: ReviewRun[] = [];
  const walk = (n: Node, st: { b?: boolean; i?: boolean; h?: string; c?: string; k?: string }) => {
    if (n.nodeType === 3) {
      const s = (n.textContent ?? "").replace(/ /g, " ");
      if (!s) return;
      const last = out[out.length - 1];
      if (last && last.b === st.b && last.i === st.i && last.h === st.h && last.c === st.c && last.k === st.k) last.s += s;
      else out.push({ s, ...st });
      return;
    }
    if (n.nodeType !== 1) return;
    const e = n as HTMLElement;
    if (e.tagName === "BR") { walk(document.createTextNode("\n"), st); return; }
    const next = { ...st };
    if (e.tagName === "STRONG" || e.tagName === "B") next.b = true;
    if (e.tagName === "EM" || e.tagName === "I") next.i = true;
    if (e.tagName === "A") next.h = e.getAttribute("href") ?? undefined;
    for (const [cls, code] of CHG) if (e.classList.contains(cls)) { next.c = code; if (code === "rec") next.k = e.dataset.kind; break; }
    e.childNodes.forEach((c) => walk(c, next));
  };
  el.childNodes.forEach((c) => walk(c, {}));
  // drop undefined keys so the JSON stays small
  return out.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && v !== false && v !== "")) as ReviewRun);
}

const blockX = (e: Element) => (e.classList.contains("chg-place") ? "place" : e.classList.contains("chg-del") ? "del" : undefined);

/** Reads the annotated editor DOM. */
export function toReviewDoc(root: HTMLElement, meta: { title: string; meta: string; keyword: string; url: string; kind: string; counts: ChangeCounts | null }): ReviewDoc {
  const blocks: ReviewBlock[] = [];
  const visit = (e: Element) => {
    const t = e.tagName;
    if (/^H[1-6]$/.test(t)) blocks.push({ t: t.toLowerCase(), r: runs(e), x: blockX(e) });
    else if (t === "P" || t === "DIV") { const r = runs(e); if (r.some((x) => x.s.trim())) blocks.push({ t: "p", r, x: blockX(e) }); }
    else if (t === "UL" || t === "OL") blocks.push({ t: t.toLowerCase(), items: Array.from(e.children).filter((li) => li.tagName === "LI").map((li) => ({ r: runs(li), x: blockX(li) })) });
    else if (t === "BLOCKQUOTE") Array.from(e.children).forEach((c) => blocks.push({ t: "quote", r: runs(c), x: blockX(c) }));
    else if (t === "PRE") blocks.push({ t: "pre", s: e.textContent ?? "" });
    else if (t === "TABLE") blocks.push({ t: "table", rows: Array.from(e.querySelectorAll("tr")).map((tr) => Array.from(tr.children).map((td) => runs(td))) });
    else if (t === "HR") blocks.push({ t: "hr" });
    else { const r = runs(e); if (r.some((x) => x.s.trim())) blocks.push({ t: "p", r }); }
  };
  Array.from(root.children).forEach(visit);
  const c = meta.counts;
  return {
    title: meta.title, meta: meta.meta, keyword: meta.keyword, url: meta.url, kind: meta.kind, blocks,
    counts: c ? { added: c.added, edited: c.edited, removed: c.removed, terms: c.terms, places: c.places, placeholders: c.placeholders } : {},
  };
}

// ---------- downloadable review copy (same look as the shared page) ----------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const safeHref = (h?: string) => (h && /^(https?:|mailto:|tel:)/i.test(h.trim()) ? h.trim() : "");
const CLS: Record<string, [string, string]> = { add: ["chg-add", "Added"], edit: ["chg-edit", "Edited"], ins: ["chg-edit chg-ins", "New wording"], del: ["chg-del", "Removed"], rec: ["chg-rec", "More meaning"], ph: ["chg-ph", "Fill in"] };

function runsHtml(rs: ReviewRun[] = []) {
  return rs.map((r) => {
    let t = esc(r.s).replace(/\n/g, "<br>");
    if (r.b) t = `<strong>${t}</strong>`;
    if (r.i) t = `<em>${t}</em>`;
    const h = safeHref(r.h);
    if (h) t = `<a href="${esc(h)}">${t}</a>`;
    const c = r.c ? CLS[r.c] : undefined;
    if (c) t = `<span class="${c[0]}" title="${c[1]}${r.k ? " · " + esc(r.k) : ""}">${t}</span>`;
    return t;
  }).join("");
}

const bx = (x?: string) => (x === "place" ? ' class="chg-place"' : x === "del" ? ' class="chg-del chg-block"' : "");

export const REVIEW_CSS = `body{margin:0;background:#f4f5f7;color:#16181d;font:16px/1.7 Inter,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.wrap{max-width:860px;margin:0 auto;padding:32px 20px 60px}.top{display:flex;justify-content:space-between;gap:12px;color:#5b6477;font-size:13px;margin-bottom:12px}.top b{color:#16181d}
.card{background:#fff;border:1px solid #e3e6ea;border-radius:14px;padding:30px 38px}
.serp{border:1px solid #e3e6ea;border-radius:12px;background:#fff;padding:14px 18px;margin-bottom:14px;font-family:Arial,sans-serif}.serp .t{color:#1a0dab;font-size:18px}.serp .u{color:#4d5156;font-size:13px}.serp .d{color:#4d5156;font-size:14px}
.legend{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}.legend span{display:inline-flex;align-items:center;gap:6px;border:1px solid #e3e6ea;background:#fff;border-radius:999px;padding:4px 11px;font-size:12.5px;font-weight:600}.legend i{width:11px;height:11px;border-radius:3px;display:inline-block}.legend em{font-style:normal;color:#8a93a3;font-weight:500}
h1{font-size:30px;line-height:1.25;margin:0 0 14px}h2{font-size:23px;margin:26px 0 10px}h3{font-size:19px;margin:20px 0 8px}p{margin:0 0 14px}ul,ol{margin:0 0 14px;padding-left:26px}
blockquote{margin:0 0 14px;padding:4px 16px;border-left:3px solid #d0d5dc;color:#4d5156}a{color:#1f6fd1}table{border-collapse:collapse;width:100%;margin:0 0 14px;font-size:14px}th,td{border:1px solid #d0d5dc;padding:6px 10px;text-align:left}
pre{background:#f4f5f7;border:1px solid #e3e6ea;border-radius:8px;padding:12px;font:12.5px/1.5 Consolas,monospace;white-space:pre-wrap}hr{border:0;border-top:1px solid #d0d5dc;margin:22px 0}
.chg-add{background:#d9f0e2;border-bottom:2px solid #11994f}.chg-edit{background:#e3edfa}.chg-ins{background:#c9dcf5;border-bottom:2px solid #1f6fd1}
.chg-del{color:#d1392a;text-decoration:line-through;background:#fbe7e5}p.chg-del,li.chg-del{padding:4px 8px}
.chg-rec{text-decoration:underline dotted #7a3fd6 2px;text-underline-offset:3px;border-bottom:1px dotted #7a3fd6}
.chg-ph{background:#fff4d6;color:#8a5a00;border:1px dashed #c98a00;font-weight:600}
.chg-place{border-left:3px solid #8a3fd6;background:#f1e9fb;color:#4d5156;padding:6px 12px;font-size:14px}
.foot{color:#8a93a3;font-size:12px;margin-top:16px;text-align:center}
@media print{body{background:#fff}.card{border:0;padding:0}.wrap{padding:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;

const LEGEND: [string, string, string][] = [["added", "Added", "#11994f"], ["edited", "Edited", "#1f6fd1"], ["removed", "Removed", "#d1392a"], ["terms", "More meaning", "#7a3fd6"], ["places", "Where to place", "#8a3fd6"], ["placeholders", "Fill in", "#c98a00"]];

/** A standalone, colour-coded HTML review copy (opens in any browser, prints to PDF, opens in Word). */
export function reviewHtml(doc: ReviewDoc, brand: string): string {
  const body = doc.blocks.map((b) => {
    if (/^h[1-6]$/.test(b.t)) return `<${b.t}${bx(b.x)}>${runsHtml(b.r)}</${b.t}>`;
    if (b.t === "p") return `<p${bx(b.x)}>${runsHtml(b.r)}</p>`;
    if (b.t === "quote") return `<blockquote><p${bx(b.x)}>${runsHtml(b.r)}</p></blockquote>`;
    if (b.t === "ul" || b.t === "ol") return `<${b.t}>${(b.items ?? []).map((it) => `<li${bx(it.x)}>${runsHtml(it.r)}</li>`).join("")}</${b.t}>`;
    if (b.t === "pre") return `<pre>${esc(b.s ?? "")}</pre>`;
    if (b.t === "table") return `<table>${(b.rows ?? []).map((row, i) => `<tr>${row.map((cell) => (i === 0 ? `<th>${runsHtml(cell)}</th>` : `<td>${runsHtml(cell)}</td>`)).join("")}</tr>`).join("")}</table>`;
    if (b.t === "hr") return "<hr>";
    return "";
  }).join("\n");
  const legend = LEGEND.filter(([k]) => (doc.counts[k] ?? 0) > 0).map(([k, l, c]) => `<span><i style="background:${c}"></i>${l} <em>${doc.counts[k]}</em></span>`).join("");
  const serp = doc.title || doc.meta ? `<div class="serp"><div class="t">${esc(doc.title)}</div><div class="u">${esc(doc.url || "your-site.com")}</div><div class="d">${esc(doc.meta)}</div></div>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(doc.title || doc.keyword || "Draft")} · review</title><style>${REVIEW_CSS}</style></head>
<body><div class="wrap"><div class="top"><span><b>${esc(brand)}</b> · content review${doc.keyword ? ` for “${esc(doc.keyword)}”` : ""}</span><span>${new Date().toLocaleString()}</span></div>
${serp}<div class="legend">${legend}</div><div class="card">${body}</div>
<div class="foot">Colours: green added · blue edited · red struck-through removed · purple underline adds meaning · amber to fill in · purple bar: where a new section goes.</div></div></body></html>`;
}
