import { Fragment, useEffect, useRef, useState } from "react";
import { api, saveFile } from "../../lib/api";
import { openExternal } from "../../lib/secure";
import { timeAgo } from "../../lib/format";
import type { RecLink, ImportableNumber, AvailableNumber, BrandBundle, BrandPhone, CallAnalysis, PhoneCall, TextMessage, TextThread, TrackingNumber } from "../../lib/types";
import { Empty, ErrorNote, Modal, PageLoader, Panel, Pill, Select, Spinner, Switch, Tabs, useAction, useLoad, usePoll } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { useSession } from "../../lib/session";
import { CallFlowEditor } from "./CallFlow";

/** "+15105550100" → "(510) 555-0100" */
export const fmtPhone = (p?: string | null) => {
  if (!p) return "—";
  return /^\+1\d{10}$/.test(p) ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : p;
};
const usd = (cents: number) => (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toFixed(2);
const rate = (d: number) => (d >= 1 ? `$${d.toFixed(2)}` : d === 0 ? "free" : `${+(d * 100).toFixed(2)}¢`);
const dur = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`);

export default function Calls({ b }: { b: BrandBundle; reload: () => void }) {
  const brandId = b.brand.id;
  const { data, error, loading, reload } = useLoad(() => api.phone(brandId), [brandId]);
  const [tab, setTab] = useState<"calls" | "texts" | "numbers">("calls");
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorNote text={error} onRetry={reload} />;
  if (!data) return null;
  if (!data.configured) return <Empty title="Calls & SMS aren't set up on the server yet" />;
  const low = data.balance <= data.rates.lowBalance * 100;
  return (
    <div className="stack-lg">
      {data.ownSignalWire?.allowed && data.ownerIsYou && <OwnAccount data={data} reload={reload} />}
      {!data.plan.own && <Plan data={data} />}
      {((data.plan.active && !data.plan.own) || data.balance !== 0) && <Credit data={data} low={low} />}
      <Tabs tabs={[{ id: "calls", label: "Calls" }, { id: "texts", label: <>Texts{data.unread > 0 && <span className="chip on" style={{ marginLeft: 6, padding: "0 6px" }}>{data.unread}</span>}</> },
        { id: "numbers", label: `Numbers (${data.numbers.length})` }]} value={tab} onChange={setTab} />
      {tab === "calls" && <CallLog brandId={brandId} numbers={data.numbers} onEmpty={() => setTab("numbers")} />}
      {tab === "texts" && <Texts brandId={brandId} numbers={data.numbers} onRead={reload} />}
      {tab === "numbers" && <Numbers brandId={brandId} data={data} reload={reload} />}
    </div>
  );
}

// ---------- the customer's own SignalWire account ----------

function OwnAccount({ data, reload }: { data: BrandPhone; reload: () => Promise<void> }) {
  const o = data.ownSignalWire!;
  const { busy, run } = useAction();
  const [editing, setEditing] = useState(!o.connected);
  const [project, setProject] = useState(o.project);
  const [token, setToken] = useState("");
  const [space, setSpace] = useState(o.space);
  const save = () => run("sw", async () => { await api.saveMySignalWire({ project, token, space }); setToken(""); setEditing(false); await reload(); }, "SignalWire account connected");
  const own = data.numbers.filter((n) => n.provider === "own").length;
  return (
    <Panel title="Your SignalWire account" action={o.connected ? <Pill tone="good">Connected</Pill> : <Pill>Not connected</Pill>}>
      <div className="hint" style={{ marginBottom: 10 }}>
        Use your own SignalWire account for calls and texts. SignalWire bills you directly for numbers, minutes and texts. Calls &amp; SMS, call flows, the answering service, recordings, transcripts and call analysis are included at no charge from us.
      </div>
      {o.connected && !editing ? (
        <div className="row wrap" style={{ gap: 12, alignItems: "center" }}>
          <span><b>{o.space}</b> · project <span className="mono">{o.project}</span> · token {o.hint}</span>
          <span className="hint">{own} {own === 1 ? "number" : "numbers"} on this account</span>
          <span style={{ flex: 1 }} />
          <button className="btn ghost sm" onClick={() => setEditing(true)}><Icon name="edit" size={13} />Change</button>
          <button className="btn ghost sm" disabled={!!busy} onClick={() => { if (window.confirm("Disconnect your SignalWire account? You can connect it again any time.")) void run("rm", async () => { await api.deleteMySignalWire(); await reload(); }, "Disconnected"); }}><Icon name="trash" size={13} />Disconnect</button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <label className="field"><span>Space</span><input className="input" value={space} onChange={(e) => setSpace(e.target.value)} placeholder="yourname.signalwire.com" /></label>
            <label className="field"><span>Project ID</span><input className="input mono" value={project} onChange={(e) => setProject(e.target.value)} placeholder="xxxxxxxx-xxxx-…" /></label>
            <label className="field"><span>API token</span><input className="input mono" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={o.connected ? "Leave blank to keep the saved token" : "PT…"} /></label>
          </div>
          <div className="row wrap" style={{ gap: 8, alignItems: "center" }}>
            <button className="btn primary sm" disabled={!!busy || !space || !project || (!token && !o.connected)} onClick={() => void save()}>{busy === "sw" ? <Spinner /> : null}{o.connected ? "Save" : "Connect"}</button>
            {o.connected && <button className="btn ghost sm" onClick={() => setEditing(false)}>Cancel</button>}
            <span className="hint">In SignalWire: your space → API. Create a token with the Numbers, Messaging and Voice scopes. We check it before saving.</span>
          </div>
        </div>
      )}
    </Panel>
  );
}

// ---------- the Calls plan ----------

function Plan({ data }: { data: BrandPhone }) {
  const { busy, run } = useAction();
  const r = data.rates;
  const p = data.plan;
  const subscribe = () => run("plan", async () => { const x = await api.phonePlanCheckout(); await openExternal(x.url); }, "Finish subscribing in your browser — the plan turns on here when it's done.");
  const perks = <>Unlimited inbound calls · call recording &amp; transcripts · {r.includedNumbers} tracking {r.includedNumbers === 1 ? "number" : "numbers"} included · voicemail when you miss a call</>;
  if (p.active) {
    return (
      <Panel title="Calls plan" action={<Pill tone="good">{p.free ? "Included" : p.status === "active" ? "Active" : p.status}</Pill>}>
        <div className="hint">{perks}.</div>
        <div className="hint" style={{ marginTop: 4 }}>
          Numbers: {data.includedUsed} of {r.includedNumbers} included in use{r.numberMonthly > 0 ? ` · more numbers ${rate(r.numberMonthly)}/month each from credit` : ""}
          {p.renews && !p.free ? ` · ${p.cancels ? "ends" : "renews"} ${new Date(p.renews).toLocaleDateString()}` : ""}
        </div>
      </Panel>
    );
  }
  return (
    <Panel title="Calls plan">
      <div className="row wrap" style={{ gap: 18, alignItems: "center" }}>
        <div style={{ flex: "1 1 320px" }}>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{r.planMonthly > 0 ? `$${r.planMonthly.toFixed(r.planMonthly % 1 ? 2 : 0)}/month` : "Calls plan"}</div>
          <div className="hint" style={{ marginTop: 4 }}>{perks}. Outbound calls {rate(r.outboundMinute)}/min and texts {rate(r.smsOut)} each, from credit.</div>
          {p.status && p.status !== "active" && <div className="callout warn" style={{ marginTop: 10 }}><Icon name="alert" />Your Calls plan is {p.status.replace("_", " ")}: your numbers are paused until it's active again.</div>}
        </div>
        {data.ownerIsYou && (r.planForSale
          ? <button className="btn primary" disabled={!!busy} onClick={() => void subscribe()}>{busy ? <Spinner /> : <Icon name="phone" size={14} />}Subscribe</button>
          : <div className="hint">Ask us to switch on the Calls plan for you.</div>)}
      </div>
    </Panel>
  );
}

// ---------- credit ----------

function Credit({ data, low }: { data: BrandPhone; low: boolean }) {
  const { busy, run } = useAction();
  const [custom, setCustom] = useState("");
  const [history, setHistory] = useState(false);
  const r = data.rates;
  const topup = (d: number) => run("t" + d, async () => { const x = await api.topup(d); await openExternal(x.url); }, "Finish paying in your browser — the credit shows up here when it's done.");
  return (
    <Panel title="Calls & texts credit" action={data.ownerIsYou && <button className="btn ghost sm" onClick={() => setHistory(true)}><Icon name="list" size={13} />History</button>}>
      <div className="row wrap" style={{ gap: 24, alignItems: "center" }}>
        <div>
          <div className="label">Balance</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: data.balance <= 0 ? "var(--bad)" : low ? "var(--warn)" : undefined }}>{usd(data.balance)}</div>
        </div>
        {data.ownerIsYou && r.topups && (
          <div className="row wrap" style={{ gap: 6 }}>
            {r.topupAmounts.map((d) => <button key={d} className="btn sm" disabled={!!busy} onClick={() => void topup(d)}>{busy === "t" + d ? <Spinner /> : <Icon name="plus" size={13} />}${d}</button>)}
            <input className="input" style={{ width: 90, height: 32 }} placeholder={`$${r.minTopup}+`} inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))} />
            <button className="btn sm" disabled={!!busy || Number(custom) < r.minTopup} onClick={() => void topup(Number(custom))}>Top up</button>
          </div>
        )}
        <div className="hint" style={{ flex: "1 1 260px" }}>
          Credit pays for outbound calls ({rate(r.outboundMinute)}/min), texts ({rate(r.smsOut)} sent{r.smsIn > 0 ? `, ${rate(r.smsIn)} received` : ", received free"}) and numbers beyond your plan's {r.includedNumbers} ({rate(r.numberMonthly)}/month). Inbound calls are unlimited.
        </div>
      </div>
      {data.balance <= 0 ? <div className="callout bad" style={{ marginTop: 12 }}><Icon name="alert" />Out of credit: you can't text or call out, and extra numbers pause when their month is up, until you top up.</div>
        : low && <div className="callout warn" style={{ marginTop: 12 }}><Icon name="alert" />Credit is running low. Top up so texts, outbound calls and extra numbers keep working.</div>}
      {data.ownerIsYou && !r.topups && <div className="hint" style={{ marginTop: 8 }}>To add credit, contact us.</div>}
      {history && <CreditHistory onClose={() => setHistory(false)} />}
    </Panel>
  );
}

function CreditHistory({ onClose }: { onClose: () => void }) {
  const { data } = useLoad(() => api.credit());
  return (
    <Modal wide title="Credit history" onClose={onClose} footer={<button className="btn" onClick={onClose}>Close</button>}>
      {!data ? <Spinner /> : data.ledger.length === 0 ? <Empty title="Nothing yet" /> : (
        <div className="table-wrap" style={{ maxHeight: "60vh" }}>
          <table className="table compact">
            <thead><tr><th>When</th><th>What</th><th>Brand</th><th className="num">Amount</th></tr></thead>
            <tbody>{data.ledger.map((l) => (
              <tr key={l.id}><td className="faint">{timeAgo(l.created_at)}</td><td>{l.note}</td><td className="faint">{l.brand ?? ""}</td>
                <td className="num" style={{ color: l.cents > 0 ? "var(--good)" : undefined }}>{l.cents > 0 ? "+" : ""}{usd(l.cents)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

// ---------- calls ----------

function CallLog({ brandId, numbers, onEmpty }: { brandId: number; numbers: TrackingNumber[]; onEmpty: () => void }) {
  const [num, setNum] = useState(0);
  const { data, loading, reload } = useLoad(() => api.calls(brandId, num || undefined), [brandId, num]);
  usePoll(true, () => reload(), 30000);
  const { busy, run } = useAction();
  const [playing, setPlaying] = useState<{ id: number; recs: RecLink[] } | null>(null);
  const [reporting, setReporting] = useState(false);
  const [transcript, setTranscript] = useState<{ call: PhoneCall; text: string } | null>(null);
  const [detail, setDetail] = useState<PhoneCall | null>(null);
  if (numbers.length === 0) return <Empty title="No tracking numbers yet" action={<button className="btn primary" onClick={onEmpty}><Icon name="plus" size={14} />Get a number</button>}>Get a number for this brand, use it on your listing, website or ads, and every call shows up here.</Empty>;
  const calls = data?.calls ?? [];
  const answered = calls.filter((c) => c.duration_s > 0 && !c.voicemail).length;
  return (
    <Panel title={`Calls${calls.length ? ` · ${calls.length}` : ""}`} action={<div className="row">
      {numbers.length > 1 && <Select value={String(num)} style={{ width: 240 }} onChange={(v) => setNum(Number(v))} options={[{ value: "0", label: "All numbers" }, ...numbers.map((n) => ({ value: String(n.id), label: `${n.label || "Number"} · ${fmtPhone(n.phone)}` }))]} />}
      <button className="btn sm" onClick={() => setReporting(true)}><Icon name="file" size={13} />Report</button>
      <button className="btn ghost sm" title="Refresh" onClick={() => void reload()}><Icon name="refresh" size={13} /></button>
    </div>}>
      {loading && !data ? <Spinner /> : calls.length === 0 ? <Empty title="No calls yet">Calls to your tracking numbers show up here within a minute.</Empty> : (
        <>
          <div className="hint" style={{ marginBottom: 8 }}>{answered} of {calls.length} answered</div>
          <div className="table-wrap">
            <table className="table compact">
              <thead><tr><th>When</th><th>Caller</th><th>Number · source</th><th>Result</th><th>Mood · fit</th><th className="num">Length</th><th /></tr></thead>
              <tbody>{calls.map((c) => {
                const caller = c.direction === "outbound" ? c.to_number : c.from_number;
                const canPlay = (c.recording && c.duration_s > 0) || (c.answer_recs ?? 0) > 0;
                const open = playing?.id === c.id;
                return (
                  <Fragment key={c.id}>
                  <tr>
                    <td className="faint" title={new Date(c.started_at).toLocaleString()}>{timeAgo(c.started_at)}</td>
                    <td><b className="selectable">{fmtPhone(caller)}</b>{c.direction === "outbound" && <div className="hint">outgoing</div>}</td>
                    <td>{c.label || "—"}<div className="hint">{fmtPhone(c.tracking_phone)}</div></td>
                    <td>{c.voicemail ? <Pill tone="warn">Voicemail</Pill> : c.duration_s > 0 ? <Pill tone="good">Answered</Pill> : <Pill tone="bad">Missed</Pill>}
                      {c.intake?.kind === "intake" && <Pill tone={c.intake.urgent ? "bad" : undefined}>{c.intake.urgent ? "Urgent · " : ""}Answering service</Pill>}
                      {c.snippet && <div className="hint truncate" style={{ maxWidth: 260 }} title={c.snippet}>“{c.snippet}”</div>}</td>
                    <td><Insight a={c.analysis} /></td>
                    <td className="num">{c.duration_s > 0 ? dur(c.duration_s) : "—"}</td>
                    <td><div className="row" style={{ gap: 4, justifyContent: "flex-end" }}>
                      <button className="btn ghost sm" title="Call details" onClick={() => setDetail(c)}><Icon name="list" size={13} /></button>
                      {canPlay && <button className={`btn sm ${open ? "" : "ghost"}`} disabled={busy === "p" + c.id} title={open ? "Close player" : "Play recording"}
                        onClick={() => open ? setPlaying(null) : void run("p" + c.id, async () => setPlaying({ id: c.id, recs: (await api.callRecordings(brandId, c.id)).recordings }))}>
                        {busy === "p" + c.id ? <Spinner /> : <Icon name={open ? "x" : "play"} size={13} />}{open ? "" : "Play"}</button>}
                      {(c.has_transcript || c.transcription) && c.duration_s > 0 && <button className="btn ghost sm" disabled={!!busy} title="Transcript"
                        onClick={() => void run("t" + c.id, async () => setTranscript({ call: c, text: (await api.callTranscript(brandId, c.id)).text }))}>{busy === "t" + c.id ? <Spinner /> : <Icon name="file" size={13} />}</button>}
                    </div></td>
                  </tr>
                  {open && playing && <tr><td colSpan={7} style={{ background: "var(--panel-2, rgba(127,127,127,.06))" }}><Players recs={playing.recs} /></td></tr>}
                  </Fragment>
                );
              })}</tbody>
            </table>
          </div>
        </>
      )}
      {reporting && <ReportModal brandId={brandId} numbers={numbers} numberId={num} onClose={() => setReporting(false)} />}
      {detail && <CallDetail brandId={brandId} c={detail} onClose={() => setDetail(null)} onChanged={() => void reload()} />}
      {transcript && (
        <Modal wide title={`Call from ${fmtPhone(transcript.call.direction === "outbound" ? transcript.call.to_number : transcript.call.from_number)}`} onClose={() => setTranscript(null)}
          footer={<><button className="btn ghost" onClick={() => void navigator.clipboard?.writeText(transcript.text)}><Icon name="copy" size={13} />Copy</button><button className="btn" onClick={() => setTranscript(null)}>Close</button></>}>
          <div className="selectable" style={{ whiteSpace: "pre-wrap", lineHeight: 1.6, maxHeight: "60vh", overflow: "auto" }}>{transcript.text}</div>
        </Modal>
      )}
    </Panel>
  );
}

// ---------- texts ----------

function Texts({ brandId, numbers, onRead }: { brandId: number; numbers: TrackingNumber[]; onRead: () => void }) {
  const threads = useLoad(() => api.textThreads(brandId), [brandId]);
  usePoll(true, () => threads.reload(), 20000);
  const [open, setOpen] = useState<{ number: number; peer: string } | null>(null);
  const [compose, setCompose] = useState(false);
  const texting = numbers.filter((n) => n.sms_enabled);
  if (numbers.length === 0) return <Empty title="No tracking numbers yet">Get a number with texting on to send and receive texts here.</Empty>;
  const list = threads.data?.threads ?? [];
  list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pending = numbers.filter((n) => n.sms_status === "needs_registration" || n.sms_status === "pending");
  return (
    <Panel title="Texts" action={texting.length > 0 && <button className="btn primary sm" onClick={() => { setOpen(null); setCompose(true); }}><Icon name="plus" size={13} />New text</button>}>
      {pending.length > 0 && <div className="callout warn" style={{ marginBottom: 12 }}><Icon name="alert" />Texting on {pending.map((n) => fmtPhone(n.phone)).join(", ")} is waiting on carrier registration (required for US business texting). We'll set it up; incoming texts still arrive.</div>}
      <div className="grid" style={{ gridTemplateColumns: "300px 1fr", gap: 16, minHeight: 360 }}>
        <div className="list" style={{ maxHeight: 520, overflow: "auto" }}>
          {list.length === 0 && <div className="hint" style={{ padding: 12 }}>No texts yet.</div>}
          {list.map((t: TextThread) => {
            const on = open && open.number === t.number_id && open.peer === t.peer;
            return (
              <div key={t.number_id + t.peer} className={`list-item click${on ? " active" : ""}`} style={on ? { background: "var(--raised)" } : undefined}
                onClick={() => { setCompose(false); setOpen({ number: t.number_id, peer: t.peer }); }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row between"><b>{fmtPhone(t.peer)}</b><span className="hint">{timeAgo(t.created_at)}</span></div>
                  <div className="hint truncate">{t.direction === "outbound" ? "You: " : ""}{t.body}</div>
                  <div className="hint truncate faint">to {t.label || fmtPhone(t.tracking_phone)}</div>
                </div>
                {t.unread > 0 && <span className="chip on" style={{ padding: "0 6px" }}>{t.unread}</span>}
              </div>
            );
          })}
        </div>
        <div>
          {compose ? <Conversation brandId={brandId} numbers={texting} onSent={(n, p) => { setCompose(false); setOpen({ number: n, peer: p }); void threads.reload(); }} />
            : open ? <Conversation key={open.number + open.peer} brandId={brandId} numbers={texting} number={open.number} peer={open.peer} onSent={() => void threads.reload()} onRead={() => { void threads.reload(); onRead(); }} />
              : <Empty title="Pick a conversation">{texting.length ? "Or start a new text." : "Turn texting on for a number under Numbers."}</Empty>}
        </div>
      </div>
    </Panel>
  );
}

function Conversation({ brandId, numbers, number, peer, onSent, onRead }: {
  brandId: number; numbers: TrackingNumber[]; number?: number; peer?: string; onSent: (number: number, peer: string) => void; onRead?: () => void;
}) {
  const [msgs, setMsgs] = useState<TextMessage[] | null>(null);
  const [from, setFrom] = useState(number ?? numbers[0]?.id ?? 0);
  const [to, setTo] = useState(peer ?? "");
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  const end = useRef<HTMLDivElement | null>(null);
  const load = async () => {
    if (!number || !peer) return;
    const r = await api.textThread(brandId, number, peer);
    setMsgs(r.messages.slice().reverse());
    onRead?.();
  };
  useEffect(() => { void load(); }, [number, peer]); // eslint-disable-line react-hooks/exhaustive-deps
  usePoll(!!peer, load, 10000);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  const seg = [...text].some((c) => c.charCodeAt(0) > 127) ? 70 : 160;
  const send = () => run("send", async () => {
    await api.sendText(brandId, { numberId: from, to, text });
    setText("");
    if (peer) await load();
    onSent(from, to.startsWith("+") ? to : "+1" + to.replace(/\D/g, "").slice(-10));
  });
  const fromNum = numbers.find((n) => n.id === from);
  return (
    <div className="stack" style={{ height: "100%" }}>
      {peer ? <div className="row between"><b>{fmtPhone(peer)}</b><span className="hint">from {fromNum ? `${fromNum.label || "Number"} · ${fmtPhone(fromNum.phone)}` : "a released number"}</span></div> : (
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label className="field"><span>To</span><input className="input" value={to} onChange={(e) => setTo(e.target.value)} placeholder="(510) 555-0100" /></label>
          <label className="field"><span>From</span><Select value={String(from)} onChange={(v) => setFrom(Number(v))} options={numbers.map((n) => ({ value: String(n.id), label: `${n.label || "Number"} · ${fmtPhone(n.phone)}` }))} /></label>
        </div>
      )}
      {peer && (
        <div className="card" style={{ padding: 12, flex: 1, minHeight: 240, maxHeight: 420, overflow: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
          {!msgs ? <Spinner /> : msgs.map((m) => (
            <div key={m.id} style={{ alignSelf: m.direction === "outbound" ? "flex-end" : "flex-start", maxWidth: "75%" }}>
              <div className="selectable" style={{ padding: "8px 12px", borderRadius: 14, whiteSpace: "pre-wrap",
                background: m.direction === "outbound" ? "var(--accent)" : "var(--raised)", color: m.direction === "outbound" ? "var(--on-accent)" : undefined }}>{m.body || (m.media?.length ? "[picture]" : "")}</div>
              <div className="hint" style={{ textAlign: m.direction === "outbound" ? "right" : "left" }}>{timeAgo(m.created_at)}{m.status === "failed" ? " · not delivered" : ""}</div>
            </div>
          ))}
          <div ref={end} />
        </div>
      )}
      {(peer ? numbers.some((n) => n.id === number) : true) ? (
        <div className="stack" style={{ gap: 6 }}>
          <textarea className="input" style={{ minHeight: 80, fontFamily: "var(--font-sans)" }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a text…" maxLength={1530}
            onKeyDown={(e) => { const k = e as unknown as { key: string; ctrlKey?: boolean; metaKey?: boolean }; if (k.key === "Enter" && (k.ctrlKey || k.metaKey) && text.trim() && to) void send(); }} />
          <div className="row between">
            <span className="hint">{[...text].length} characters · {Math.max(1, Math.ceil([...text].length / seg))} segment{Math.ceil([...text].length / seg) > 1 ? "s" : ""} · Ctrl+Enter to send</span>
            <button className="btn primary sm" disabled={!!busy || !text.trim() || !to || !from} onClick={() => void send()}>{busy === "send" ? <Spinner /> : <Icon name="send" size={13} />}Send</button>
          </div>
        </div>
      ) : <div className="hint">This number no longer has texting on.</div>}
    </div>
  );
}

// ---------- numbers ----------

function Numbers({ brandId, data, reload }: { brandId: number; data: BrandPhone; reload: () => Promise<void> }) {
  const { busy, run } = useAction();
  const [buying, setBuying] = useState(false);
  const [importing, setImporting] = useState(false);
  const { isAdmin } = useSession();
  const canImport = data.plan.active && (isAdmin || !!data.plan.own);
  const [editing, setEditing] = useState<TrackingNumber | null>(null);
  const [calling, setCalling] = useState<TrackingNumber | null>(null);
  const [flowFor, setFlowFor] = useState<TrackingNumber | null>(null);
  return (
    <Panel title="Tracking numbers" action={<div className="row" style={{ gap: 6 }}>
      {canImport && <button className="btn sm" onClick={() => setImporting(true)} title={isAdmin && !data.plan.own ? "Numbers already on the server's SignalWire account" : "Numbers already on your SignalWire account"}><Icon name="download" size={13} />Bring in numbers you have</button>}
      <button className="btn primary sm" disabled={!data.plan.active} title={data.plan.active ? undefined : data.ownSignalWire?.allowed ? "Connect your SignalWire account first" : "Subscribe to the Calls plan first"} onClick={() => setBuying(true)}><Icon name="plus" size={13} />Get a number</button></div>}>
      <p className="muted" style={{ marginTop: 0 }}>Use a different number on each place you advertise — your Business Profile, website, ads, mailers — and see which one makes the phone ring. Calls forward to the business phone.</p>
      {data.numbers.length === 0 ? <Empty title="No numbers yet" /> : (
        <div className="list">
          {data.numbers.map((n) => (
            <div key={n.id} className="list-item" style={{ alignItems: "flex-start" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row wrap" style={{ gap: 8 }}><b className="selectable" style={{ fontSize: 16 }}>{fmtPhone(n.phone)}</b><span>{n.label || <span className="faint">No source label</span>}</span>
                  {n.imported ? <Pill tone="good">Brought in</Pill> : n.provider === "own" ? <Pill tone="good">Your SignalWire</Pill> : n.included ? <Pill tone="good">In your plan</Pill> : <Pill>Extra · {rate(data.rates.numberMonthly)}/mo</Pill>}
                  {n.paused && <Pill tone="bad">Paused · {n.pause_reason === "credit" ? "out of credit" : "plan not active"}</Pill>}</div>
                <div className="hint">{n.flow?.on ? <><b>Call flow on</b> ({n.flow.nodes.length} steps) · </> : <>Forwards to {fmtPhone(n.forward_to)} · </>}caller ID shows {(n.caller_id || data.defaultCallerId) === "caller" ? "the caller's number" : "this tracking number"} · {n.recording ? "recorded" : "not recorded"}{n.transcription ? " · transcribed" : ""} · texting {smsLabel(n.sms_status)}</div>
                <div className="hint">{n.calls_30d ?? 0} calls and {n.texts_30d ?? 0} texts in 30 days{!n.included && n.paid_until ? ` · renews ${new Date(n.paid_until).toLocaleDateString()}` : ""}</div>
              </div>
              <div className="row">
                <button className="btn ghost sm" disabled={n.paused} onClick={() => setCalling(n)}><Icon name="phone" size={13} />Call</button>
                <button className="btn ghost sm" onClick={() => setFlowFor(n)}><Icon name="layers" size={13} />Call flow</button>
                <button className="btn ghost sm" onClick={() => setEditing(n)}><Icon name="edit" size={13} />Edit</button>
                <button className="btn ghost sm" title={n.imported ? "Remove from this brand" : "Release number"} disabled={!!busy}
                  onClick={() => { if (window.confirm(n.imported ? `Remove ${fmtPhone(n.phone)} from this brand? It stays on the SignalWire account, but its calls and texts stop coming here — point it somewhere else in SignalWire if you still use it.` : `Release ${fmtPhone(n.phone)}? Calls to it stop working right away and the number can't be recovered. The current month isn't refunded.`)) void run("r" + n.id, async () => { await api.releaseNumber(brandId, n.id); await reload(); }, n.imported ? "Number removed from this brand" : "Number released"); }}>
                  <Icon name="trash" size={13} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {importing && <ImportNumbers brandId={brandId} data={data} onClose={() => setImporting(false)} onDone={async () => { setImporting(false); await reload(); }} />}
      {buying && <BuyNumber brandId={brandId} data={data} onClose={() => setBuying(false)} onDone={async () => { setBuying(false); await reload(); }} />}
      {flowFor && <CallFlowEditor brandId={brandId} n={flowFor} data={data} onClose={() => setFlowFor(null)} onSaved={async () => { setFlowFor(null); await reload(); }} />}
      {editing && <EditNumber brandId={brandId} n={editing} defaultCallerId={data.defaultCallerId} onClose={() => setEditing(null)} onDone={async () => { setEditing(null); await reload(); }} />}
      {calling && <PlaceCall brandId={brandId} n={calling} rates={data.rates} onClose={() => setCalling(null)} />}
    </Panel>
  );
}

const smsLabel = (s: string) => ({ on: "on", pending: "pending carrier approval", needs_registration: "waiting on carrier registration", unavailable: "not available on this number", error: "couldn't be turned on", "": "off" } as Record<string, string>)[s] ?? s;

const SOURCES = ["Google Business Profile", "Website", "Google Ads", "Facebook / Instagram", "Yelp", "Mailers / postcards", "Truck / signs", "Other"];

function BuyNumber({ brandId, data, onClose, onDone }: { brandId: number; data: BrandPhone; onClose: () => void; onDone: () => Promise<void> }) {
  const { busy, run } = useAction();
  const brandPhone = data.brandPhone;
  const [area, setArea] = useState((brandPhone.replace(/\D/g, "").replace(/^1/, "").slice(0, 3)) || "");
  const [found, setFound] = useState<AvailableNumber[] | null>(null);
  const [pick, setPick] = useState("");
  const [label, setLabel] = useState(SOURCES[0]);
  const [fwd, setFwd] = useState(brandPhone);
  const [rec, setRec] = useState(true);
  const [tr, setTr] = useState(true);
  const [sms, setSms] = useState(true);
  const search = () => run("s", async () => { const r = await api.phoneAvailable(brandId, area); setFound(r.numbers); setPick(r.numbers.find((n) => n.sms)?.phone ?? r.numbers[0]?.phone ?? ""); });
  const r = data.rates;
  const own = !!data.plan.own;
  const included = own || data.includedUsed < r.includedNumbers;
  const enough = included || data.balance >= r.numberMonthly * 100;
  const pickSMS = found?.find((n) => n.phone === pick)?.sms ?? true;
  return (
    <Modal wide title="Get a tracking number" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy || !pick || !fwd || !enough} onClick={() => void run("buy", async () => {
        await api.buyNumber(brandId, { phone: pick, label, forwardTo: fwd, recording: rec, transcription: tr, sms });
        await onDone();
      }, "Number ready — calls to it forward now")}>{busy === "buy" ? <Spinner /> : null}{own ? "Get number on your SignalWire account" : included ? "Get number · included in your plan" : `Get number · ${rate(r.numberMonthly)}/month`}</button>
    </>}>
      <div className="stack">
        {own ? <div className="hint">The number is bought on your SignalWire account ({data.ownSignalWire?.space}); SignalWire bills you for it.</div>
          : included ? <div className="hint">This is number {data.includedUsed + 1} of the {r.includedNumbers} in your plan.</div>
          : <div className={`callout ${enough ? "" : "warn"}`}><Icon name="alert" />Your plan's {r.includedNumbers} numbers are in use. Another number is {rate(r.numberMonthly)} a month, paid from credit{enough ? "." : " up front. Top up first."}</div>}
        <div className="row" style={{ gap: 8, alignItems: "flex-end" }}>
          <label className="field" style={{ width: 140 }}><span>Area code</span><input className="input" value={area} inputMode="numeric" maxLength={3} onChange={(e) => setArea(e.target.value.replace(/\D/g, ""))} placeholder="510" /></label>
          <button className="btn" disabled={!!busy || area.length !== 3} onClick={() => void search()}>{busy === "s" ? <Spinner /> : <Icon name="search" size={14} />}Find numbers</button>
        </div>
        {found && (found.length === 0 ? <div className="hint">No numbers in {area} right now. Try a nearby area code.</div> : (
          <div className="row wrap" style={{ gap: 6 }}>
            {found.map((n) => <button key={n.phone} className={`chip${pick === n.phone ? " on" : ""}`} onClick={() => setPick(n.phone)}>{n.display || fmtPhone(n.phone)}{n.locality ? ` · ${n.locality}` : ""}{n.sms ? "" : " · calls only"}</button>)}
          </div>
        ))}
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label className="field"><span>Where you'll use it</span><Select value={SOURCES.includes(label) ? label : "Other"} onChange={setLabel} options={SOURCES.map((x) => ({ value: x, label: x }))} /></label>
          <label className="field"><span>Forward calls to</span><input className="input" value={fwd} onChange={(e) => setFwd(e.target.value)} placeholder="(510) 555-0100" /></label>
        </div>
        <div className="row wrap" style={{ gap: 18 }}>
          <label className="row" style={{ gap: 8 }}><Switch on={rec} onChange={setRec} label="Record calls" />Record calls <span className="hint">included</span></label>
          <label className="row" style={{ gap: 8 }}><Switch on={tr} onChange={setTr} label="Transcribe calls" />Transcripts <span className="hint">included</span></label>
          <label className="row" style={{ gap: 8 }}><Switch on={sms && pickSMS} disabled={!pickSMS} onChange={setSms} label="Texting" />Texting{!pickSMS && <span className="hint">not on this number</span>}</label>
        </div>
        <div className="hint">Recorded calls: tell callers the call may be recorded where the law requires it. US business texting needs a one-time carrier registration (10DLC), which we handle.</div>
      </div>
    </Modal>
  );
}

function EditNumber({ brandId, n, defaultCallerId, onClose, onDone }: { brandId: number; n: TrackingNumber; defaultCallerId: "caller" | "tracking"; onClose: () => void; onDone: () => Promise<void> }) {
  const [cid, setCid] = useState<"caller" | "tracking">(n.caller_id || defaultCallerId);
  const { busy, run } = useAction();
  const [label, setLabel] = useState(n.label);
  const [fwd, setFwd] = useState(n.forward_to);
  const [rec, setRec] = useState(n.recording);
  const [tr, setTr] = useState(n.transcription);
  const [smsOn, setSmsOn] = useState(false);
  return (
    <Modal title={`Edit ${fmtPhone(n.phone)}`} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy || !fwd} onClick={() => void run("save", async () => { await api.updateNumber(brandId, n.id, { label, forwardTo: fwd, recording: rec, transcription: tr, callerId: cid, ...(smsOn ? { sms: true } : {}) }); await onDone(); }, "Saved")}>
        {busy === "save" ? <Spinner /> : null}Save</button>
    </>}>
      <div className="stack">
        <label className="field"><span>Where it's used</span><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} list="af-sources" /></label>
        <datalist id="af-sources">{SOURCES.map((x) => <option key={x} value={x} />)}</datalist>
        <label className="field"><span>Forward calls to</span><input className="input" value={fwd} onChange={(e) => setFwd(e.target.value)} /></label>
        <label className="field"><span>When a call rings your phone, show</span><Select value={cid} onChange={(v) => setCid(v as "caller" | "tracking")}
          options={[{ value: "caller", label: "The caller's number (call them back directly)" }, { value: "tracking", label: "This tracking number (know it's a tracked call)" }]} /></label>
        <label className="row" style={{ gap: 8 }}><Switch on={rec} onChange={setRec} label="Record calls" />Record calls</label>
        <label className="row" style={{ gap: 8 }}><Switch on={tr} onChange={setTr} label="Transcribe calls" />Transcripts</label>
        {!n.sms_enabled && <label className="row" style={{ gap: 8 }}><Switch on={smsOn} onChange={setSmsOn} label="Turn texting on" />Turn texting on</label>}
      </div>
    </Modal>
  );
}

/** An outbound call: we ring your phone first, then connect you to the customer from the tracking number. */
function PlaceCall({ brandId, n, rates, onClose }: { brandId: number; n: TrackingNumber; rates: BrandPhone["rates"]; onClose: () => void }) {
  const { busy, run } = useAction();
  const [to, setTo] = useState("");
  return (
    <Modal title={`Call from ${fmtPhone(n.phone)}`} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy || to.replace(/\D/g, "").length < 10} onClick={() => void run("call", async () => { await api.placeCall(brandId, { numberId: n.id, to }); onClose(); },
        `Calling ${fmtPhone(n.forward_to)} now — pick up and we'll connect you`)}>{busy ? <Spinner /> : <Icon name="phone" size={14} />}Call</button>
    </>}>
      <div className="stack">
        <label className="field"><span>Customer's number</span><input className="input" autoFocus value={to} onChange={(e) => setTo(e.target.value)} placeholder="(510) 555-0100" /></label>
        <div className="hint">We ring your phone ({fmtPhone(n.forward_to)}) first. When you pick up, we call the customer and they see {fmtPhone(n.phone)}. {rate(rates.outboundMinute)} per minute from credit{n.recording ? "; the call is recorded" : ""}.</div>
      </div>
    </Modal>
  );
}

