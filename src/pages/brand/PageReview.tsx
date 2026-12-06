import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import type { AuthEdit, AuthorityReport } from "../../lib/types";
import { Pill, useToast } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { cap } from "../../lib/format";

/**
 * The target page as Google's competitors see it, marked up with every suggested change in the content
 * editor's colours: green = add, blue = edit, purple = more meaning (strengthen), red = remove, and
 * dotted underlines for entities the page already shares with the top results (green) or should add
 * (purple). Each change can be switched off; the rest go to the content editor as an optimised draft.
 */

type Group = "add" | "edit" | "more" | "remove";
const GROUP_OF: Record<AuthEdit["action"], Group> = { add: "add", "new-section": "add", replace: "edit", strengthen: "more", remove: "remove" };
const GROUP_LABEL: Record<Group, string> = { add: "Add", edit: "Edit", more: "More meaning", remove: "Remove" };
const KIND_LABEL: Record<string, string> = {
  entity: "Missing entity", phrase: "Key phrase", search: "Search to answer", topic: "Topic", fix: "Weak passage", grammar: "Spelling & grammar",
  negative: "Negative wording", passive: "Passive voice", long: "Long sentence", vague: "Vague", fluff: "Filler",
};
const PRI_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };
const pct = (v?: number) => (v == null ? "—" : `${Math.round(v * 100)}%`);

