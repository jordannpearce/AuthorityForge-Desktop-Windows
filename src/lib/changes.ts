// Colours a draft for the content editor: what a rewrite added, edited and removed compared with the
// live page, where new sections go, the recommended terms that add meaning, and [ADD: …] placeholders.

export interface Recommend { text: string; kind: string }
export interface ChangeCounts { added: number; edited: number; removed: number; terms: number; placeholders: number; places: number }

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? [];

/** Sentences with their character ranges. */
function sentences(text: string): { s: number; e: number }[] {
  const out: { s: number; e: number }[] = [];
  const re = /[^.!?\n]+(?:[.!?]+["')\]]*|\n|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (!m[0]) { re.lastIndex++; continue; }
    let s = m.index, e = m.index + m[0].length;
    while (s < e && /\s/.test(text[s])) s++;
    while (e > s && /\s/.test(text[e - 1])) e--;
    if (e > s) out.push({ s, e });
  }
  return out;
}

function lcs(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : Math.max(prev[j], prev[j - 1]);
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** Word-level diff: which words of b are new, and which words of a were dropped (with the b-index they sat before). */
function wordDiff(a: string[], b: string[]) {
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const insB = new Set<number>(); const del: { at: number; text: string }[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) { del.push({ at: j, text: a[i] }); i++; } else { insB.add(j); j++; }
  }
  while (i < n) del.push({ at: m, text: a[i++] });
  while (j < m) insB.add(j++);
  return { insB, del };
}

interface OrigSentence { text: string; w: string[]; set: Set<string>; used: boolean }

type Cls = "" | "add" | "edit" | "ins";

/**
 * Decorates editor HTML in place. `original` is the live page copy (rewrites); `allNew` marks every
 * block as added (missing sections). Returns counts for the legend.
 */
export function annotate(root: HTMLElement, opts: { original?: string; allNew?: boolean; recommend?: Recommend[] }): ChangeCounts {
  const counts: ChangeCounts = { added: 0, edited: 0, removed: 0, terms: 0, placeholders: 0, places: 0 };
  const doc = root.ownerDocument;
  const orig: OrigSentence[] = [];
  if (opts.original) {
    for (const r of sentences(opts.original)) {
      const t = opts.original.slice(r.s, r.e); const w = words(t);
      if (w.length >= 3) orig.push({ text: t, w, set: new Set(w), used: false });
    }
  }
  const blocks = Array.from(root.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,td,th")).filter((b) => !b.querySelector("p,li,h1,h2,h3,h4,td"));
  let lastOrig = -1;

  for (const block of blocks) {
    const text = block.textContent ?? "";
    // "Place:" lines from the Missing sections writer.
    if (/^\s*(\*?\s*)?(place|placement|where (it|this) fits|where to place)\s*[:—-]/i.test(text) || (block.tagName === "P" && block.children.length === 1 && block.firstElementChild?.tagName === "EM" && /^\s*(place|where|add (this|it)|insert|fits)/i.test(text))) {
      block.classList.add("chg-place"); block.setAttribute("title", "Where to place this on your page (left out of exports)"); counts.places++;
      continue;
    }
    const cls: Cls[] = new Array(text.length).fill("");
    const dels: { pos: number; text: string }[] = [];
    let blockMatched: number[] = [];
    if (opts.allNew) {
      cls.fill("add"); if (text.trim()) counts.added++;
    } else if (orig.length) {
      for (const r of sentences(text)) {
        const sw = words(text.slice(r.s, r.e)); if (sw.length < 2) continue;
        const sset = new Set(sw);
        // candidates by word overlap, then the closest by longest common subsequence
        const cand = orig.map((o, k) => { let inter = 0; sset.forEach((x) => { if (o.set.has(x)) inter++; }); return { k, j: inter / (sset.size + o.set.size - inter) }; })
          .filter((c) => c.j > 0.2).sort((x, y) => y.j - x.j).slice(0, 4);
        let best = -1, ratio = 0;
        for (const c of cand) { const q = (2 * lcs(sw, orig[c.k].w)) / (sw.length + orig[c.k].w.length); if (q > ratio) { ratio = q; best = c.k; } }
        if (ratio >= 0.9) { orig[best].used = true; blockMatched.push(best); continue; }
        if (ratio >= 0.5) {
          orig[best].used = true; blockMatched.push(best); counts.edited++;
          for (let i = r.s; i < r.e; i++) cls[i] = "edit";
          // which words inside the sentence are new, and which were dropped
          const toks: { s: number; e: number }[] = []; const re = /[\p{L}\p{N}'’]+/gu; let m: RegExpExecArray | null;
          const seg = text.slice(r.s, r.e);
          while ((m = re.exec(seg))) toks.push({ s: r.s + m.index, e: r.s + m.index + m[0].length });
          const { insB, del } = wordDiff(orig[best].w, sw);
          insB.forEach((k) => {
            if (!toks[k]) return;
            // join runs of new words (including the spaces between them) into one highlight
            const from = insB.has(k - 1) && toks[k - 1] ? toks[k - 1].e : toks[k].s;
            for (let i = from; i < toks[k].e; i++) cls[i] = "ins";
          });
          const grouped = new Map<number, string[]>();
          for (const d of del) { const g = grouped.get(d.at) ?? []; g.push(d.text); grouped.set(d.at, g); }
          grouped.forEach((ws, at) => dels.push({ pos: at < toks.length ? toks[at].s : r.e, text: ws.join(" ") }));
          continue;
        }
        counts.added++;
        for (let i = r.s; i < r.e; i++) cls[i] = "add";
      }
    }
    // placeholders stay whole so they can be marked "Fill in"
    const phRe = /\[(ADD|LINK|INSERT|TODO)[^\]]*\]/gi; let pm: RegExpExecArray | null;
    const ph: [number, number][] = [];
    while ((pm = phRe.exec(text))) { ph.push([pm.index, pm.index + pm[0].length]); for (let i = pm.index; i < pm.index + pm[0].length; i++) cls[i] = ""; }
    const keepDels = dels.filter((d) => !ph.some(([a, b]) => d.pos > a && d.pos < b));
    applyClasses(block, cls, keepDels, doc);
    // removed sentences from the live page that sat before this block
    if (orig.length && blockMatched.length) {
      const first = Math.min(...blockMatched);
      if (first > lastOrig + 1) insertRemoved(block, orig, lastOrig + 1, first, doc, counts);
      lastOrig = Math.max(lastOrig, ...blockMatched);
    }
  }
  if (orig.length && blocks.length) {
    const tail = blocks[blocks.length - 1];
    insertRemoved(tail, orig, lastOrig + 1, orig.length, doc, counts, true);
  }

  counts.placeholders = markPattern(root, /\[(ADD|LINK|INSERT|TODO)[^\]]*\]/gi, (t) => { const s = doc.createElement("span"); s.className = "chg-ph"; s.title = "Fill this in before publishing"; s.textContent = t; return s; });
  if (opts.recommend?.length) counts.terms = markTerms(root, opts.recommend, doc);
  return counts;
}

function insertRemoved(anchor: Element, orig: OrigSentence[], from: number, to: number, doc: Document, counts: ChangeCounts, after = false) {
  const gone = orig.slice(from, to).filter((o) => !o.used);
  if (!gone.length) return;
  const p = doc.createElement(anchor.tagName === "LI" ? "li" : "p");
  p.className = "chg-del chg-block";
  p.title = "Removed from your page. Click to keep it.";
  p.textContent = gone.map((g) => g.text).join(" ");
  counts.removed += gone.length;
  const host = anchor.tagName === "LI" || anchor.tagName === "TD" || anchor.tagName === "TH" ? anchor.closest("ul,ol,table") ?? anchor : anchor;
  if (host !== anchor && p.tagName === "LI" && host.tagName !== "TABLE") {
    if (after) anchor.after(p); else anchor.before(p);
    return;
  }
  const blockP = doc.createElement("p"); blockP.className = p.className; blockP.title = p.title; blockP.textContent = p.textContent;
  if (after) host.after(blockP); else host.before(blockP);
}

/** Wraps character ranges of a block's text nodes in change spans, inserting removed words inline. */
function applyClasses(block: Element, cls: Cls[], dels: { pos: number; text: string }[], doc: Document) {
  if (!cls.some(Boolean) && !dels.length) return;
  const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = []; let n: Node | null;
  while ((n = walker.nextNode())) nodes.push(n as Text);
  const delAt = new Map<number, string>(); dels.forEach((d) => delAt.set(d.pos, (delAt.get(d.pos) ? delAt.get(d.pos) + " " : "") + d.text));
  let off = 0;
  for (const tn of nodes) {
    const t = tn.data; const start = off; off += t.length;
    const frag = doc.createDocumentFragment();
    let i = 0;
    while (i < t.length) {
      const g = start + i;
      if (delAt.has(g)) { frag.appendChild(delSpan(doc, delAt.get(g)!)); delAt.delete(g); }
      const c = cls[g]; let j = i + 1;
      while (j < t.length && cls[start + j] === c && !delAt.has(start + j)) j++;
      const piece = t.slice(i, j);
      if (!c) frag.appendChild(doc.createTextNode(piece));
      else {
        const s = doc.createElement("span");
        s.className = c === "add" ? "chg-add" : c === "edit" ? "chg-edit" : "chg-edit chg-ins";
        s.title = c === "add" ? "New: added to your page" : c === "ins" ? "New wording in an edited sentence" : "Edited: reworded from your page";
        s.textContent = piece; frag.appendChild(s);
      }
      i = j;
    }
    if (delAt.has(off) && tn === nodes[nodes.length - 1]) { frag.appendChild(delSpan(doc, delAt.get(off)!)); delAt.delete(off); }
    tn.replaceWith(frag);
  }
}

function delSpan(doc: Document, text: string) {
  const s = doc.createElement("span"); s.className = "chg-del"; s.title = "Removed. Click to keep it."; s.textContent = text + " ";
  return s;
}

function markPattern(root: HTMLElement, re: RegExp, make: (t: string) => HTMLElement): number {
  let count = 0;
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => ((n.parentElement?.closest(".chg-del,.chg-ph,.chg-rec,pre,code") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)) });
  const nodes: Text[] = []; let n: Node | null;
  while ((n = walker.nextNode())) nodes.push(n as Text);
  for (const tn of nodes) {
    const t = tn.data; re.lastIndex = 0;
    if (!re.test(t)) continue;
    re.lastIndex = 0;
    const frag = root.ownerDocument.createDocumentFragment(); let last = 0; let m: RegExpExecArray | null;
    while ((m = re.exec(t))) {
      if (m.index > last) frag.appendChild(root.ownerDocument.createTextNode(t.slice(last, m.index)));
      frag.appendChild(make(m[0])); count++; last = m.index + m[0].length;
      if (!m[0]) re.lastIndex++;
    }
    if (last < t.length) frag.appendChild(root.ownerDocument.createTextNode(t.slice(last)));
    tn.replaceWith(frag);
  }
  return count;
}