// ---------- call analysis ----------

const MOOD_TONE: Record<string, "good" | "warn" | "bad" | undefined> = { happy: "good", calm: "good", neutral: undefined, concerned: "warn", frustrated: "bad", angry: "bad" };
const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

function Insight({ a }: { a?: Partial<CallAnalysis> | null }) {
  if (!a || !a.mood) return <span className="faint">—</span>;
  return (
    <div className="row wrap" style={{ gap: 4 }} title={[a.moodNote, a.reason].filter(Boolean).join(" · ")}>
      <Pill tone={MOOD_TONE[a.mood]}>{cap(a.mood)}</Pill>
      {typeof a.relevance === "number" && <Pill tone={a.relevant ? "good" : "bad"}>{a.relevant ? `Fits · ${a.relevance}%` : `Off-topic · ${a.relevance}%`}</Pill>}
      {a.callType && <span className="hint" style={{ width: "100%" }}>{cap(a.callType)}{a.service ? ` · ${a.service}` : ""}</span>}
    </div>
  );
}

function CallDetail({ brandId, c, onClose, onChanged }: { brandId: number; c: PhoneCall; onClose: () => void; onChanged: () => void }) {
  const { busy, run } = useAction();
  const [a, setA] = useState<Partial<CallAnalysis> | null | undefined>(c.analysis);
  const [recs, setRecs] = useState<RecLink[] | null>(null);
  const [text, setText] = useState<string | null>(null);
  const caller = c.direction === "outbound" ? c.to_number : c.from_number;
  const ik = c.intake;
  return (
    <Modal wide title={`Call from ${fmtPhone(caller)}`} onClose={onClose} footer={<button className="btn" onClick={onClose}>Close</button>}>
      <div className="stack">
        <div className="hint">{new Date(c.started_at).toLocaleString()} · {c.label || "—"} {fmtPhone(c.tracking_phone)} · {c.duration_s > 0 ? dur(c.duration_s) : "no answer"}{c.voicemail ? " · voicemail" : ""}
          {c.flow_path && c.flow_path.length > 0 ? ` · path: ${c.flow_path.join(" → ")}` : ""}</div>
        <div className="row wrap" style={{ gap: 8 }}>
          {((c.recording && c.duration_s > 0) || (c.answer_recs ?? 0) > 0) && !recs && <button className="btn sm" disabled={!!busy} onClick={() => void run("p", async () => setRecs((await api.callRecordings(brandId, c.id)).recordings))}>{busy === "p" ? <Spinner /> : <Icon name="play" size={13} />}{(c.answer_recs ?? 0) > 0 ? "Play recordings" : "Play recording"}</button>}
          {(c.has_transcript || c.transcription) && <button className="btn sm" disabled={!!busy} onClick={() => void run("t", async () => setText((await api.callTranscript(brandId, c.id)).text))}>{busy === "t" ? <Spinner /> : <Icon name="file" size={13} />}Transcript</button>}
          {c.has_transcript && <button className="btn sm" disabled={!!busy} onClick={() => void run("a", async () => { setA(await api.analyzeCall(brandId, c.id)); onChanged(); }, "Call analyzed")}>{busy === "a" ? <Spinner /> : <Icon name="sparkle" size={13} />}{a?.mood ? "Analyze again" : "Analyze"}</button>}
        </div>
        {recs && <Players recs={recs} />}
        {ik?.kind === "intake" && (
          <Panel title={<>Answering service {ik.urgent && <Pill tone="bad">Urgent</Pill>}</>}>
            {ik.status === "done" ? <>
              <table className="table compact"><tbody>{(ik.answers ?? []).map((x) => <tr key={x.field}><td className="faint" style={{ width: 180 }}>{x.field}</td><td className="selectable">{x.answer || "—"}</td></tr>)}</tbody></table>
              {ik.summary && <p className="selectable" style={{ marginBottom: 0 }}>{ik.summary}</p>}
              {ik.sent && ik.sent.length > 0 && <div className="hint" style={{ marginTop: 6 }}>{ik.sent.join(" · ")}</div>}
              <button className="btn sm ghost" style={{ marginTop: 8 }} disabled={!!busy} onClick={() => void run("r", async () => { await api.retryIntake(brandId, c.id); onChanged(); onClose(); }, "Transcribing again — the call will update in a minute")}>{busy === "r" ? <Spinner /> : <Icon name="refresh" size={13} />}Transcribe again</button>
            </> : ik.status === "failed" ? <div className="stack" style={{ gap: 8 }}>
              <div className="callout bad"><Icon name="alert" /><span className="selectable">The answers couldn't be transcribed{ik.error ? `: ${ik.error}` : "."}</span></div>
              <div><button className="btn sm" disabled={!!busy} onClick={() => void run("r", async () => { await api.retryIntake(brandId, c.id); onChanged(); onClose(); }, "Transcribing again — the call will update in a minute")}>{busy === "r" ? <Spinner /> : <Icon name="refresh" size={13} />}Try again</button></div>
            </div>
              : <div className="hint"><Spinner /> Transcribing the answers…</div>}
          </Panel>
        )}
        <Panel title="Call analysis">
          {!a?.mood ? <div className="hint">{c.has_transcript ? "Not analyzed yet. Click Analyze." : "Calls are analyzed once they're recorded and transcribed."}</div> : <div className="stack" style={{ gap: 8 }}>
            <div className="row wrap" style={{ gap: 6 }}>
              <Pill tone={MOOD_TONE[a.mood]}>Mood: {cap(a.mood)}</Pill>
              {typeof a.moodScore === "number" && a.moodScore !== 0 && <Pill>Sentiment {a.moodScore > 0 ? "+" : ""}{a.moodScore.toFixed(2)}</Pill>}
              <Pill tone={a.relevant ? "good" : "bad"}>{a.relevant ? "Fits the business" : "Not about the business"} · {a.relevance ?? 0}%</Pill>
              {a.callType && <Pill>{cap(a.callType)}</Pill>}
              {a.urgent && <Pill tone="bad">Urgent</Pill>}
            </div>
            {a.moodNote && <div>{a.moodNote}</div>}
            {a.reason && <div className="hint">{a.reason}</div>}
            {a.service && <div><span className="faint">Asked about:</span> {a.service}</div>}
            {a.keywords && a.keywords.length > 0 && <div className="row wrap" style={{ gap: 4 }}>{a.keywords.map((k) => <span key={k} className="chip" style={{ cursor: "default" }}>{k}</span>)}</div>}
            {a.topics && a.topics.length > 0 && <div className="hint">Topics: {a.topics.join(" · ")}</div>}
          </div>}
        </Panel>
        {text !== null && <div className="selectable" style={{ whiteSpace: "pre-wrap", lineHeight: 1.6, maxHeight: "40vh", overflow: "auto" }}>{text}</div>}
      </div>
    </Modal>
  );
}

