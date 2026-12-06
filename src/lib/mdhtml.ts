// Markdown <-> HTML for the content editor, plus the exports people paste into their sites
// (WordPress blocks, HTML, a full page, JSON, JSX). No dependencies.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => esc(s).replace(/"/g, "&quot;");

function safeUrl(u: string) {
  const t = u.trim();
  return /^(https?:|mailto:|tel:|\/|#)/i.test(t) ? t : "#";
}

/** Inline Markdown: code, links, bold, italic. */
export function inlineMd(s: string): string {
  const codes: string[] = [];
  let out = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  out = esc(out);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, t, u) => `<a href="${escAttr(safeUrl(u.replace(/&amp;/g, "&")))}">${t}</a>`);
  out = out.replace(/\*\*([^*]+?)\*\*|__([^_]+?)__/g, (_, a, b) => `<strong>${a ?? b}</strong>`);
  out = out.replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>").replace(/(^|[^_\w])_([^_\n]+?)_(?!\w)/g, "$1<em>$2</em>");
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[Number(i)])}</code>`);
}

/** Markdown to clean HTML (headings, paragraphs, lists, quotes, tables, code, rules). */
export function mdToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  const isBlockStart = (l: string) => /^(#{1,6}\s|>\s?|```|\s*([-*+]|\d+[.)])\s+|\|.*\||(-{3,}|\*{3,}|_{3,})\s*$)/.test(l);
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    let m: RegExpMatchArray | null;
    if ((m = l.match(/^```\s*([\w+-]*)/))) {
      const lang = m[1]; const buf: string[] = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code${lang ? ` class="language-${escAttr(lang)}"` : ""}>${esc(buf.join("\n"))}</code></pre>`);
      continue;
    }
    if ((m = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) { const n = m[1].length; out.push(`<h${n}>${inlineMd(m[2])}</h${n}>`); i++; continue; }
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { out.push("<hr>"); i++; continue; }
    if (/^>\s?/.test(l)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${mdToHtml(buf.join("\n"))}</blockquote>`);
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]/.test(l);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
        let item = lines[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, "");
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) item += " " + lines[i++].trim();
        items.push(`<li>${inlineMd(item)}</li>`);
      }
      out.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const cells = (r: string) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(l); i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inlineMd(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inlineMd(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    const buf = [l.trim()]; i++;
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) buf.push(lines[i++].trim());
    out.push(`<p>${buf.map(inlineMd).join("<br>")}</p>`);
  }
  return out.join("\n");
}

const ALLOWED = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "CODE", "STRONG", "B", "EM", "I", "U", "A", "BR", "HR", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD", "DEL", "S"]);

/** Strips pasted / imported HTML down to the tags the editor understands. */
export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild as HTMLElement;
  const walk = (el: Element) => {
    for (const c of Array.from(el.children)) {
      walk(c);
      if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "NOSCRIPT", "TEMPLATE", "SVG", "IMG", "VIDEO", "FORM", "BUTTON", "INPUT"].includes(c.tagName)) { c.remove(); continue; }
      if (!ALLOWED.has(c.tagName)) {
        if (c.tagName === "DIV" || c.tagName === "SECTION" || c.tagName === "ARTICLE") {
          const p = doc.createElement(c.querySelector("p,h1,h2,h3,h4,ul,ol,table,blockquote,pre") ? "div" : "p");
          if (p.tagName === "DIV") { c.replaceWith(...Array.from(c.childNodes)); continue; }
          p.append(...Array.from(c.childNodes)); c.replaceWith(p); continue;
        }
        c.replaceWith(...Array.from(c.childNodes)); continue;
      }
      for (const a of Array.from(c.attributes)) {
        const keep = (c.tagName === "A" && a.name === "href") || (c.tagName === "CODE" && a.name === "class" && /^language-/.test(a.value));
        if (!keep) c.removeAttribute(a.name);
      }
      if (c.tagName === "A") c.setAttribute("href", safeUrl(c.getAttribute("href") ?? ""));
    }
  };
  walk(root);
  return root.innerHTML;
}

function mdInline(node: Node): string {
  let s = "";
  node.childNodes.forEach((n) => {
    if (n.nodeType === 3) { s += (n.textContent ?? "").replace(/ /g, " "); return; }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement;
    if (el.classList.contains("chg-del")) return;
    const inner = mdInline(el);
    switch (el.tagName) {
      case "STRONG": case "B": s += inner.trim() ? `**${inner}**` : inner; break;
      case "EM": case "I": s += inner.trim() ? `*${inner}*` : inner; break;
      case "CODE": s += "`" + (el.textContent ?? "") + "`"; break;
      case "A": s += `[${inner}](${el.getAttribute("href") ?? ""})`; break;
      case "BR": s += "\n"; break;
      default: s += inner;
    }
  });
  return s;
}

/** Editor DOM (or HTML) back to Markdown. Removed text (.chg-del) is dropped; colour marks are unwrapped. */
export function htmlToMd(src: string | HTMLElement): string {
  const root = typeof src === "string" ? new DOMParser().parseFromString(`<div>${src}</div>`, "text/html").body.firstElementChild as HTMLElement : src;
  const blocks: string[] = [];
  const block = (el: Element, prefix = "") => {
    if (el.classList.contains("chg-del")) return;
    const t = el.tagName;
    if (/^H[1-6]$/.test(t)) blocks.push(prefix + "#".repeat(Number(t[1])) + " " + mdInline(el).trim());
    else if (t === "P" || t === "DIV") { const x = mdInline(el).trim(); if (x) blocks.push(prefix + x.replace(/\n/g, "\n" + prefix)); }
    else if (t === "UL" || t === "OL") {
      let n = 1;
      blocks.push(Array.from(el.children).filter((li) => li.tagName === "LI" && !li.classList.contains("chg-del"))
        .map((li) => prefix + (t === "OL" ? `${n++}. ` : "- ") + mdInline(li).trim()).join("\n"));
    } else if (t === "BLOCKQUOTE") { const inner = htmlToMd(el as HTMLElement); blocks.push(inner.split("\n").map((l) => "> " + l).join("\n")); }
    else if (t === "PRE") {
      const code = el.querySelector("code"); const lang = (code?.className.match(/language-([\w+-]+)/) ?? [])[1] ?? "";
      blocks.push("```" + lang + "\n" + (el.textContent ?? "").replace(/\n$/, "") + "\n```");
    } else if (t === "HR") blocks.push("---");
    else if (t === "TABLE") {
      const rows = Array.from(el.querySelectorAll("tr")).map((tr) => Array.from(tr.children).map((c) => mdInline(c).trim().replace(/\|/g, "\\|")));
      if (rows.length) blocks.push([`| ${rows[0].join(" | ")} |`, `| ${rows[0].map(() => "---").join(" | ")} |`, ...rows.slice(1).map((r) => `| ${r.join(" | ")} |`)].join("\n"));
    } else { const x = mdInline(el).trim(); if (x) blocks.push(prefix + x); }
  };
  let loose = "";
  const flush = () => { if (loose.trim()) blocks.push(loose.trim()); loose = ""; };
  root.childNodes.forEach((n) => {
    if (n.nodeType === 3) { loose += n.textContent; return; }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement;
    if (["SPAN", "STRONG", "B", "EM", "I", "A", "CODE", "MARK"].includes(el.tagName) && !el.classList.contains("chg-del")) { const w = document.createElement("div"); w.appendChild(el.cloneNode(true)); loose += mdInline(w); return; }
    flush(); block(el);
  });
  flush();
  return blocks.join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/** Removes the editor's colour marks and removed text, leaving publishable HTML. */
export function cleanHtml(editorHtml: string, { dropPlacement = true } = {}): string {
  const doc = new DOMParser().parseFromString(`<div>${editorHtml}</div>`, "text/html");
  const root = doc.body.firstElementChild as HTMLElement;
  root.querySelectorAll(".chg-del").forEach((e) => e.remove());
  if (dropPlacement) root.querySelectorAll(".chg-place").forEach((e) => e.remove());
  root.querySelectorAll("span").forEach((e) => e.replaceWith(...Array.from(e.childNodes)));
  root.querySelectorAll("[class]").forEach((e) => { if (!(e.tagName === "CODE" && /language-/.test(e.className))) e.removeAttribute("class"); });
  root.querySelectorAll("[title],[data-kind],[contenteditable]").forEach((e) => { e.removeAttribute("title"); e.removeAttribute("data-kind"); e.removeAttribute("contenteditable"); });
  root.normalize();
  return root.innerHTML.replace(/\n{2,}/g, "\n").trim();
}

/** Splits leading "Title:" / "Meta:" lines off a draft. */
export function splitTitleMeta(md: string): { title: string; meta: string; body: string } {
  let title = "", meta = "";
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length && i < 6) {
    const l = lines[i].replace(/^\*\*|\*\*$/g, "").trim();
    let m: RegExpMatchArray | null;
    if (!l) { i++; continue; }
    if ((m = l.match(/^\**(?:SEO\s+)?title\**\s*:\**\s*(.+)$/i)) && !title) { title = m[1].replace(/\*+$/, "").trim(); i++; continue; }
    if ((m = l.match(/^\**meta(?:\s+description)?\**\s*:\**\s*(.+)$/i)) && !meta) { meta = m[1].replace(/\*+$/, "").trim(); i++; continue; }
    break;
  }
  return title || meta ? { title, meta, body: lines.slice(i).join("\n").replace(/^\n+/, "") } : { title: "", meta: "", body: md };
}

export function joinTitleMeta(title: string, meta: string, body: string) {
  const head = [title.trim() && `Title: ${title.trim()}`, meta.trim() && `Meta: ${meta.trim()}`].filter(Boolean).join("\n");
  return head ? `${head}\n\n${body.trim()}\n` : body.trim() + "\n";
}

const isJsonLd = (pre: Element) => /"@context"\s*:\s*"https?:\/\/schema\.org/i.test(pre.textContent ?? "");

/** Publishable HTML with JSON-LD code blocks turned into <script type="application/ld+json">. */
export function exportHtml(clean: string): string {
  const doc = new DOMParser().parseFromString(`<div>${clean}</div>`, "text/html");
  const root = doc.body.firstElementChild as HTMLElement;
  root.querySelectorAll("pre").forEach((pre) => {
    if (isJsonLd(pre)) { const s = doc.createElement("script"); s.setAttribute("type", "application/ld+json"); s.textContent = (pre.textContent ?? "").trim(); pre.replaceWith(s); }
  });
  return Array.from(root.childNodes).map((n) => (n.nodeType === 1 ? (n as Element).outerHTML : (n.textContent ?? "").trim())).filter(Boolean).join("\n\n");
}

/** WordPress block-editor (Gutenberg) markup: paste into the Code editor, or straight into the editor. */
export function toWordPressBlocks(clean: string, { dropH1 = true } = {}): string {
  const doc = new DOMParser().parseFromString(`<div>${clean}</div>`, "text/html");
  const root = doc.body.firstElementChild as HTMLElement;
  const out: string[] = [];
  let droppedH1 = false;
  const para = (html: string) => `<!-- wp:paragraph -->\n<p>${html}</p>\n<!-- /wp:paragraph -->`;
  for (const n of Array.from(root.childNodes)) {
    if (n.nodeType === 3) { const t = (n.textContent ?? "").trim(); if (t) out.push(para(esc(t))); continue; }
    if (n.nodeType !== 1) continue;
    const el = n as HTMLElement; const t = el.tagName;
    if (/^H[1-6]$/.test(t)) {
      const lv = Number(t[1]);
      if (lv === 1 && dropH1 && !droppedH1) { droppedH1 = true; continue; }
      out.push(`<!-- wp:heading${lv === 2 ? "" : ` {"level":${lv}}`} -->\n<h${lv} class="wp-block-heading">${el.innerHTML}</h${lv}>\n<!-- /wp:heading -->`);
    } else if (t === "P") out.push(para(el.innerHTML));
    else if (t === "UL" || t === "OL") {
      const items = Array.from(el.children).map((li) => `<!-- wp:list-item -->\n<li>${li.innerHTML}</li>\n<!-- /wp:list-item -->`).join("\n");
      out.push(`<!-- wp:list${t === "OL" ? ' {"ordered":true}' : ""} -->\n<${t.toLowerCase()} class="wp-block-list">${items}</${t.toLowerCase()}>\n<!-- /wp:list -->`);
    } else if (t === "BLOCKQUOTE") {
      const inner = Array.from(el.children).map((c) => para(c.innerHTML)).join("\n") || para(el.innerHTML);
      out.push(`<!-- wp:quote -->\n<blockquote class="wp-block-quote">${inner}</blockquote>\n<!-- /wp:quote -->`);
    } else if (t === "TABLE") out.push(`<!-- wp:table -->\n<figure class="wp-block-table"><table>${el.innerHTML}</table></figure>\n<!-- /wp:table -->`);
    else if (t === "HR") out.push(`<!-- wp:separator -->\n<hr class="wp-block-separator has-alpha-channel-opacity"/>\n<!-- /wp:separator -->`);
    else if (t === "PRE") {
      if (isJsonLd(el)) out.push(`<!-- wp:html -->\n<script type="application/ld+json">\n${(el.textContent ?? "").trim()}\n</script>\n<!-- /wp:html -->`);
      else out.push(`<!-- wp:code -->\n<pre class="wp-block-code"><code>${esc(el.textContent ?? "")}</code></pre>\n<!-- /wp:code -->`);
    } else out.push(`<!-- wp:html -->\n${el.outerHTML}\n<!-- /wp:html -->`);
  }
  return out.join("\n\n");
}

/** A complete, standalone HTML page (title, meta description, JSON-LD). */
export function fullPage(title: string, meta: string, clean: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${meta ? `<meta name="description" content="${escAttr(meta)}">\n` : ""}</head>
<body>
<main>
${exportHtml(clean)}
</main>
</body>
</html>
`;
}

/** React component source. */
export function toJsx(clean: string, name = "PageContent"): string {
  const body = exportHtml(clean)
    .replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (_, j) => `<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ${JSON.stringify(j.trim())} }} />`)
    .replace(/<br>/g, "<br />").replace(/<hr>/g, "<hr />")
    .replace(/(>[^<]*)/g, (m) => m.replace(/[{}]/g, (c) => `{"${c}"}`));
  return `export default function ${name}() {\n  return (\n    <>\n${body.split("\n").map((l) => "      " + l).join("\n")}\n    </>\n  );\n}\n`;
}

export function plainText(clean: string): string {
  const doc = new DOMParser().parseFromString(`<div>${clean.replace(/<\/(p|h\d|li|tr|blockquote|pre)>/g, "</$1>\n").replace(/<br>/g, "\n")}</div>`, "text/html");
  return (doc.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export function wordCount(text: string) {
  const m = text.trim().match(/[\p{L}\p{N}'’-]+/gu);
  return m ? m.length : 0;
}
