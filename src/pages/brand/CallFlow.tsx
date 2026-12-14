import { useEffect, useRef, useState } from "react";
import { api, mediaUrl, uploadPhoneAudio } from "../../lib/api";
import { useSession } from "../../lib/session";
import type { BrandPhone, CallFlow, FlowAudio, FlowNode, FlowNodeType, FlowVoice, PhoneAudio, TrackingNumber } from "../../lib/types";
import { Modal, Pill, Select, Spinner, Switch, useAction } from "../../components/ui";
import { Icon } from "../../components/Icon";

/** A number's call flow: menu (IVR), business hours, ringing phones, voicemail and an answering
 *  service that asks questions, records the answers and texts / emails them to you. */

const TYPES: { type: FlowNodeType; label: string; hint: string }[] = [
  { type: "say", label: "Play a message", hint: "Say or play something, then move on" },
  { type: "menu", label: "Key-press menu", hint: "“Press 1 for…” (IVR)" },
  { type: "hours", label: "Business hours", hint: "Go one way when open, another when closed" },
  { type: "forward", label: "Ring phones", hint: "Ring up to 5 phones at once" },
  { type: "intake", label: "Answering service", hint: "Ask questions, record answers, send them to you" },
  { type: "voicemail", label: "Voicemail", hint: "Take a message (transcribed)" },
  { type: "hangup", label: "Hang up", hint: "End the call" },
];
const typeLabel = (t: string) => TYPES.find((x) => x.type === t)?.label ?? t;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TZS = ["America/Los_Angeles", "America/Denver", "America/Phoenix", "America/Chicago", "America/New_York", "America/Anchorage", "Pacific/Honolulu", "America/Puerto_Rico"];
const WRITER_NAME: Record<string, string> = { claude: "Claude", gemini: "Gemini", openai: "ChatGPT", meta: "Meta AI" };

const tts = (text = "", voice = "joanna"): FlowAudio => ({ mode: "tts", text, voice, mediaId: 0 });
const newID = (nodes: FlowNode[], type: string) => { let i = 1; while (nodes.some((n) => n.id === `${type}_${i}`)) i++; return `${type}_${i}`; };