function ImportNumbers({ brandId, data, onClose, onDone }: { brandId: number; data: BrandPhone; onClose: () => void; onDone: () => Promise<void> }) {
  const { busy, run } = useAction();
  const list = useLoad(() => api.importableNumbers(brandId), [brandId]);
  const [sel, setSel] = useState<string[]>([]);
  const [fwd, setFwd] = useState(data.brandPhone);
  const [label, setLabel] = useState("");
  const [rec, setRec] = useState(true);
  const [tr, setTr] = useState(true);
  const [sms, setSms] = useState(true);
  const nums: ImportableNumber[] = list.data?.numbers ?? [];
  const free = nums.filter((n) => !n.inUse);
  const elsewhere = nums.filter((n) => sel.includes(n.id) && n.elsewhere);
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  return (
    <Modal wide title="Bring in numbers you already have" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy || sel.length === 0 || !fwd} onClick={() => void run("imp", async () => {
        await api.importNumbers(brandId, { ids: sel, forwardTo: fwd, label: label || undefined, recording: rec, transcription: tr, sms });
        await onDone();
      }, sel.length === 1 ? "Number brought in — its calls come here now" : `${sel.length} numbers brought in — their calls come here now`)}>{busy === "imp" ? <Spinner /> : null}Bring in {sel.length || ""} {sel.length === 1 ? "number" : "numbers"}</button>
    </>}>
      <div className="stack">
        <div className="hint">These are the numbers already on {data.plan.own ? `your SignalWire account (${data.ownSignalWire?.space ?? ""})` : "the SignalWire account"}. Bringing one in points its calls and texts at this brand. It isn't billed here, and removing it later keeps it on the SignalWire account.</div>
        {list.error ? <ErrorNote text={list.error} onRetry={() => void list.reload()} /> : !list.data ? <Spinner /> : nums.length === 0 ? <Empty title="No numbers on the account" /> : (
          <div className="list" style={{ maxHeight: "40vh", overflow: "auto" }}>
            {nums.map((n) => (
              <label key={n.id} className="list-item" style={{ cursor: n.inUse ? "default" : "pointer", opacity: n.inUse ? 0.55 : 1 }}>
                <input type="checkbox" disabled={!!n.inUse} checked={sel.includes(n.id)} onChange={() => toggle(n.id)} />
                <div style={{ flex: 1 }}>
                  <div className="row wrap" style={{ gap: 8 }}><b className="selectable">{n.display || fmtPhone(n.phone)}</b>{n.name && <span className="faint">{n.name}</span>}
                    {!n.sms && <Pill>calls only</Pill>}{n.inUse && <Pill>Used by {n.inUse}</Pill>}{n.elsewhere && <Pill tone="warn">Calls go to another app now</Pill>}</div>
                </div>
              </label>
            ))}
          </div>
        )}
        {free.length > 1 && <div className="row" style={{ gap: 8 }}><button className="btn ghost sm" onClick={() => setSel(sel.length === free.length ? [] : free.map((n) => n.id))}>{sel.length === free.length ? "Select none" : "Select all available"}</button></div>}
        {elsewhere.length > 0 && <div className="callout warn"><Icon name="alert" /><div>{elsewhere.map((n) => n.display || fmtPhone(n.phone)).join(", ")} {elsewhere.length === 1 ? "sends its calls" : "send their calls"} to another app right now. Bringing {elsewhere.length === 1 ? "it" : "them"} in moves the calls and texts here, and that app stops getting them.</div></div>}
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label className="field"><span>Forward calls to</span><input className="input" value={fwd} onChange={(e) => setFwd(e.target.value)} placeholder="(510) 555-0100" /></label>
          <label className="field"><span>Where it's used (blank = its SignalWire name)</span><Select value={label} onChange={setLabel} options={[{ value: "", label: "Keep the SignalWire name" }, ...SOURCES.map((x) => ({ value: x, label: x }))]} /></label>
        </div>
        <div className="row wrap" style={{ gap: 18 }}>
          <label className="row" style={{ gap: 8 }}><Switch on={rec} onChange={setRec} label="Record calls" />Record calls</label>
          <label className="row" style={{ gap: 8 }}><Switch on={tr} onChange={setTr} label="Transcribe calls" />Transcripts</label>
          <label className="row" style={{ gap: 8 }}><Switch on={sms} onChange={setSms} label="Texting" />Texting <span className="hint">where the number has it</span></label>
        </div>
      </div>
    </Modal>
  );
}

