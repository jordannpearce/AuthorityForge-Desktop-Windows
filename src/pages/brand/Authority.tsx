import { useState } from "react";
import type { AuthorityReport } from "../../lib/types";
import { Kpi, Pill, Select, Tabs, useToast } from "../../components/ui";
import { useSession } from "../../lib/session";
import { Icon } from "../../components/Icon";
import { Ext } from "./common";
import { cap } from "../../lib/format";
import { PageReview } from "./PageReview";

type Tab = "actions" | "place" | "entities" | "phrases" | "semantic" | "sentiment" | "writing" | "pages";

const pct = (v?: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const num = (v?: number | null, d = 0) => (v == null ? "—" : v.toFixed(d));
/** Ranking positions that use an item, e.g. "#1, #3, #7 +2". */
const ranksTxt = (r?: number[]) => (!r?.length ? "—" : r.slice(0, 5).map((n) => `#${n}`).join(", ") + (r.length > 5 ? ` +${r.length - 5}` : ""));
const tone = (v: number) => (v >= 70 ? "good" : v >= 45 ? "warn" : "bad");
const POS_LABEL: Record<string, string> = { NOUN: "Nouns", VERB: "Verbs", ADJ: "Adjectives", ADV: "Adverbs", PRON: "Pronouns", NUM: "Numbers", ADP: "Prepositions", DET: "Determiners", CONJ: "Conjunctions", PRT: "Particles" };
const PART_LABEL: Record<string, string> = { placements: "Placement suggestions",  entities: "Entity analysis", phrases: "Key phrases", targeted: "Entity sentiment", grammar: "Spelling & grammar", semantic: "BERT / MUVERA scoring", writer: "Recommendations", page: "Page" };

function Vs({ you, avg, top }: { you?: number; avg?: number; top?: number }) {
  return <span>{num(you)} <span className="faint" style={{ fontSize: 13, fontWeight: 400, fontFamily: "var(--font-sans, inherit)" }}>vs {num(top ?? avg)}{top != null ? " top 10" : " avg"}</span></span>;
}

function Missing({ what }: { what: string }) {
  return <p className="muted" style={{ margin: 0 }}>{what} isn't connected, so this part was skipped.</p>;
}

type WriteKind = "improve" | "sections" | "faq" | "brief";
const WRITE_KINDS: [WriteKind, string][] = [["improve", "Rewrite the whole page"], ["sections", "Write the missing sections"], ["faq", "Write FAQs for the weak searches"], ["brief", "Write a content brief"]];
const WRITER_NAME: Record<string, string> = { claude: "Claude", gemini: "Gemini", openai: "ChatGPT", meta: "Meta AI" };

function RewriteBar({ onWrite }: { onWrite: (kind: WriteKind, writer: string) => void }) {
  const { config } = useSession();
  const writers = Object.entries(config?.writers ?? {}).filter(([, on]) => on).map(([k]) => k);
  const [kind, setKind] = useState<WriteKind>("improve");
  if (!writers.length) return null;
  return (
    <div className="callout" style={{ alignItems: "center" }}>
      <Icon name="edit" />
      <div className="row wrap" style={{ gap: 8, flex: 1, alignItems: "center" }}>
        <b>Fix it with AI</b>
        <Select value={kind} onChange={(v) => setKind(v as WriteKind)} style={{ maxWidth: 260 }} options={WRITE_KINDS.map(([value, label]) => ({ value, label }))} />
        <span className="hint">using every finding below</span>
        <span style={{ flex: 1 }} />
        {writers.map((w) => <button key={w} className="btn primary sm" onClick={() => onWrite(kind, w)}><Icon name="sparkle" size={13} />{kind === "improve" ? "Rewrite" : "Write"} with {WRITER_NAME[w] ?? w}</button>)}
      </div>
    </div>
  );
}

export function AuthorityView({ a, onWrite, onOpenDraft }: { a: AuthorityReport; onWrite?: (kind: WriteKind, writer: string) => void; onOpenDraft?: (skip: string[]) => Promise<void> }) {
  const hasReview = (a.targetBlocks?.length ?? 0) > 0;
  const [tab, setTab] = useState<Tab>(hasReview ? "place" : "actions");
  const errs = Object.entries(a.errors ?? {});
  const ok = a.connected ?? {};
  const negs = a.targeted?.negative ?? 0;
  const edits = a.edits ?? [];
  return (
    <div className="card" style={{ padding: 16, borderColor: "var(--accent-border, var(--border))" }}>
      <div className="stack-lg">
        <div className="row between wrap" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 10 }}><Icon name="sparkle" /><b style={{ fontSize: 16 }}>Authority Content</b>
            <span className="hint">for “{a.query}” · {a.competitors} competing page{a.competitors === 1 ? "" : "s"} analysed</span></div>

        </div>

        <div className="kpis">
          <Kpi label="Authority content score" value={<span className={tone(a.score) === "warn" ? "" : tone(a.score)}>{a.score}</span>} sub="entities, coverage, relevance, sentiment & writing" />
          <Kpi label="BERT relevance" value={num(a.bert)} sub={`top 10 ${num(a.bertTop10)} · avg ${num(a.bertAvg)}`} />
          <Kpi label="MUVERA coverage" value={num(a.muvera)} sub={`top 10 ${num(a.muveraTop10)} · avg ${num(a.muveraAvg)}`} />
          <Kpi label="Missing entities" value={a.entityGaps?.length ?? "—"} sub="used by competitors, weak or absent on yours" />
          <Kpi label="Sentiment" value={a.sentiment ? num(a.sentiment.score, 2) : "—"} sub={a.sentimentAvg != null ? `competitors ${num(a.sentimentAvg, 2)} (−1 to +1)` : "−1 to +1"} />
          <Kpi label="Spelling & grammar" value={ok.grammar ? edits.length : "—"} sub={ok.grammar ? "suggested fixes" : "not connected"} />
        </div>

        {onWrite && <RewriteBar onWrite={onWrite} />}

        {errs.length > 0 && <div className="callout warn"><Icon name="alert" /><div>{errs.map(([k, v]) => <div key={k}><b>{PART_LABEL[k] ?? cap(k)}:</b> {v}</div>)}</div></div>}

        <Tabs<Tab> value={tab} onChange={setTab} tabs={[
          ...(hasReview ? [{ id: "place" as Tab, label: `Page review${a.placements?.length ? ` · ${a.placements.length} changes` : ""}` }] : []),
          { id: "actions", label: `Recommendations${a.actions.length ? ` (${a.actions.length})` : ""}` },
          ...(!hasReview ? [{ id: "place" as Tab, label: `Where to add it${a.placements?.length ? ` (${a.placements.length})` : ""}` }] : []),
          { id: "entities", label: "Entities & topics" },
          { id: "phrases", label: "Key phrases" },
          { id: "semantic", label: "BERT & MUVERA" },
          { id: "sentiment", label: `Sentiment${negs ? ` · ${negs} negative` : ""}` },
          { id: "writing", label: `Writing${edits.length ? ` · ${edits.length}` : ""}` },
          { id: "pages", label: "All pages" },
        ]} />

        {tab === "actions" && (
          <div className="stack">
            {a.summary && <div className="callout"><Icon name="sparkle" /><div>{a.summary}</div></div>}
            {quick(a).length > 0 && <div className="row wrap" style={{ gap: 6 }}>{quick(a).map((q) => <span key={q} className="chip">{q}</span>)}</div>}
            {a.actions.length === 0 ? <p className="muted">{ok.writer ? "No recommendations came back." : "Connect Claude or Gemini to get a written action list."}</p> :
              a.actions.map((x, i) => (
                <div key={i} className="row" style={{ gap: 10, alignItems: "flex-start", padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                  <Pill tone={x.priority === "high" ? "bad" : x.priority === "medium" ? "warn" : undefined}>{cap(x.priority)}</Pill>
                  <div><b>{x.title}</b><div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{x.detail}</div></div>
                </div>
              ))}
          </div>
        )}

        {tab === "place" && (hasReview ? <PageReview a={a} onOpen={onOpenDraft} canOpen={!!onOpenDraft} /> : <Placements a={a} />)}

        {tab === "entities" && (!ok.entities ? <Missing what="Entity analysis" /> : (
          <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.2fr) minmax(0,1fr)", gap: 16 }}>
            <div>
              <div className="label" style={{ marginBottom: 8 }}>Entities competitors use that your page doesn't (or barely does)</div>
              {!a.entityGaps?.length ? <p className="muted">No entity gaps: your page names the entities the top results rely on.</p> : (
                <div className="table-wrap" style={{ maxHeight: 420, overflow: "auto" }}><table className="table compact">
                  <thead><tr><th>Entity</th><th>Type</th><th className="num">Top 10</th><th className="num">All results</th><th>Used by</th><th className="num">Their salience</th><th className="num">Yours</th></tr></thead>
                  <tbody>{a.entityGaps.map((g) => (
                    <tr key={g.name}><td><b>{g.name}</b>{g.wiki && <> <Ext url={g.wiki}>wiki</Ext></>}</td><td className="faint">{cap(g.type.toLowerCase().replace("_", " "))}</td>
                      <td className="num">{g.top10Pct == null ? "—" : <b>{pct(g.top10Pct)}</b>}</td><td className="num">{pct(g.competitorPct)}</td><td className="faint" style={{ whiteSpace: "nowrap" }}>{ranksTxt(g.ranks)}</td><td className="num">{num(g.avgSalience * 100, 1)}</td>
                      <td className="num">{g.targetSalience > 0 ? num(g.targetSalience * 100, 1) : <span className="bad">missing</span>}</td></tr>
                  ))}</tbody>
                </table></div>
              )}
              <div className="hint" style={{ marginTop: 6 }}>Salience = how central an entity is to a page (0–100). Add missing entities where they genuinely fit: in headings, definitions and the opening of sections.</div>
            </div>
            <div className="stack">
              <div>
                <div className="label" style={{ marginBottom: 8 }}>Your page's main entities</div>
                <div className="row wrap" style={{ gap: 6 }}>{(a.entities ?? []).slice(0, 24).map((e) => <span key={e.name} className="chip" title={`${cap(e.type.toLowerCase())} · ${e.mentions} mention${e.mentions === 1 ? "" : "s"}`}>{e.name} <span className="faint">{num(e.salience * 100, 1)}</span></span>)}</div>
              </div>
              <div>
                <div className="label" style={{ marginBottom: 8 }}>Topics (content categories)</div>
                <div className="stack" style={{ gap: 4, fontSize: 13 }}>
                  {(a.categories ?? []).map((c) => <div key={c.name} className="row between"><span>{c.name}</span><span className="faint">yours · {pct(c.confidence)}</span></div>)}
                  {(a.competitorCategories ?? []).map((c) => <div key={c.name} className="row between"><span className="muted">{c.name}</span><span className="faint">{pct(c.pct)} of competitors</span></div>)}
                  {!a.categories?.length && !a.competitorCategories?.length && <span className="muted">No categories detected.</span>}
                </div>
              </div>
            </div>
          </div>
        ))}

        {tab === "phrases" && (!ok.phrases ? <Missing what="Key phrase analysis" /> : (
          <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 16 }}>
            <div>
              <div className="label" style={{ marginBottom: 8 }}>Key phrases competitors use that aren't on your page</div>
              {!a.phraseGaps?.length ? <p className="muted">None: your page already uses the phrases the top results share.</p> : (
                <div className="table-wrap" style={{ maxHeight: 420, overflow: "auto" }}><table className="table compact">
                  <thead><tr><th>Phrase</th><th className="num">Top 10</th><th className="num">All results</th><th>Used by</th></tr></thead>
                  <tbody>{a.phraseGaps.map((g) => <tr key={g.phrase}><td>{g.phrase}</td><td className="num">{g.top10Pct == null ? "—" : <b>{pct(g.top10Pct)}</b>}</td><td className="num">{pct(g.competitorPct)}</td><td className="faint" style={{ whiteSpace: "nowrap" }}>{ranksTxt(g.ranks)}</td></tr>)}</tbody>
                </table></div>
              )}
            </div>
            <div>
              <div className="label" style={{ marginBottom: 8 }}>Your page's key phrases</div>
              <div className="row wrap" style={{ gap: 6 }}>{(a.phrases ?? []).map((p) => <span key={p.text} className="chip">{p.text}</span>)}</div>
            </div>
          </div>
        ))}

        {tab === "semantic" && (!ok.semantic ? <Missing what="Passage scoring" /> : (
          <div className="stack-lg">
            <div className="hint">BERT relevance: how well your best passages answer “{a.query}”. MUVERA coverage: for the keyword and each fan-out search, how well your best-matching passage answers it, averaged (the multi-vector matching Google's MUVERA retrieval approximates). Topical alignment: how close the page as a whole is to what the top 10 cover. These are models of how those systems work, not Google's own scores.</div>
            <div className="kpis">
              <Kpi label="BERT relevance" value={<Vs you={a.bert} top={a.bertTop10} />} />
              <Kpi label="MUVERA coverage" value={<Vs you={a.muvera} top={a.muveraTop10} />} />
              <Kpi label="Topical alignment" value={<Vs you={a.alignment} avg={a.alignmentAvg} />} />
            </div>
            {a.queryCoverage && a.queryCoverage.length > 0 && (
              <div>
                <div className="label" style={{ marginBottom: 8 }}>Coverage by search (keyword + fan-outs)</div>
                <div className="table-wrap"><table className="table compact">
                  <thead><tr><th>Search</th><th className="num">Yours</th><th className="num">Competitors</th><th>Your best-matching passage</th></tr></thead>
                  <tbody>{a.queryCoverage.map((q) => (
                    <tr key={q.query}><td><b>{q.query}</b></td>
                      <td className="num"><b className={q.target < q.competitors - 3 ? "bad" : q.target >= q.competitors ? "good" : ""}>{num(q.target)}</b></td>
                      <td className="num">{num(q.competitors)}</td><td className="hint" style={{ maxWidth: 420 }}>{q.best}</td></tr>
                  ))}</tbody>
                </table></div>
              </div>
            )}
            <div className="grid cols-2">
              <div><div className="label" style={{ marginBottom: 8 }}>Strongest passages</div>{(a.bestPassages ?? []).map((p, i) => <div key={i} className="callout" style={{ marginBottom: 6 }}><Pill tone="good">{num(p.score)}</Pill><div style={{ fontSize: 13 }}>{p.text}</div></div>)}</div>
              <div><div className="label" style={{ marginBottom: 8 }}>Weakest passages (rewrite or tighten)</div>{(a.weakPassages ?? []).map((p, i) => <div key={i} className="callout warn" style={{ marginBottom: 6 }}><Pill tone="bad">{num(p.score)}</Pill><div style={{ fontSize: 13 }}>{p.text}</div></div>)}</div>
            </div>
          </div>
        ))}

        {tab === "sentiment" && (!ok.entities && !ok.phrases ? <Missing what="Sentiment analysis" /> : (
          <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 16 }}>
            <div className="stack">
              {a.sentiment && <div className="kpis"><Kpi label="Page sentiment" value={num(a.sentiment.score, 2)} sub={`strength ${num(a.sentiment.magnitude, 1)} · competitors ${num(a.sentimentAvg, 2)}`} /></div>}
              {a.targeted && <div className="row wrap" style={{ gap: 6 }}>{Object.entries(a.targeted).map(([k, v]) => <Pill key={k} tone={k === "positive" ? "good" : k === "negative" ? "bad" : undefined}>{v} {k}</Pill>)}</div>}
              {a.negatives && a.negatives.length > 0 && <div><div className="label" style={{ margin: "8px 0" }}>Negative mentions on your page</div>{a.negatives.map((n, i) => <div key={i} style={{ fontSize: 13 }}>• <b>{n.text}</b> <span className="faint">{cap(n.type.toLowerCase())}</span></div>)}
                <div className="hint" style={{ marginTop: 6 }}>Problem words are normal on a service page (“leaks”, “clogs”). Pair them with the fix so the page reads as positive and helpful.</div></div>}
            </div>
            <div>
              <div className="label" style={{ marginBottom: 8 }}>Sentiment toward your main entities</div>
              {!a.entitySentiment?.length ? <p className="muted">No strong feelings attached to individual entities.</p> : (
                <div className="table-wrap"><table className="table compact"><thead><tr><th>Entity</th><th className="num">Sentiment</th><th className="num">Strength</th></tr></thead>
                  <tbody>{a.entitySentiment.map((e) => <tr key={e.name}><td>{e.name}</td><td className="num"><b className={(e.sentiment?.score ?? 0) < 0 ? "bad" : "good"}>{num(e.sentiment?.score, 2)}</b></td><td className="num">{num(e.sentiment?.magnitude, 1)}</td></tr>)}</tbody>
                </table></div>
              )}
            </div>
          </div>
        ))}

        {tab === "writing" && (
          <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.2fr)", gap: 16 }}>
            <div className="stack">
              <div className="label">Syntax &amp; readability</div>
              {!a.syntax ? <Missing what="Syntax analysis" /> : <>
                <div className="kpis">
                  <Kpi label="Avg sentence" value={`${num(a.syntax.avgSentence, 1)} words`} sub={a.syntax.competitorAvgSentence ? `competitors ${num(a.syntax.competitorAvgSentence, 1)}` : undefined} />
                  <Kpi label="Reading ease" value={num(a.syntax.readingEase)} sub="60+ is easy to read" />
                  <Kpi label="Passive sentences" value={a.syntax.passiveCount} sub={`of ${a.syntax.sentences}`} />
                  <Kpi label="Long sentences" value={a.syntax.longCount} sub="over 30 words" />
                </div>
                <div className="row wrap" style={{ gap: 6 }}>{Object.entries(a.syntax.pos).filter(([k]) => POS_LABEL[k]).sort((x, y) => y[1] - x[1]).map(([k, v]) => <span key={k} className="chip">{POS_LABEL[k]} {pct(v)}</span>)}</div>
                {a.syntax.passive.length > 0 && <div><div className="label" style={{ margin: "6px 0" }}>Passive voice — make the business the subject</div>{a.syntax.passive.map((x, i) => <div key={i} className="hint">• {x}</div>)}</div>}
                {a.syntax.longSentences.length > 0 && <div><div className="label" style={{ margin: "6px 0" }}>Long sentences — split them</div>{a.syntax.longSentences.map((x, i) => <div key={i} className="hint">• {x}</div>)}</div>}
              </>}
            </div>
            <div className="stack">
              <div className="label">Spelling &amp; grammar {a.editCounts && <span className="faint" style={{ textTransform: "none", letterSpacing: 0 }}>· {Object.entries(a.editCounts).map(([k, v]) => `${v} ${k}`).join(" · ")}</span>}</div>
              {!ok.grammar ? <Missing what="Spelling & grammar check" /> : edits.length === 0 ? <p className="muted">No spelling or grammar issues found.</p> : (
                <div className="table-wrap" style={{ maxHeight: 460, overflow: "auto" }}><table className="table compact">
                  <thead><tr><th>Found</th><th>Suggest</th><th>In</th></tr></thead>
                  <tbody>{edits.map((e, i) => <tr key={i}><td><span className="bad" style={{ textDecoration: "line-through" }}>{e.error || "—"}</span></td><td><b className="good">{e.replacement || "(remove)"}</b><div className="faint" style={{ fontSize: 11 }}>{e.general || e.type}</div></td><td className="hint" style={{ maxWidth: 360 }}>{e.sentence}</td></tr>)}</tbody>
                </table></div>
              )}
            </div>
          </div>
        )}

        {tab === "pages" && (
          <div className="stack">
          <div className="hint">Every ranking page that could be read, by position. <b>Has, you don't</b> lists the missing entities and key phrases each page uses: start with what the top 3 share.</div>
          <div className="table-wrap" style={{ maxHeight: 560, overflow: "auto" }}><table className="table compact">
            <thead><tr><th className="num">#</th><th>Page</th><th className="num">BERT</th><th className="num">MUVERA</th><th className="num">Alignment</th><th className="num">Sentiment</th><th>Has, you don't</th><th>Main entities</th></tr></thead>
            <tbody>{[...(a.pages ?? [])].sort((x, y) => (x.target ? -1 : y.target ? 1 : (x.rank || 999) - (y.rank || 999))).map((p) => (
              <tr key={p.url} style={p.target ? { background: "var(--accent-soft)" } : undefined}>
                <td className="num">{p.rank || "—"}</td>
                <td style={{ maxWidth: 320 }}>{p.target && <Pill tone="good">Yours</Pill>} <Ext url={p.url} max={55} />{p.readVia && <div className="faint" style={{ fontSize: 11 }}>read with the page reader</div>}</td>
                <td className="num">{num(p.bert)}</td><td className="num">{num(p.muvera)}</td><td className="num">{num(p.alignment)}</td><td className="num">{num(p.sentiment, 2)}</td>
                <td style={{ maxWidth: 320 }}>{p.target ? <span className="faint">—</span> : !p.gaps?.length ? <span className="faint">nothing you're missing</span> :
                  <div className="row wrap" style={{ gap: 4 }}>{p.gaps.map((g) => <span key={g} className="chip au-gap">{g}</span>)}{(p.gapCount ?? 0) > p.gaps.length && <span className="faint" style={{ fontSize: 12 }}>+{(p.gapCount ?? 0) - p.gaps.length} more</span>}</div>}</td>
                <td className="hint" style={{ maxWidth: 240 }}>{(p.entities ?? []).join(", ")}</td>
              </tr>
            ))}</tbody>
          </table></div>
          </div>
        )}
      </div>
    </div>
  );
}