const KIND_LABEL: Record<string, string> = { entity: "Entity top pages mention", phrase: "Key phrase top pages use", term: "Related term", question: "Question people ask" };

function markTerms(root: HTMLElement, rec: Recommend[], doc: Document): number {
  const list = rec.filter((r) => r.kind !== "question" && r.text.length >= 3).sort((a, b) => b.text.length - a.text.length);
  if (!list.length) return 0;
  const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const byLower = new Map(list.map((r) => [r.text.toLowerCase(), r]));
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${list.map((r) => escRe(r.text)).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return markPattern(root, re, (t) => {
    const r = byLower.get(t.toLowerCase());
    const s = doc.createElement("span"); s.className = "chg-rec"; s.dataset.kind = r?.kind ?? "term";
    s.title = `${KIND_LABEL[r?.kind ?? "term"] ?? "Recommended"} — adds meaning for Google and AI`; s.textContent = t; return s;
  });
}

/** Which recommended terms the draft uses (for the checklist). */
export function termUsage(text: string, rec: Recommend[]) {
  const low = text.toLowerCase();
  return rec.map((r) => ({ ...r, used: r.kind === "question" ? words(r.text).filter((w) => w.length > 3).every((w) => low.includes(w)) : low.includes(r.text.toLowerCase()) }));
}