/** Audio players for a call's recordings (the whole call, or each answering-service answer). */
function Players({ recs }: { recs: RecLink[] }) {
  return (
    <div className="stack" style={{ gap: 6, padding: "4px 0" }}>
      {recs.map((r, i) => (
        <div key={r.url} className="row" style={{ gap: 10 }}>
          {recs.length > 1 && <span className="faint" style={{ width: 150, flexShrink: 0 }}>{r.label}</span>}
          <audio controls autoPlay={i === 0} preload="none" src={r.url} style={{ flex: 1, height: 36 }} />
        </div>
      ))}
    </div>
  );
}

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function rangeFor(p: string): [string, string] {
  const now = new Date();
  const back = (n: number) => { const d = new Date(now); d.setDate(d.getDate() - n); return d; };
  switch (p) {
    case "today": return [isoDay(now), isoDay(now)];
    case "7": return [isoDay(back(6)), isoDay(now)];
    case "month": return [isoDay(new Date(now.getFullYear(), now.getMonth(), 1)), isoDay(now)];
    case "lastmonth": return [isoDay(new Date(now.getFullYear(), now.getMonth() - 1, 1)), isoDay(new Date(now.getFullYear(), now.getMonth(), 0))];
    default: return [isoDay(back(29)), isoDay(now)];
  }
}