/** One-line counts of what the analysis found, shown above the recommendations. */
function quick(a: AuthorityReport): string[] {
  const out: string[] = [];
  if (a.entityGaps?.length) out.push(`${a.entityGaps.length} missing entities`);
  if (a.phraseGaps?.length) out.push(`${a.phraseGaps.length} missing key phrases`);
  const weak = (a.queryCoverage ?? []).filter((q) => q.target < q.competitors - 2).length;
  if (weak) out.push(`${weak} search${weak === 1 ? "" : "es"} answered weaker than competitors`);
  if (a.weakPassages?.length) out.push(`${a.weakPassages.length} weak passages`);
  if (a.edits?.length) out.push(`${a.edits.length} spelling & grammar fixes`);
  if (a.syntax?.passiveCount) out.push(`${a.syntax.passiveCount} passive sentences`);
  if (a.syntax?.longCount) out.push(`${a.syntax.longCount} long sentences`);
  if (a.targeted?.negative) out.push(`${a.targeted.negative} negative mentions`);
  return out;
}

const KIND_LABEL: Record<string, string> = { entity: "Entity", phrase: "Key phrase", search: "Search to answer", topic: "Topic", fix: "Weak passage" };

/** Where on the existing page each missing item fits, with natural copy to paste (no full rewrite). */
function Placements({ a }: { a: AuthorityReport }) {
  const toast = useToast();
  const ps = a.placements ?? [];
  if (!a.connected?.writer) return <p className="muted">Connect Claude or Gemini to get placement suggestions.</p>;
  if (!ps.length) return <p className="muted">Nothing to place: your page already covers what the top results do.</p>;
  const copy = (t: string) => navigator.clipboard.writeText(t.replace(/^## /gm, "")).then(() => toast("Copied"), () => toast("Couldn't copy", "bad"));
  return (
    <div className="stack">
      <div className="hint">Prefer small edits to a full rewrite? Each suggestion says where it goes on your current page and gives wording that fits around it. Replace any <span className="code">[ADD: …]</span> with your real details before publishing.</div>
      {ps.map((p, i) => (
        <div key={i} className="card" style={{ padding: 14 }}>
          <div className="row between wrap" style={{ gap: 8 }}>
            <div className="row wrap" style={{ gap: 8 }}>
              <Pill tone={p.kind === "search" ? "warn" : p.kind === "fix" ? "bad" : "good"}>{KIND_LABEL[p.kind] ?? cap(p.kind)}</Pill>
              <b>{p.item}</b>
            </div>
            <span className="faint" style={{ fontSize: 12 }}>{p.action === "new-section" ? "New section" : p.action === "replace" ? "Replace" : "Add"}</span>
          </div>
          <div style={{ fontSize: 13, marginTop: 8 }}><Icon name="target" size={13} /> {p.where}</div>
          {p.after && <div className="hint" style={{ marginTop: 6, borderLeft: "2px solid var(--border)", paddingLeft: 10 }}>{p.action === "replace" ? "Replace: " : "After: "}“{p.after}”</div>}
          <div className="row" style={{ gap: 8, alignItems: "flex-start", marginTop: 10 }}>
            <div style={{ flex: 1, whiteSpace: "pre-wrap", fontSize: 14, background: "var(--raised)", padding: "10px 12px", borderRadius: 10 }} className="selectable">{p.text}</div>
            <button className="btn ghost sm" onClick={() => void copy(p.text)}><Icon name="copy" size={13} />Copy</button>
          </div>
          {p.why && <div className="faint" style={{ fontSize: 12, marginTop: 6 }}>{p.why}</div>}
        </div>
      ))}
    </div>
  );
}