function escRe(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

/** Wraps whole-word matches of `terms` in dotted underlines. */
function terms(text: string, list: { t: string; cls: string; title: string }[]): ReactNode {
  if (!text || !list.length) return text;
  const re = new RegExp(`\\b(${list.map((x) => escRe(x.t)).sort((a, b) => b.length - a.length).join("|")})\\b`, "gi");
  const by = new Map(list.map((x) => [x.t.toLowerCase(), x]));
  const out: ReactNode[] = [];
  let last = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const x = by.get(m[0].toLowerCase());
    out.push(<span key={k++} className={x?.cls} title={x?.title}>{m[0]}</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function NewText({ text, marks }: { text: string; marks: { t: string; cls: string; title: string }[] }) {
  return <>{text.split("\n").filter((l) => l.trim()).map((l, i) => /^#{1,3}\s/.test(l)
    ? <div key={i} className="rv-newh">{l.replace(/^#+\s*/, "")}</div>
    : <div key={i}>{terms(l.replace(/^[-*]\s+/, "• "), marks)}</div>)}</>;
}

export function PageReview({ a, onOpen, canOpen }: { a: AuthorityReport; onOpen?: (skip: string[]) => Promise<void>; canOpen: boolean }) {
  const toast = useToast();
  const blocks = a.targetBlocks ?? [];
  const edits = useMemo(() => (a.placements ?? []).map((p, i) => ({ ...p, id: p.id || `x${i}`, block: p.block ?? -1 })), [a.placements]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [show, setShow] = useState<Record<Group, boolean>>({ add: true, edit: true, more: true, remove: true });
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const docRef = useRef<HTMLDivElement | null>(null);

  const counts = useMemo(() => {
    const c: Record<Group, number> = { add: 0, edit: 0, more: 0, remove: 0 };
    edits.forEach((e) => { c[GROUP_OF[e.action] ?? "add"]++; });
    return c;
  }, [edits]);
  const gaps = a.entityGaps ?? [];
  const pgaps = a.phraseGaps ?? [];
  const covered = a.covered ?? [];
  const marks = useMemo(() => [
    ...covered.map((c) => ({ t: c.name, cls: "rv-has", title: `On your page and ${pct(c.competitorPct)} of competing pages` })),
    ...gaps.map((g) => ({ t: g.name, cls: "rv-gap", title: `Missing entity · ${pct(g.top10Pct)} of the top 10` })),
    ...pgaps.map((g) => ({ t: g.phrase, cls: "rv-gap", title: `Missing key phrase · ${pct(g.top10Pct)} of the top 10` })),
  ].filter((x) => x.t.length >= 3), [covered, gaps, pgaps]);

  // which missing items the plan covers
  const planText = edits.filter((e) => !off.has(e.id)).map((e) => `${e.item} ${e.text}`.toLowerCase()).join(" \n ");
  const coveredByPlan = (t: string) => planText.includes(t.toLowerCase());

  const visible = (e: AuthEdit) => show[GROUP_OF[e.action] ?? "add"];
  const toggle = (id: string) => setOff((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const focus = (id: string) => {
    setSel(id);
    docRef.current?.querySelector(`[data-edit="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  /** One block's text with its in-text edits marked. */
  function renderBlock(text: string, bi: number): ReactNode {
    const inText = edits.filter((e) => e.block === bi && e.find && (e.action === "replace" || e.action === "strengthen" || e.action === "remove") && visible(e));
    const spans: { s: number; e: number; ed: (typeof edits)[number] }[] = [];
    const low = text.toLowerCase();
    for (const ed of inText) {
      let from = 0, s = -1;
      while ((s = low.indexOf(ed.find!.toLowerCase(), from)) >= 0) {
        const e = s + ed.find!.length;
        if (!spans.some((x) => s < x.e && e > x.s)) { spans.push({ s, e, ed }); break; }
        from = s + 1;
      }
    }
    spans.sort((x, y) => x.s - y.s);
    const out: ReactNode[] = [];
    let last = 0;
    spans.forEach(({ s, e, ed }, i) => {
      if (s > last) out.push(<Fragment key={`t${i}`}>{terms(text.slice(last, s), marks)}</Fragment>);
      const isOff = off.has(ed.id);
      const g = GROUP_OF[ed.action];
      const cls = `rv-mark rv-${g}${isOff ? " rv-off" : ""}${sel === ed.id ? " rv-sel" : ""}`;
      out.push(
        <span key={`m${i}`} data-edit={ed.id} className={cls} onClick={() => setSel(ed.id)} title={`${GROUP_LABEL[g]}: ${ed.why}`}>
          <span className="rv-old">{text.slice(s, e)}</span>
          {g !== "remove" && !isOff && <span className="rv-new"> {terms(ed.text, marks)}</span>}
        </span>,
      );
      last = e;
    });
    if (last < text.length) out.push(<Fragment key="end">{terms(text.slice(last), marks)}</Fragment>);
    return out;
  }

  function inserts(bi: number) {
    return edits.filter((e) => e.block === bi && (e.action === "add" || e.action === "new-section") && visible(e)).map((e) => (
      <div key={e.id} data-edit={e.id} className={`rv-ins${off.has(e.id) ? " rv-off" : ""}${sel === e.id ? " rv-sel" : ""}`} onClick={() => setSel(e.id)}>
        <div className="rv-ins-h"><Icon name="plus" size={12} /> {e.action === "new-section" ? "New section" : "Add"}{e.item ? ` · ${e.item}` : ""}</div>
        <NewText text={e.text} marks={marks} />
      </div>
    ));
  }

  const open = async () => {
    if (!onOpen) return;
    setBusy(true);
    try { await onOpen(edits.filter((e) => off.has(e.id)).map((e) => e.id)); } catch (err) { toast(err instanceof Error ? err.message : "Couldn't open the editor", "bad"); }
    setBusy(false);
  };

  if (!blocks.length) return <p className="muted">Run this comparison again to get the colour-coded page review (it needs the latest version of the analysis).</p>;
  const on = edits.filter((e) => !off.has(e.id)).length;
  const sorted = [...edits].sort((x, y) => (PRI_RANK[x.priority ?? "medium"] - PRI_RANK[y.priority ?? "medium"]) || ((x.block ?? 0) - (y.block ?? 0)));

  return (
    <div className="stack">
      <div className="row between wrap" style={{ gap: 10 }}>
        <div className="row wrap rv-legend" style={{ gap: 6 }}>
          {(["add", "edit", "more", "remove"] as Group[]).map((g) => (
            <button key={g} className={`chip rv-key rv-key-${g}${show[g] ? " on" : ""}`} onClick={() => setShow((s) => ({ ...s, [g]: !s[g] }))}>
              <i />{GROUP_LABEL[g]} <b>{counts[g]}</b>
            </button>
          ))}
          <span className="chip rv-key rv-key-has"><i />Entity you have</span>
          <span className="chip rv-key rv-key-gap"><i />Missing term</span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn ghost sm" onClick={() => setOff(new Set())}>All on</button>
          <button className="btn ghost sm" onClick={() => setOff(new Set(edits.map((e) => e.id)))}>All off</button>
          {canOpen && onOpen && <button className="btn primary sm" disabled={busy || on === 0} onClick={() => void open()}>
            <Icon name="edit" size={13} />{busy ? "Opening…" : `Open optimised page in the editor (${on})`}</button>}
        </div>
      </div>
      <div className="hint">Your page as read, with every suggested change in place. Click a change to see why; switch off any you don't want. The editor opens your page with the changes applied and coloured, ready to finish and publish. Replace any <span className="code">[ADD: …]</span> with your real details.</div>

      <div className="rv-grid">
        <div className="rv-doc" ref={docRef}>
          {a.targetTitle && <div className="rv-serp"><div className="rv-serp-t">{a.targetTitle}</div>{a.targetMeta && <div className="rv-serp-d">{a.targetMeta}</div>}</div>}
          {inserts(-1)}
          {blocks.map((b, i) => {
            const Tag = (b.tag === "h1" || b.tag === "h2" || b.tag === "h3" ? b.tag : b.tag === "li" ? "div" : "p") as "h1" | "h2" | "h3" | "div" | "p";
            return (
              <Fragment key={i}>
                <Tag className={b.tag === "li" ? "rv-li" : undefined}>{renderBlock(b.text, i)}</Tag>
                {inserts(i)}
              </Fragment>
            );
          })}
        </div>

        <div className="rv-side">
          <div className="label">Changes ({on} of {edits.length} on)</div>
          <div className="rv-list">
            {sorted.length === 0 && <p className="muted">{a.connected?.writer ? "No changes suggested." : "Connect Claude or Gemini to get suggested changes."}</p>}
            {sorted.filter(visible).map((e) => {
              const g = GROUP_OF[e.action];
              return (
                <div key={e.id} className={`rv-item rv-b-${g}${sel === e.id ? " rv-sel" : ""}${off.has(e.id) ? " rv-off" : ""}`} onClick={() => focus(e.id)}>
                  <div className="row between" style={{ gap: 6 }}>
                    <span className="row" style={{ gap: 6 }}>
                      <input type="checkbox" checked={!off.has(e.id)} onClick={(ev) => ev.stopPropagation()} onChange={() => toggle(e.id)} aria-label="Apply this change" />
                      <b className={`rv-g rv-g-${g}`}>{GROUP_LABEL[g]}</b>
                      <span className="faint" style={{ fontSize: 12 }}>{KIND_LABEL[e.kind] ?? cap(e.kind)}</span>
                    </span>
                    {e.priority === "high" && <Pill tone="bad">High</Pill>}
                  </div>
                  {e.item && <div style={{ fontSize: 13, marginTop: 4 }}><b>{e.item}</b></div>}
                  {e.find && <div className="rv-q rv-q-old">{e.find}</div>}
                  {e.text && <div className="rv-q rv-q-new" style={{ whiteSpace: "pre-wrap" }}>{e.text.replace(/^#{1,3}\s*/gm, "")}</div>}
                  <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>{e.where}{e.why ? ` · ${e.why}` : ""}</div>
                </div>
              );
            })}
          </div>

          <div className="label" style={{ marginTop: 14 }}>Missing entities ({gaps.length})</div>
          <div className="rv-ents">
            {gaps.length === 0 ? <span className="muted" style={{ fontSize: 13 }}>None: your page names what the top results do.</span> : gaps.slice(0, 40).map((g) => (
              <div key={g.name} className="row between" style={{ fontSize: 13 }}>
                <span>{coveredByPlan(g.name) ? <span className="good" title="A change above adds it">✓ </span> : <span className="bad" title="No change adds it yet">• </span>}{g.name}</span>
                <span className="faint">{pct(g.top10Pct)} top 10 · {pct(g.competitorPct)} all</span>
              </div>
            ))}
          </div>
          {pgaps.length > 0 && <>
            <div className="label" style={{ marginTop: 14 }}>Missing key phrases ({pgaps.length})</div>
            <div className="rv-ents">{pgaps.slice(0, 30).map((g) => (
              <div key={g.phrase} className="row between" style={{ fontSize: 13 }}>
                <span>{coveredByPlan(g.phrase) ? <span className="good">✓ </span> : <span className="bad">• </span>}{g.phrase}</span>
                <span className="faint">{pct(g.top10Pct)} top 10</span>
              </div>
            ))}</div>
          </>}
          {covered.length > 0 && <>
            <div className="label" style={{ marginTop: 14 }}>Entities you already share with the top results</div>
            <div className="row wrap" style={{ gap: 4 }}>{covered.slice(0, 30).map((c) => <span key={c.name} className="chip au-gap" title={`${pct(c.competitorPct)} of competing pages`}>{c.name}</span>)}</div>
          </>}
          {a.coverage && <div className="faint" style={{ fontSize: 12, marginTop: 12 }}>
            Analysed {a.coverage.entities} of {a.coverage.competitors} competing pages for entities{a.coverage.phrases ? ` and ${a.coverage.phrases} for key phrases` : ""}.</div>}
        </div>
      </div>
    </div>
  );
}