function ReportModal({ brandId, numbers, numberId, onClose }: { brandId: number; numbers: TrackingNumber[]; numberId: number; onClose: () => void }) {
  const { busy, run } = useAction();
  const { user } = useSession();
  const [preset, setPreset] = useState("30");
  const [[from, to], setRange] = useState<[string, string]>(rangeFor("30"));
  const [num, setNum] = useState(numberId);
  const [tr, setTr] = useState(true);
  const [rec, setRec] = useState(true);
  const [emails, setEmails] = useState(user?.email ?? "");
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles";
  const body = { from, to, tz, numberId: num || undefined, transcripts: tr, recordings: rec };
  const list = emails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);
  const save = (kind: "html" | "csv") => run(kind, async () => {
    const r = await api.callReport(brandId, body);
    if (kind === "html") {
      const page = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${r.subject.replace(/</g, "&lt;")}</title></head><body style="margin:24px">${r.html}</body></html>`;
      await saveFile(new Blob([page], { type: "text/html" }), r.filename + ".html");
    } else {
      await saveFile(new Blob(["\ufeff" + r.csv], { type: "text/csv" }), r.filename + ".csv");
    }
  }, kind === "html" ? "Report saved" : "Call log saved");
  return (
    <Modal wide title="Call report" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Close</button>
      <button className="btn" disabled={!!busy} onClick={() => void save("csv")}>{busy === "csv" ? <Spinner /> : <Icon name="download" size={13} />}Save call log (.csv)</button>
      <button className="btn" disabled={!!busy} onClick={() => void save("html")}>{busy === "html" ? <Spinner /> : <Icon name="download" size={13} />}Save report</button>
      <button className="btn primary" disabled={!!busy || list.length === 0} onClick={() => void run("send", async () => {
        const r = await api.callReport(brandId, { ...body, emails: list, send: true });
        if (r.sent) onClose();
      }, `Report emailed to ${list.join(", ")}`)}>{busy === "send" ? <Spinner /> : <Icon name="mail" size={13} />}Email report</button>
    </>}>
      <div className="stack">
        <div className="hint">Calls with stats by number, each call's result, mood, answering-service answers, transcript and recording links (they work for 30 days). Emailed reports come with the call log as a spreadsheet (CSV).</div>
        <div className="row wrap" style={{ gap: 6 }}>
          {[["today", "Today"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["month", "This month"], ["lastmonth", "Last month"], ["custom", "Custom"]].map(([k, l]) => (
            <button key={k} className={`chip${preset === k ? " on" : ""}`} onClick={() => { setPreset(k); if (k !== "custom") setRange(rangeFor(k)); }}>{l}</button>
          ))}
        </div>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 1.4fr", gap: 10 }}>
          <label className="field"><span>From</span><input className="input" type="date" value={from} onChange={(e) => { setPreset("custom"); setRange([e.target.value, to]); }} /></label>
          <label className="field"><span>To</span><input className="input" type="date" value={to} onChange={(e) => { setPreset("custom"); setRange([from, e.target.value]); }} /></label>
          <label className="field"><span>Numbers</span><Select value={String(num)} onChange={(v) => setNum(Number(v))} options={[{ value: "0", label: "All numbers" }, ...numbers.map((n) => ({ value: String(n.id), label: `${n.label || "Number"} · ${fmtPhone(n.phone)}` }))]} /></label>
        </div>
        <div className="row wrap" style={{ gap: 18 }}>
          <label className="row" style={{ gap: 8 }}><Switch on={tr} onChange={setTr} label="Transcripts" />Transcripts</label>
          <label className="row" style={{ gap: 8 }}><Switch on={rec} onChange={setRec} label="Recording links" />Recording links</label>
        </div>
        <label className="field"><span>Email to (separate several with commas)</span><input className="input" value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="owner@business.com, manager@business.com" /></label>
      </div>
    </Modal>
  );
}