function blank(type: FlowNodeType, nodes: FlowNode[], fwd: string, voice: string): FlowNode {
  const n: FlowNode = { id: newID(nodes, type), type, name: typeLabel(type), prompt: tts("", voice), next: "", closing: tts("", voice) };
  if (type === "menu") Object.assign(n, { prompt: tts("For new service, press 1. For anything else, press 2.", voice), options: [{ digit: "1", label: "New service", next: "" }, { digit: "2", label: "Other", next: "" }], retries: 1, noInput: "" });
  if (type === "hours") Object.assign(n, { hours: { tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles", days: [1, 2, 3, 4, 5], open: "08:00", close: "17:00" }, closed: "" });
  if (type === "forward") Object.assign(n, { to: [fwd], timeout: 25, noAnswer: "" });
  if (type === "intake") Object.assign(n, {
    prompt: tts("Thanks for calling. I'll take a few details so we can call you right back. Answer after the beep, then press pound.", voice),
    questions: [{ field: "Name", prompt: tts("What's your name?", voice), seconds: 15 }, { field: "Callback number", prompt: tts("What's the best number to reach you?", voice), seconds: 15 },
      { field: "Address", prompt: tts("What's the service address?", voice), seconds: 25 }, { field: "What you need", prompt: tts("Briefly, what can we help you with?", voice), seconds: 60 }],
    closing: tts("Thank you. We'll call you back shortly. Goodbye.", voice), notifySms: [fwd], notifyEmail: [], instructions: "",
  });
  if (type === "say") n.prompt = tts("Thanks for calling.", voice);
  return n;
}

/** Ready-made flows to start from. */
function template(kind: "ring_intake" | "menu" | "hours", fwd: string, voice: string): CallFlow {
  const nodes: FlowNode[] = [];
  const add = (t: FlowNodeType, patch: Partial<FlowNode>) => { const n = { ...blank(t, nodes, fwd, voice), ...patch }; nodes.push(n); return n; };
  if (kind === "ring_intake") {
    add("forward", { id: "ring", name: "Ring the office", noAnswer: "intake" });
    add("intake", { id: "intake", name: "Answering service" });
    return { on: true, start: "ring", nodes };
  }
  if (kind === "menu") {
    add("say", { id: "greeting", name: "Greeting", prompt: tts("Thanks for calling. This call may be recorded.", voice), next: "menu" });
    add("menu", { id: "menu", name: "Main menu", options: [{ digit: "1", label: "New service", next: "ring" }, { digit: "2", label: "Leave your details", next: "intake" }], noInput: "ring" });
    add("forward", { id: "ring", name: "Ring the office", noAnswer: "intake" });
    add("intake", { id: "intake", name: "Answering service" });
    return { on: true, start: "greeting", nodes };
  }
  add("hours", { id: "hours", name: "Business hours", next: "ring", closed: "after_hours" });
  add("forward", { id: "ring", name: "Ring the office", noAnswer: "intake" });
  add("say", { id: "after_hours", name: "After hours", prompt: tts("We're closed right now, but our answering service will take your details.", voice), next: "intake" });
  add("intake", { id: "intake", name: "Answering service" });
  return { on: true, start: "hours", nodes };
}

export function CallFlowEditor({ brandId, n, data, onClose, onSaved }: { brandId: number; n: TrackingNumber; data: BrandPhone; onClose: () => void; onSaved: () => Promise<void> }) {
  const { busy, run } = useAction();
  const voices = data.voices?.length ? data.voices : [{ id: "joanna", label: "Joanna · female · US English", lang: "en-US" }];
  const [voice, setVoice] = useState(voices[0].id);
  const initial: CallFlow = n.flow && n.flow.nodes?.length ? n.flow : { on: false, start: "", nodes: [] };
  const [flow, setFlow] = useState<CallFlow>(initial);
  const [ai, setAI] = useState(false);
  const audio = useAudioLib(brandId);
  const fwd = n.forward_to;
  const set = (f: Partial<CallFlow>) => setFlow((x) => ({ ...x, ...f }));
  const setNode = (id: string, patch: Partial<FlowNode>) => setFlow((x) => ({ ...x, nodes: x.nodes.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  const remove = (id: string) => setFlow((x) => {
    const clear = (v?: string) => (v === id ? "" : v ?? "");
    const nodes = x.nodes.filter((m) => m.id !== id).map((m) => ({ ...m, next: clear(m.next), noInput: clear(m.noInput), closed: clear(m.closed), noAnswer: clear(m.noAnswer),
      options: m.options?.map((o) => ({ ...o, next: clear(o.next) })) }));
    return { ...x, nodes, start: x.start === id ? nodes[0]?.id ?? "" : x.start };
  });
  const addNode = (t: FlowNodeType) => setFlow((x) => { const nn = blank(t, x.nodes, fwd, voice); return { ...x, nodes: [...x.nodes, nn], start: x.start || nn.id }; });
  const useTemplate = (k: "ring_intake" | "menu" | "hours") => {
    if (flow.nodes.length && !window.confirm("Replace the steps you have with this starting point?")) return;
    setFlow(template(k, fwd, voice));
  };
  const save = () => run("save", async () => { await api.saveFlow(brandId, n.id, { ...flow, start: flow.start || flow.nodes[0]?.id || "" }); await onSaved(); }, flow.on ? "Call flow saved — calls follow it now" : "Call flow saved (off: calls forward as before)");
  const ids = flow.nodes.map((m) => ({ value: m.id, label: `${m.name} · ${typeLabel(m.type)}` }));

  return (
    <Modal wide title={`Call flow · ${n.label || "Number"} ${fmt(n.phone)}`} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy} onClick={() => void save()}>{busy === "save" ? <Spinner /> : null}Save flow</button>
    </>}>
      <div className="stack">
        <div className="row wrap" style={{ gap: 14, alignItems: "center" }}>
          <label className="row" style={{ gap: 8 }}><Switch on={flow.on} onChange={(v) => set({ on: v })} label="Use this call flow" /><b>Use this call flow</b></label>
          <span className="hint" style={{ flex: 1 }}>{flow.on ? "Calls to this number follow the steps below." : `Off: calls ring ${fmt(fwd)} and go to voicemail if nobody answers.`}</span>
          <button className="btn sm" onClick={() => setAI(true)}><Icon name="sparkle" size={13} />Write with AI</button>
        </div>
        <div className="row wrap" style={{ gap: 6, alignItems: "center" }}>
          <span className="hint">Start from:</span>
          <button className="chip" onClick={() => useTemplate("ring_intake")}>Ring, then answering service</button>
          <button className="chip" onClick={() => useTemplate("menu")}>Greeting + menu</button>
          <button className="chip" onClick={() => useTemplate("hours")}>Business hours + after-hours answering</button>
          <span style={{ flex: 1 }} />
          <label className="field" style={{ width: 230 }}><span>Voice for new steps</span><Select value={voice} onChange={setVoice} options={voices.map((v) => ({ value: v.id, label: v.label }))} /></label>
        </div>
        {flow.nodes.length > 0 && (
          <label className="field" style={{ maxWidth: 360 }}><span>When a call comes in, start with</span>
            <Select value={flow.start || flow.nodes[0].id} onChange={(v) => set({ start: v })} options={ids} /></label>
        )}
        {flow.nodes.length === 0 && <div className="callout"><Icon name="phone" />Pick a starting point above, write one with AI, or add steps below.</div>}
        {flow.nodes.map((node, i) => (
          <NodeCard key={node.id} index={i} node={node} ids={ids} voices={voices} audio={audio} brandId={brandId} start={(flow.start || flow.nodes[0].id) === node.id}
            onChange={(p) => setNode(node.id, p)} onRemove={() => remove(node.id)} />
        ))}
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="hint">Add a step:</span>
          {TYPES.map((t) => <button key={t.type} className="btn ghost sm" title={t.hint} onClick={() => addNode(t.type)}><Icon name="plus" size={12} />{t.label}</button>)}
        </div>
        <div className="hint">Answering-service answers are transcribed and sent as a text and/or email; texts come from this number at your texting rate. Emails use your email sender (Settings) or ours. Recorded calls: tell callers the call may be recorded where the law requires it.</div>
      </div>
      {ai && <WriteWithAI brandId={brandId} n={n} voice={voice} onClose={() => setAI(false)} onFlow={(f) => { setFlow(f); setAI(false); }}
        onIntake={(q) => { setFlow((x) => { const ex = x.nodes.find((m) => m.type === "intake"); if (ex) return { ...x, nodes: x.nodes.map((m) => (m.id === ex.id ? { ...m, ...q, id: ex.id, next: ex.next, notifySms: ex.notifySms, notifyEmail: ex.notifyEmail } : m)) };
          const nn = { ...blank("intake", x.nodes, fwd, voice), ...q, id: newID(x.nodes, "intake") }; return { ...x, nodes: [...x.nodes, nn], start: x.start || nn.id }; }); setAI(false); }} />}
    </Modal>
  );
}

const fmt = (p?: string | null) => (!p ? "—" : /^\+1\d{10}$/.test(p) ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : p);

function Then({ label, value, ids, onChange, none = "Hang up" }: { label: string; value?: string; ids: { value: string; label: string }[]; onChange: (v: string) => void; none?: string }) {
  return <label className="field"><span>{label}</span><Select value={value ?? ""} onChange={onChange} options={[{ value: "", label: none }, ...ids]} /></label>;
}

function NodeCard({ node, index, ids, voices, audio, brandId, start, onChange, onRemove }: {
  node: FlowNode; index: number; ids: { value: string; label: string }[]; voices: FlowVoice[]; audio: AudioLib; brandId: number; start: boolean;
  onChange: (p: Partial<FlowNode>) => void; onRemove: () => void;
}) {
  const others = ids.filter((x) => x.value !== node.id);
  const list = (v?: string[]) => (v ?? []).join(", ");
  return (
    <div className="panel" style={{ padding: 14, borderLeft: start ? "3px solid var(--accent)" : undefined }}>
      <div className="row" style={{ gap: 8, marginBottom: 10 }}>
        <span className="chip" style={{ cursor: "default" }}>{index + 1}</span>
        <input className="input" style={{ maxWidth: 260, height: 32 }} value={node.name} onChange={(e) => onChange({ name: e.target.value })} />
        <Pill>{typeLabel(node.type)}</Pill>{start && <Pill tone="good">First step</Pill>}
        <span style={{ flex: 1 }} />
        <button className="btn ghost sm" title="Remove step" onClick={onRemove}><Icon name="trash" size={13} /></button>
      </div>
      <div className="stack" style={{ gap: 10 }}>
        {node.type === "say" && <>
          <AudioField label="The caller hears" a={node.prompt} voices={voices} audio={audio} brandId={brandId} onChange={(prompt) => onChange({ prompt })} />
          <Then label="Then" value={node.next} ids={others} onChange={(next) => onChange({ next })} />
        </>}
        {node.type === "menu" && <>
          <AudioField label="Menu prompt" a={node.prompt} voices={voices} audio={audio} brandId={brandId} onChange={(prompt) => onChange({ prompt })} />
          {(node.options ?? []).map((o, j) => (
            <div key={j} className="row" style={{ gap: 8, alignItems: "flex-end" }}>
              <label className="field" style={{ width: 70 }}><span>Key</span><input className="input" maxLength={1} value={o.digit} onChange={(e) => onChange({ options: node.options!.map((x, k) => (k === j ? { ...x, digit: e.target.value.replace(/[^0-9*#]/g, "") } : x)) })} /></label>
              <label className="field" style={{ flex: 1 }}><span>Label</span><input className="input" value={o.label} onChange={(e) => onChange({ options: node.options!.map((x, k) => (k === j ? { ...x, label: e.target.value } : x)) })} /></label>
              <div style={{ flex: 1 }}><Then label="Goes to" value={o.next} ids={others} none="Choose a step" onChange={(v) => onChange({ options: node.options!.map((x, k) => (k === j ? { ...x, next: v } : x)) })} /></div>
              <button className="btn ghost sm" onClick={() => onChange({ options: node.options!.filter((_, k) => k !== j) })}><Icon name="x" size={12} /></button>
            </div>
          ))}
          <div className="row wrap" style={{ gap: 10, alignItems: "flex-end" }}>
            <button className="btn ghost sm" disabled={(node.options?.length ?? 0) >= 12} onClick={() => {
              const used = new Set((node.options ?? []).map((o) => o.digit)); const d = "1234567890*#".split("").find((x) => !used.has(x)) ?? "";
              onChange({ options: [...(node.options ?? []), { digit: d, label: "", next: "" }] });
            }}><Icon name="plus" size={12} />Add a choice</button>
            <label className="field" style={{ width: 150 }}><span>Repeat if nothing pressed</span><Select value={String(node.retries ?? 1)} onChange={(v) => onChange({ retries: Number(v) })} options={[0, 1, 2, 3].map((x) => ({ value: String(x), label: x === 0 ? "Don't repeat" : `${x}×` }))} /></label>
            <div style={{ flex: 1 }}><Then label="Still nothing pressed" value={node.noInput} ids={others} onChange={(noInput) => onChange({ noInput })} /></div>
          </div>
        </>}
        {node.type === "hours" && node.hours && <>
          <div className="row wrap" style={{ gap: 8, alignItems: "flex-end" }}>
            <div className="row" style={{ gap: 4 }}>{DAYS.map((d, k) => (
              <button key={d} className={`chip${node.hours!.days.includes(k) ? " on" : ""}`} onClick={() => onChange({ hours: { ...node.hours!, days: node.hours!.days.includes(k) ? node.hours!.days.filter((x) => x !== k) : [...node.hours!.days, k].sort() } })}>{d}</button>
            ))}</div>
            <label className="field" style={{ width: 110 }}><span>Open</span><input className="input" type="time" value={node.hours.open} onChange={(e) => onChange({ hours: { ...node.hours!, open: e.target.value } })} /></label>
            <label className="field" style={{ width: 110 }}><span>Close</span><input className="input" type="time" value={node.hours.close} onChange={(e) => onChange({ hours: { ...node.hours!, close: e.target.value } })} /></label>
            <label className="field" style={{ width: 210 }}><span>Time zone</span><Select value={node.hours.tz} onChange={(tz) => onChange({ hours: { ...node.hours!, tz } })}
              options={[...new Set([node.hours.tz, ...TZS])].map((z) => ({ value: z, label: z.replace(/_/g, " ") }))} /></label>
          </div>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <Then label="When open" value={node.next} ids={others} none="Choose a step" onChange={(next) => onChange({ next })} />
            <Then label="When closed" value={node.closed} ids={others} none="Choose a step" onChange={(closed) => onChange({ closed })} />
          </div>
        </>}
        {node.type === "forward" && <>
          <div className="grid" style={{ gridTemplateColumns: "2fr 1fr", gap: 10 }}>
            <PhoneList key={list(node.to)} value={node.to ?? []} onChange={(to) => onChange({ to })} />
            <label className="field"><span>Ring for</span><Select value={String(node.timeout ?? 25)} onChange={(v) => onChange({ timeout: Number(v) })} options={[15, 20, 25, 30, 40, 60].map((x) => ({ value: String(x), label: `${x} seconds` }))} /></label>
          </div>
          <Then label="If nobody answers" value={node.noAnswer} ids={others} onChange={(noAnswer) => onChange({ noAnswer })} />
        </>}
        {node.type === "voicemail" && <>
          <AudioField label="Greeting (blank = the standard one)" a={node.prompt} voices={voices} audio={audio} brandId={brandId} onChange={(prompt) => onChange({ prompt })} />
          <Notify key={keyOf(node)} node={node} onChange={onChange} what="the message" />
        </>}
        {node.type === "intake" && <>
          <AudioField label="Introduction" a={node.prompt} voices={voices} audio={audio} brandId={brandId} onChange={(prompt) => onChange({ prompt })} />
          <div className="label">Questions (each answer is recorded after a beep; the caller presses # when done)</div>
          {(node.questions ?? []).map((q, j) => (
            <div key={j} className="panel raised" style={{ padding: 10 }}>
              <div className="row" style={{ gap: 8, alignItems: "flex-end", marginBottom: 6 }}>
                <label className="field" style={{ width: 200 }}><span>Collects</span><input className="input" value={q.field} placeholder="Name" onChange={(e) => onChange({ questions: node.questions!.map((x, k) => (k === j ? { ...x, field: e.target.value } : x)) })} /></label>
                <label className="field" style={{ width: 150 }}><span>Longest answer</span><Select value={String(q.seconds)} onChange={(v) => onChange({ questions: node.questions!.map((x, k) => (k === j ? { ...x, seconds: Number(v) } : x)) })}
                  options={[...new Set([5, 10, 15, 20, 25, 30, 45, 60, 90, 120, q.seconds])].sort((x, y) => x - y).map((x) => ({ value: String(x), label: `${x} seconds` }))} /></label>
                <span style={{ flex: 1 }} />
                <button className="btn ghost sm" disabled={j === 0} title="Move up" onClick={() => { const qs = [...node.questions!]; [qs[j - 1], qs[j]] = [qs[j], qs[j - 1]]; onChange({ questions: qs }); }}>↑</button>
                <button className="btn ghost sm" title="Remove question" onClick={() => onChange({ questions: node.questions!.filter((_, k) => k !== j) })}><Icon name="x" size={12} /></button>
              </div>
              <AudioField label="Question" a={q.prompt} voices={voices} audio={audio} brandId={brandId} onChange={(prompt) => onChange({ questions: node.questions!.map((x, k) => (k === j ? { ...x, prompt } : x)) })} />
            </div>
          ))}
          <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} disabled={(node.questions?.length ?? 0) >= 10}
            onClick={() => onChange({ questions: [...(node.questions ?? []), { field: "", prompt: tts("", node.prompt.voice), seconds: 30 }] })}><Icon name="plus" size={12} />Add a question</button>
          <AudioField label="Closing" a={node.closing} voices={voices} audio={audio} brandId={brandId} onChange={(closing) => onChange({ closing })} />
          <label className="field"><span>Notes for the summary (optional)</span><input className="input" value={node.instructions ?? ""} placeholder="e.g. No heat or a leak is urgent" onChange={(e) => onChange({ instructions: e.target.value })} /></label>
          <Notify key={keyOf(node)} node={node} onChange={onChange} what="the answers" />
          <Then label="After the closing" value={node.next} ids={others} onChange={(next) => onChange({ next })} />
        </>}
        {node.type === "hangup" && <div className="hint">The call ends here.</div>}
      </div>
    </div>
  );
}

function PhoneList({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.map(fmt).join(", "));
  return <label className="field"><span>Ring these phones (together, up to 5, comma-separated)</span>
    <input className="input" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => onChange(text.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean))} placeholder="(510) 555-0100, (510) 555-0177" /></label>;
}

const keyOf = (n: FlowNode) => (n.notifySms ?? []).join() + "|" + (n.notifyEmail ?? []).join();

function Notify({ node, onChange, what }: { node: FlowNode; onChange: (p: Partial<FlowNode>) => void; what: string }) {
  const parse = (v: string) => v.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  // keep what's typed (commas included) while editing; parse on blur
  const [sms, setSms] = useState((node.notifySms ?? []).map(fmt).join(", "));
  const [mail, setMail] = useState((node.notifyEmail ?? []).join(", "));
  return (
    <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
      <label className="field"><span>Text {what} to</span><input className="input" value={sms} placeholder="(510) 555-0100" onChange={(e) => setSms(e.target.value)} onBlur={() => onChange({ notifySms: parse(sms) })} /></label>
      <label className="field"><span>Email {what} to</span><input className="input" value={mail} placeholder="office@yourbusiness.com" onChange={(e) => setMail(e.target.value)} onBlur={() => onChange({ notifyEmail: parse(mail) })} /></label>
    </div>
  );
}

// ---------- audio: spoken text or an uploaded recording ----------

type AudioLib = { list: PhoneAudio[]; reload: () => Promise<void> };
function useAudioLib(brandId: number): AudioLib {
  const [list, setList] = useState<PhoneAudio[]>([]);
  const reload = async () => { try { setList((await api.phoneAudio(brandId)).audio); } catch { /* shown when used */ } };
  useEffect(() => { void reload(); }, [brandId]); // eslint-disable-line react-hooks/exhaustive-deps
  return { list, reload };
}

function AudioField({ label, a, voices, audio, brandId, onChange }: { label: string; a: FlowAudio; voices: FlowVoice[]; audio: AudioLib; brandId: number; onChange: (a: FlowAudio) => void }) {
  const { busy, run } = useAction();
  const file = useRef<HTMLInputElement | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const upload = (f: File) => run("up", async () => { const r = await uploadPhoneAudio(brandId, f); await audio.reload(); onChange({ ...a, mode: "file", mediaId: r.id }); }, "Recording uploaded");
  return (
    <div className="field">
      <span className="row" style={{ gap: 8 }}>{label}
        <span className="row" style={{ gap: 4, marginLeft: "auto" }}>
          <button className={`chip${a.mode !== "file" ? " on" : ""}`} onClick={() => onChange({ ...a, mode: "tts" })}>Text to speech</button>
          <button className={`chip${a.mode === "file" ? " on" : ""}`} onClick={() => onChange({ ...a, mode: "file", mediaId: a.mediaId || audio.list[0]?.id || 0 })}>Recording</button>
        </span>
      </span>
      {a.mode !== "file" ? (
        <div className="row" style={{ gap: 8, alignItems: "flex-start" }}>
          <textarea className="input" style={{ flex: 1, minHeight: 56, fontFamily: "var(--font-sans)" }} value={a.text} maxLength={1500} onChange={(e) => onChange({ ...a, text: e.target.value })} placeholder="What the caller hears…" />
          <div style={{ width: 210 }}><Select value={a.voice || voices[0].id} onChange={(voice) => onChange({ ...a, voice })} options={voices.map((v) => ({ value: v.id, label: v.label }))} /></div>
        </div>
      ) : (
        <div className="row wrap" style={{ gap: 8, alignItems: "center" }}>
          <div style={{ width: 260 }}><Select value={String(a.mediaId || "")} onChange={(v) => { onChange({ ...a, mediaId: Number(v) }); setSrc(null); }}
            options={[{ value: "", label: audio.list.length ? "Pick a recording" : "No recordings yet — upload one" }, ...audio.list.map((x) => ({ value: String(x.id), label: x.name || `Recording ${x.id}` }))]} /></div>
          <button className="btn ghost sm" disabled={!!busy} onClick={() => file.current?.click()}>{busy === "up" ? <Spinner /> : <Icon name="upload" size={13} />}Upload MP3 / WAV</button>
          {a.mediaId > 0 && <button className="btn ghost sm" title="Listen" onClick={() => void run("play", async () => setSrc(await mediaUrl(a.mediaId)))}>{busy === "play" ? <Spinner /> : <Icon name="play" size={13} />}Listen</button>}
          <input ref={file} type="file" accept="audio/mpeg,audio/mp3,audio/wav,.mp3,.wav" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
          {src && <audio controls autoPlay src={src} style={{ height: 32 }} />}
          <span className="hint" style={{ width: "100%" }}>Up to 10 MB. If the recording can't play, nothing is said, so keep a short text below as a backup.</span>
          <input className="input" value={a.text} onChange={(e) => onChange({ ...a, text: e.target.value })} placeholder="Backup words (optional)" />
        </div>
      )}
    </div>
  );
}

// ---------- AI writes the script ----------

function WriteWithAI({ brandId, n, voice, onClose, onFlow, onIntake }: { brandId: number; n: TrackingNumber; voice: string; onClose: () => void; onFlow: (f: CallFlow) => void; onIntake: (q: Partial<FlowNode>) => void }) {
  const { config } = useSession();
  const writers = Object.entries(config?.writers ?? {}).filter(([, on]) => on).map(([k]) => k);
  const [writer, setWriter] = useState(writers.includes("claude") ? "claude" : writers[0] ?? "");
  const [target, setTarget] = useState<"flow" | "intake">("flow");
  const [brief, setBrief] = useState("");
  const { busy, run } = useAction();
  const go = () => run("w", async () => {
    const r = await api.flowScript(brandId, { numberId: n.id, writer, target, brief, voice });
    if (target === "flow") {
      if (!window.confirm("Replace the current steps with the flow the AI wrote? You can edit everything before saving.")) return;
      onFlow(r.result as CallFlow);
    } else onIntake(r.result as FlowNode);
  });
  return (
    <Modal title="Write the call script with AI" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy} onClick={() => void go()}>{busy ? <Spinner /> : <Icon name="sparkle" size={14} />}Write it</button>
    </>}>
      <div className="stack">
        <div className="row" style={{ gap: 6 }}>
          <button className={`chip${target === "flow" ? " on" : ""}`} onClick={() => setTarget("flow")}>Whole call flow</button>
          <button className={`chip${target === "intake" ? " on" : ""}`} onClick={() => setTarget("intake")}>Answering-service questions</button>
        </div>
        <label className="field"><span>Writer</span><Select value={writer} onChange={setWriter} options={writers.length ? writers.map((w) => ({ value: w, label: WRITER_NAME[w] ?? w })) : [{ value: "", label: "Best available" }]} /></label>
        <label className="field"><span>How should calls be handled? (optional)</span>
          <textarea className="input" style={{ minHeight: 110, fontFamily: "var(--font-sans)" }} value={brief} maxLength={3000} onChange={(e) => setBrief(e.target.value)}
            placeholder={target === "flow" ? "e.g. Emergency plumbing dispatch. Press 1 for emergencies (ring the on-call tech), 2 for new estimates (take details). After hours, take details and text them to me." : "e.g. Collect name, callback number, service address, what's wrong, and whether water is leaking now."} /></label>
        <div className="hint">It writes from your brand's details and loads into the builder, where you can change anything before saving. {target === "flow" ? "Business hours start as weekdays 8 to 5; set yours." : ""}</div>
      </div>
    </Modal>
  );
}
