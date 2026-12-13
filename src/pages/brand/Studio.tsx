import { useEffect, useRef, useState, type CSSProperties } from "react";
import { saveFile, api, download, mediaUrl, uploadMedia } from "../../lib/api";
import { useSession } from "../../lib/session";
import { openExternal } from "../../lib/secure";
import { timeAgo } from "../../lib/format";
import type { ContentPlan, ContentPlanSummary, MonthPlanRequest, PlanItem, PlanKind, TopicIdea, BrandBundle, IdeasResult, MediaItem, PlanRequest, Post, PostSettings, PostTarget, PublishConnection, PublishTarget, Scene, BrandSocial } from "../../lib/types";
import { Empty, Modal, Panel, Pill, Select, Spinner, Switch, Progress, usePoll, useAction, useLoad, useToast } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { BrandPhotos } from "./BrandPhotos";
import { Ext } from "./common";
import { modelOptions, modelsFor, writerOptions } from "../../lib/models";

const STATUS: Record<Post["status"], [string, "good" | "warn" | "bad" | undefined]> = {
  draft: ["Draft", undefined], generating: ["Generating", "warn"], ready: ["Ready", "good"], scheduled: ["Scheduled", "warn"],
  publishing: ["Publishing", "warn"], published: ["Published", "good"], partial: ["Partly published", "warn"], failed: ["Failed", "bad"],
};
const DEST: Record<string, string> = { youtube: "YouTube", facebook: "Facebook", instagram: "Instagram", gbp: "Business Profile", tiktok: "TikTok", x: "X" };
const NETWORKS = ["youtube", "facebook", "instagram", "tiktok", "gbp", "x"] as const;
/** Which destinations a post kind can go to. */
const kindAllows = (kind: Post["kind"], t: string) => (kind === "reel" ? t !== "gbp" : kind === "photo" ? t !== "youtube" : t === "gbp");
const routeOf = (routes: Record<string, string> | undefined, t: string) => (t === "x" ? "zernio" : routes?.[t] ?? "direct");
const CTA_LABEL: Record<string, string> = { LEARN_MORE: "Learn more", CALL: "Call now", BOOK: "Book", ORDER: "Order online", SHOP: "Shop", SIGN_UP: "Sign up", NONE: "No button" };
const ENGINE_LABEL: Record<string, string> = { motion: "Claude Motion (animated graphics)", omni: "Gemini Omni Flash", veo: "Veo", meta: "Meta AI (photos in motion)", eden: "AI video" };
const secondsFor = (engine?: string) => (engine === "motion" ? [2, 3, 4, 5, 6, 8, 10, 12, 15, 20] : engine === "veo" ? [4, 6, 8] : engine === "eden" ? [5, 6, 8, 10] : [4, 6, 8, 10]);

function StatusPill({ s }: { s: Post["status"] }) {
  const [l, t] = STATUS[s] ?? [s, undefined];
  return <Pill tone={t} dot>{l}</Pill>;
}

/** Authenticated media preview. */
function MediaView({ id, kind, style }: { id: number; kind: "image" | "video"; style?: CSSProperties }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    setUrl(null);
    mediaUrl(id).then(setUrl).catch(() => setErr(true));
  }, [id]);
  if (err) return <div className="hint">Couldn't load the file.</div>;
  if (!url) return <div className="empty" style={{ minHeight: 120 }}><Spinner /></div>;
  return kind === "video"
    ? <video src={url} controls playsInline style={{ width: "100%", maxHeight: 560, borderRadius: 12, background: "#000", ...style }} />
    : <img src={url} alt="" style={{ width: "100%", borderRadius: 12, objectFit: "cover", ...style }} />;
}

function UploadButton({ brandId, accept, label, onDone }: { brandId: number; accept: string; label: string; onDone: (m: { id: number; kind: string }) => void }) {
  const ref = useRef<HTMLInputElement | null>(null);
  const { busy, run } = useAction();
  return (
    <>
      <input ref={ref} type="file" accept={accept} hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) void run("up", async () => onDone(await uploadMedia(brandId, f)), "Uploaded");
      }} />
      <button className="btn sm" disabled={!!busy} onClick={() => ref.current?.click()}>{busy ? <Spinner /> : <Icon name="upload" size={13} />}{label}</button>
    </>
  );
}

/** "claude:claude-sonnet-5-5" → "Claude · claude-sonnet-5-5". */
function writerName(w: string) {
  const [eng, model] = [w.split(":")[0], w.split(":").slice(1).join(":")];
  const name = eng === "claude" ? "Claude" : eng === "gemini" ? "Gemini" : eng === "ai" ? "AI" : eng;
  return model ? `${name} · ${model}` : name;
}

/** The video model the reel will use: the picked one, or the engine's first (default) one. */
function videoName(st: { videoModels?: { id: string; engine: string; label: string }[] }, engine: string, picked?: string) {
  const list = (st.videoModels ?? []).filter((m) => m.engine === engine);
  const m = list.find((x) => x.id === picked) ?? list[0];
  return m?.label ?? ENGINE_LABEL[engine] ?? engine;
}

// ---------- image creator ----------

const ASPECTS = [{ value: "1:1", label: "Square 1:1" }, { value: "4:5", label: "Portrait 4:5" }, { value: "9:16", label: "Story 9:16" }, { value: "4:3", label: "Landscape 4:3" }, { value: "16:9", label: "Wide 16:9" }];

function ImageCreator({ brandId, brandName, onPost, onMade, embedded }: { brandId: number; brandName: string; onPost?: (p: Post) => void; onMade?: () => void; embedded?: boolean }) {
  const media = useLoad(() => api.media(brandId), [brandId]);
  const { busy, run } = useAction();
  const [prompt, setPrompt] = useState("");
  const [aspect, setAspect] = useState("1:1");
  const [count, setCount] = useState(2);
  const [model, setModel] = useState("");
  const { config } = useSession();
  const models = config?.studio?.imageModels ?? [];
  const [open, setOpen] = useState<number | null>(null);
  const mine = (media.data ?? []).filter((m) => m.kind === "image" && m.meta?.creator);
  const [picked, setPicked] = useState<number[]>([]);
  const writers = Object.entries(config?.writers ?? {}).filter(([, on]) => on).map(([k]) => k);
  // Turn images into a photo post: the writer drafts the caption and hashtags from the image description.
  const post = (ids: number[]) => run("post", async () => {
    const first = mine.find((m) => m.id === ids[0]);
    const about = String(first?.meta?.prompt ?? "").trim();
    let p: Post;
    try {
      if (!about || writers.length === 0) throw new Error("no writer");
      p = await api.planPost(brandId, { kind: "photo", topic: about.slice(0, 400), writer: "" });
    } catch {
      p = await api.createPost(brandId, "photo");
    }
    p = await api.updatePost(brandId, p.id, { mediaId: ids[0], settings: { ...(p.settings ?? ({} as PostSettings)), photos: ids.slice(1) } });
    setPicked([]);
    onPost?.(p);
  }, "Photo post ready — pick where to publish");
  const create = () => run("img", async () => {
    await api.createImages(brandId, { prompt, aspect, count, model });
    await media.reload();
    onMade?.();
  }, (count > 1 ? `${count} images made` : "Image made"));
  const saveImage = async (id: number, mime: string) => {
    const blob = await (await fetch(await mediaUrl(id))).blob();
    await saveFile(blob, `${brandName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${id}.${mime.includes("jpeg") ? "jpg" : mime.includes("webp") ? "webp" : "png"}`);
  };
  const inner = (
      <div className="stack">
        <label className="field"><span>Describe the image</span>
          <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 80 }} value={prompt} maxLength={3000} onChange={(e) => setPrompt(e.target.value)}
            placeholder="A friendly plumber in a navy uniform fixing a modern kitchen sink, bright natural light, photorealistic" />
        </label>
        <div className="row wrap" style={{ gap: 10, alignItems: "end" }}>
          <label className="field" style={{ width: 180 }}><span>Shape</span><Select value={aspect} onChange={setAspect} options={ASPECTS} /></label>
          {modelOptions(models).length > 0 && <label className="field" style={{ width: 220 }}><span>Model</span><Select value={model || models[0].id} onChange={setModel} options={modelOptions(models)} /></label>}
          <label className="field" style={{ width: 120 }}><span>How many</span><Select value={String(count)} onChange={(v) => setCount(Number(v))} options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }))} /></label>
          <button className="btn primary" disabled={!prompt.trim() || busy === "img"} onClick={() => void create()}>{busy === "img" ? <><Spinner /> Making…</> : <><Icon name="image" size={14} />Create</>}</button>
          <span className="hint">Images are saved to this brand's media and count toward your monthly images. Avoid real logos and people's faces.</span>
        </div>
        {onPost && picked.length > 0 && (
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn primary sm" disabled={!!busy} onClick={() => void post(picked)}>{busy === "post" ? <Spinner /> : <Icon name="send" size={13} />}Post {picked.length} photo{picked.length === 1 ? "" : "s"} together</button>
            <button className="btn ghost sm" onClick={() => setPicked([])}>Clear</button>
            <span className="hint">In the order you ticked them · up to 10 · a carousel on Instagram, a multi-photo post on Facebook</span>
          </div>
        )}
        {mine.length > 0 && (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 10 }}>
            {mine.map((m) => (
              <div key={m.id} className="card" style={{ padding: 6 }}>
                <div className="click" style={{ position: "relative" }} onClick={() => setOpen(m.id)}>
                  <MediaView id={m.id} kind="image" style={{ aspectRatio: String(m.meta?.aspect ?? "1:1").replace(":", "/"), borderRadius: 8 }} />
                  {onPost && <input type="checkbox" title="Select for a multi-photo post" aria-label="Select image" checked={picked.includes(m.id)} style={{ position: "absolute", top: 8, left: 8, width: 18, height: 18 }}
                    onClick={(e) => e.stopPropagation()} onChange={(e) => setPicked((xs) => e.target.checked ? (xs.length < 10 ? [...xs, m.id] : xs) : xs.filter((x) => x !== m.id))} />}
                </div>
                <div className="hint truncate" title={String(m.meta?.prompt ?? "")} style={{ margin: "4px 2px" }}>{String(m.meta?.prompt ?? "")}</div>
                <div className="row" style={{ gap: 4 }}>
                  {onPost && <button className="btn ghost sm" disabled={!!busy} title="Make a photo post for Facebook, Instagram, TikTok or Business Profile" onClick={() => void post([m.id])}>{busy === "post" ? <Spinner /> : <Icon name="send" size={13} />}Post this</button>}
                  <button className="btn ghost sm" title="Download" aria-label="Download image" onClick={() => void saveImage(m.id, m.mime)}><Icon name="download" size={13} />{onPost ? "" : "Download"}</button>
                  <button className="btn ghost sm" style={{ marginLeft: "auto" }} disabled={!!busy} aria-label="Delete image"
                    onClick={() => { if (window.confirm("Delete this image?")) void run("del", async () => { await api.deleteMedia(brandId, m.id); await media.reload(); }, "Deleted"); }}><Icon name="trash" size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
        {open && <Modal wide title="Image" onClose={() => setOpen(null)} footer={<button className="btn" onClick={() => setOpen(null)}>Close</button>}><MediaView id={open} kind="image" style={{ objectFit: "contain", maxHeight: "70vh" }} /></Modal>}
      </div>
  );
  return embedded ? <div className="stack"><b>Image creator</b>{inner}</div> : <Panel title="Image creator">{inner}</Panel>;
}

// ---------- publishing accounts (also shown in Settings) ----------

export function PublishingAccounts({ compact, onChange }: { compact?: boolean; onChange?: () => void }) {
  const { can, config } = useSession();
  const st = config?.studio;
  const { data, reload } = useLoad(() => api.publishConnections().catch(() => null));
  const { busy, run } = useAction();
  const [waiting, setWaiting] = useState(false);
  usePoll(waiting, async () => { await reload(); onChange?.(); }, 4000);
  useEffect(() => { if (!waiting) return; const t = setTimeout(() => setWaiting(false), 180_000); return () => clearTimeout(t); }, [waiting]);
  if (!st || !data) return null;
  const direct = (t: string) => routeOf(st.socialRoutes, t) === "direct";
  const showGoogle = direct("youtube") || direct("gbp"), showMeta = direct("facebook") || direct("instagram"), showTikTok = direct("tiktok");
  if (!showGoogle && !showMeta && !showTikTok && data.connections.length === 0) return null;
  const connect = (p: "google" | "meta" | "tiktok") => run("c" + p, async () => { const r = await api.publishConnect(p); await openExternal(r.url); setWaiting(true); });
  const body = (
    <div className="stack">
      {!compact && <p className="muted" style={{ margin: 0 }}>Accounts AuthorityForge can publish to. One Google sign-in covers YouTube channels and Business Profile locations; Facebook sign-in covers your Pages and the Instagram professional accounts linked to them; TikTok sign-in covers one TikTok account.</p>}
      {data.connections.length > 0 && (
        <div className="list">
          {data.connections.map((c) => (
            <div key={c.id} className="list-item" style={{ alignItems: "flex-start" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{c.platform === "google" ? "Google" : c.platform === "tiktok" ? "TikTok" : "Facebook"} · {c.name}</b>
                <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
                  {(c.targets ?? []).map((t) => <span key={t.type + t.id} className="chip">{DEST[t.type]}: {t.name}{t.detail ? ` · ${t.detail}` : ""}</span>)}
                  {(c.targets ?? []).length === 0 && <span className="hint">Nothing to post to yet.</span>}
                </div>
                {c.last_error && <div className="hint" style={{ color: "var(--warn)", marginTop: 6 }}>{c.last_error}</div>}
              </div>
              <div className="row">
                <button className="btn ghost sm" title="Refresh channels, pages and locations" disabled={!!busy} onClick={() => run("r" + c.id, async () => { await api.refreshConnection(c.id); await reload(); onChange?.(); }, "Refreshed")}>
                  {busy === "r" + c.id ? <Spinner /> : <Icon name="refresh" size={13} />}
                </button>
                <button className="btn ghost sm" title="Disconnect" disabled={!!busy} onClick={() => { if (window.confirm(`Disconnect ${c.name}? Scheduled posts to it will fail.`)) void run("d" + c.id, async () => { await api.deleteConnection(c.id); await reload(); onChange?.(); }, "Disconnected"); }}><Icon name="trash" size={13} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {can("publish_content") && (
        <div className="row wrap">
          {showGoogle && <button className="btn" disabled={!data.google || !!busy} title={data.google ? "" : "Google sign-in isn't set up on the server yet"} onClick={() => connect("google")}><Icon name="video" size={14} />Connect YouTube &amp; Business Profile</button>}
          {showMeta && <button className="btn" disabled={!data.meta || !!busy} title={data.meta ? "" : "Facebook sign-in isn't set up on the server yet"} onClick={() => connect("meta")}><Icon name="share" size={14} />Connect Facebook &amp; Instagram</button>}
          {showTikTok && <button className="btn" disabled={!data.tiktok || !!busy} title={data.tiktok ? "" : "TikTok sign-in isn't set up on the server yet"} onClick={() => connect("tiktok")}><Icon name="video" size={14} />Connect TikTok</button>}
          {waiting && <span className="hint"><Spinner /> Finish signing in in your browser…</span>}
        </div>
      )}
    </div>
  );
  return compact ? body : <Panel title="Publishing accounts">{body}</Panel>;
}

// ---------- this brand's own social accounts ----------

export function BrandAccounts({ brandId, data, reload, compact }: { brandId: number; data: BrandSocial | null; reload: (fresh?: boolean) => Promise<void>; compact?: boolean }) {
  const { can } = useSession();
  const { busy, run } = useAction();
  const [waiting, setWaiting] = useState(false);
  usePoll(waiting, async () => { await reload(true); }, 5000);
  useEffect(() => { if (!waiting) return; const t = setTimeout(() => setWaiting(false), 180_000); return () => clearTimeout(t); }, [waiting]);
  if (!data?.enabled) return null;
  const nets = NETWORKS.filter((n) => routeOf(data.routes, n) === "zernio");
  if (nets.length === 0) return null;
  const connect = (n: string) => run("c" + n, async () => { const r = await api.socialConnect(brandId, n); await openExternal(r.url); setWaiting(true); });
  const body = (
    <div className="stack">
      {!compact && <p className="muted" style={{ margin: 0 }}>The accounts this brand posts to. Each brand connects its own — sign in with the business's account, and pick the page or location when asked.</p>}
      {data.error && <div className="callout warn"><Icon name="alert" />{data.error}</div>}
      {data.accounts.length > 0 && (
        <div className="row wrap" style={{ gap: 6 }}>
          {data.accounts.map((a) => (
            <span key={a.type + a.id} className="chip" style={{ gap: 6 }}>{DEST[a.type]}: {a.name}
              {can("publish_content") && <button className="btn ghost sm" style={{ padding: "0 4px", height: 20 }} title="Disconnect" disabled={!!busy}
                onClick={() => { if (window.confirm(`Disconnect ${DEST[a.type]} (${a.name}) from this brand? Scheduled posts to it will fail.`)) void run("d" + a.id, async () => { await api.socialDisconnect(brandId, a.id); await reload(true); }, "Disconnected"); }}><Icon name="x" size={11} /></button>}
            </span>
          ))}
        </div>
      )}
      {can("publish_content") && (
        <div className="row wrap" style={{ gap: 6 }}>
          {nets.map((n) => (
            <button key={n} className="btn sm" disabled={!!busy} onClick={() => connect(n)}>{busy === "c" + n ? <Spinner /> : <Icon name="plus" size={13} />}{DEST[n]}</button>
          ))}
          <button className="btn ghost sm" title="Refresh" disabled={!!busy} onClick={() => run("rf", () => reload(true))}><Icon name="refresh" size={13} /></button>
          {waiting && <span className="hint"><Spinner /> Finish signing in in your browser — it shows up here when done.</span>}
        </div>
      )}
    </div>
  );
  return compact ? body : <Panel title="This brand's accounts">{body}</Panel>;
}

// ---------- topic ideas (People also ask) ----------

function TopicIdeas({ brandId, defaultLocation, keywords, onPick }: { brandId: number; defaultLocation: string; keywords: string[]; onPick: (topic: string, keyword: string) => void }) {
  const [kw, setKw] = useState(keywords.slice(0, 3).join(", "));
  const [loc, setLoc] = useState(defaultLocation);
  const [res, setRes] = useState<IdeasResult | null>(null);
  const { busy, run } = useAction();
  useEffect(() => { if (!kw && keywords.length) setKw(keywords.slice(0, 3).join(", ")); }, [keywords]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups: { kind: TopicIdea["kind"]; label: string; hint: string }[] = [
    { kind: "paa", label: "People also ask", hint: "questions Google shows for your searches" },
    { kind: "faq", label: "FAQs", hint: "questions people search on Google and ask AI" },
    { kind: "top", label: "Top Google searches", hint: "most-searched related terms, monthly searches" },
    { kind: "related", label: "Related searches", hint: "what people search next" },
  ];
  const chip = (i: TopicIdea) => (
    <button key={i.kind + i.text} className="chip" title={`From ${i.query.includes(" ") && !i.query.startsWith("questions") && i.query !== "Google searches" ? `“${i.query}”` : i.query} — click to make a reel about it`} onClick={() => onPick(i.text, i.kind === "top" ? i.text : i.query)}>
      {i.text}{i.volume ? <span className="faint" style={{ marginLeft: 6 }}>{i.volume >= 1000 ? `${(i.volume / 1000).toFixed(i.volume >= 10000 ? 0 : 1)}k` : i.volume}</span> : null}
    </button>
  );
  return (
    <div className="card" style={{ padding: 12 }}>
      <div className="row between wrap" style={{ marginBottom: 8 }}>
        <b>Find a topic people are searching for</b>
        <span className="hint">People also ask, FAQs and top Google searches for your keywords, searched from your area. Click one to use it — questions become answer-style reels.</span>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "2fr 1fr auto", gap: 10, alignItems: "end" }}>
        <label className="field"><span>Keywords (comma separated, up to 6)</span>
          <input className="input" value={kw} onChange={(e) => setKw(e.target.value)} placeholder="water heater repair, drain cleaning" />
        </label>
        <label className="field"><span>Search from</span>
          <input className="input" value={loc} onChange={(e) => setLoc(e.target.value)} placeholder="Oakland, CA" />
        </label>
        <button className="btn" style={{ marginBottom: 2 }} disabled={!!busy} onClick={() => run("ideas", async () => setRes(await api.postIdeas(brandId, kw.split(",").map((x) => x.trim()).filter(Boolean), loc)))}>
          {busy ? <Spinner /> : <Icon name="search" size={13} />}Find topics
        </button>
      </div>
      {busy && <div style={{ marginTop: 10 }}><Progress active /></div>}
      {res && (
        <div className="stack" style={{ marginTop: 10 }}>
          {res.ideas.length === 0 && <div className="hint">No ideas came back for these searches. Try broader keywords.</div>}
          {groups.map((g) => {
            const xs = res.ideas.filter((i) => i.kind === g.kind);
            if (!xs.length) return null;
            return <div key={g.kind}><div className="label" style={{ marginBottom: 6 }}>{g.label} <span className="faint" style={{ textTransform: "none", letterSpacing: 0 }}>· {g.hint}{g.kind === "paa" ? ` · ${res.location}` : ""}</span></div>
              <div className="row wrap" style={{ gap: 6 }}>{xs.slice(0, 40).map(chip)}</div></div>;
          })}
          {res.failed > 0 && <div className="hint">{res.failed} search{res.failed === 1 ? "" : "es"} failed.</div>}
        </div>
      )}
    </div>
  );
}

// ---------- create ----------

function CreatePanel({ brandId, brandName, defaultLocation, onCreated, onKind }: { brandId: number; brandName: string; defaultLocation: string; onCreated: (p: Post) => void; onKind?: (k: Post["kind"]) => void }) {
  const { config } = useSession();
  const st = config!.studio!;
  const writers = Object.entries(config?.writers ?? {}).filter(([, on]) => on).map(([k]) => k);
  const engines = Object.entries(st.videoEngines).filter(([, on]) => on).map(([k]) => k);
  const kw = useLoad(() => api.visibility(brandId).catch(() => null), [brandId]);
  const { busy, run } = useAction();
  const toast = useToast();
  const [f, setF] = useState<PlanRequest>({ kind: "reel", topic: "", keyword: "", location: defaultLocation, writer: "", scenes: 3, seconds: 8, engine: engines[0] ?? "", style: "", tone: "", offer: "", postType: "STANDARD", cta: "LEARN_MORE", image: st.images });
  const set = <K extends keyof PlanRequest>(k: K, v: PlanRequest[K]) => setF((x) => ({ ...x, [k]: v }));
  const reel = f.kind === "reel";
  const photo = f.kind === "photo";
  useEffect(() => { onKind?.(f.kind); }, [f.kind]); // eslint-disable-line react-hooks/exhaustive-deps
  // photo posts: photos to make with the post, and photos picked from the library
  const [phAspect, setPhAspect] = useState("1:1");
  const [phCount, setPhCount] = useState(st.images ? 1 : 0);
  const [picked, setPicked] = useState<number[]>([]);
  const lib = useLoad(() => (photo ? api.media(brandId) : Promise.resolve([] as MediaItem[])), [brandId, photo]);
  const libImages = (lib.data ?? []).filter((m) => m.kind === "image");
  const writePhotoPost = async () => {
    let p = await api.planPost(brandId, f);
    let made: number[] = [];
    if (phCount > 0 && st.images) {
      const prompt = (p.script?.imagePrompt || f.topic || f.keyword || "").trim();
      if (prompt) {
        try { made = (await api.createImages(brandId, { prompt, aspect: phAspect, count: phCount, model: f.imageModel })).images.map((m) => m.id); }
        catch (e) { toast(`The post was written, but the photos couldn't be made: ${(e as Error).message || "try again"}. Add photos in the post below.`, "bad"); }
      }
    }
    const all = [...made, ...picked.filter((id) => !made.includes(id))].slice(0, 10);
    if (all.length) p = await api.updatePost(brandId, p.id, { mediaId: all[0], settings: { ...(p.settings ?? ({} as PostSettings)), photos: all.slice(1) } });
    setPicked([]);
    void lib.reload();
    onCreated(p);
  };
  const [showIdeas, setShowIdeas] = useState(false);
  const trackedKw = (kw.data?.queries ?? []).filter((q) => q.kind === "serp").map((q) => q.text);
  const maxScenes = st.joinScenes ? 6 : 1;
  return (
    <Panel title="Create">
      <div className="stack">
        <div className="row between wrap">
          <div className="segmented">
            <button className={reel ? "on" : ""} onClick={() => set("kind", "reel")}><Icon name="video" size={13} /> Reel / Short</button>
            <button className={photo ? "on" : ""} onClick={() => set("kind", "photo")}><Icon name="image" size={13} /> Photo post</button>
            <button className={f.kind === "gbp" ? "on" : ""} onClick={() => set("kind", "gbp")}><Icon name="pin" size={13} /> Business Profile post</button>
          </div>
          <span className="hint">
            {st.limits.clipsLimit > 0 && `Video clips this month: ${st.limits.clips} / ${st.limits.clipsLimit}`}
            {st.limits.imagesLimit > 0 && ` · Photos: ${st.limits.images} / ${st.limits.imagesLimit}`}
          </span>
        </div>
        {writers.length === 0 && <div className="callout warn"><Icon name="alert" />The writer isn't connected yet (Claude or Gemini API key).</div>}
        {config?.webSearch && (
          <div>
            <button className="btn ghost sm" style={{ marginLeft: -8 }} onClick={() => setShowIdeas((v) => !v)}>
              <Icon name="search" size={13} />{showIdeas ? "Hide topic ideas" : "Need a topic? People also ask, FAQs & top Google searches"}
            </button>
            {showIdeas && <div style={{ marginTop: 8 }}><TopicIdeas brandId={brandId} defaultLocation={defaultLocation} keywords={trackedKw}
              onPick={(t, q) => setF((x) => ({ ...x, topic: t, keyword: x.keyword || q }))} /></div>}
          </div>
        )}
        {reel && engines.includes("motion") && (
          <div className="row wrap" style={{ gap: 6 }}>
            <span className="label">Claude Motion reels</span>
            {[["Coming soon teaser", "Coming soon teaser — show the business in action and build hype for the launch"], ["Grand opening", "Grand opening announcement"], ["Service spotlight", "Spotlight on our most popular service"], ["Why choose us", "Why locals choose us — what makes this business different"]].map(([l, t]) => (
              <button key={l} className="chip" onClick={() => setF((x) => ({ ...x, kind: "reel", engine: "motion", topic: t, seconds: secondsFor("motion").includes(x.seconds ?? 0) ? x.seconds : 4, style: x.style || "bold, modern, high-contrast, energetic" }))}>{l}</button>
            ))}
          </div>
        )}
        {reel && engines.length === 0 && <div className="callout warn"><Icon name="alert" />Video generation isn't connected yet. You can still write the script and upload your own video.</div>}
        <div className="grid" style={{ gridTemplateColumns: "1.6fr 1fr 1fr", gap: 10 }}>
          <label className="field"><span>What's it about?</span>
            <input className="input" value={f.topic} onChange={(e) => set("topic", e.target.value)} placeholder={reel ? (f.engine === "motion" ? "Coming soon — we're launching in Oakland" : "3 signs your water heater is failing") : photo ? "Before & after: a new water heater install" : "Same-day drain cleaning this week"} />
          </label>
          <label className="field"><span>Keyword (optional)</span>
            <input className="input" list="studio-kw" value={f.keyword} onChange={(e) => set("keyword", e.target.value)} placeholder="water heater repair" />
            <datalist id="studio-kw">{(kw.data?.queries ?? []).filter((q) => q.kind === "serp").map((q) => <option key={q.id} value={q.text} />)}</datalist>
          </label>
          <label className="field"><span>Location (optional)</span>
            <input className="input" value={f.location} onChange={(e) => set("location", e.target.value)} placeholder="Oakland, CA" />
          </label>
        </div>
        {reel ? (
          <div className="grid" style={{ gridTemplateColumns: "0.7fr 0.7fr 1fr 1.6fr", gap: 10 }}>
            <label className="field"><span>Scenes</span>
              <Select value={String(f.scenes)} onChange={(v) => set("scenes", Number(v))} options={Array.from({ length: maxScenes }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />
            </label>
            <label className="field"><span>Seconds each</span>
              <Select value={String(f.seconds)} onChange={(v) => set("seconds", Number(v))} options={secondsFor(f.engine).map((n) => ({ value: String(n), label: `${n}s` }))} />
            </label>
            <label className="field"><span>Video engine</span>
              <Select value={f.engine ?? ""} onChange={(v) => setF((x) => ({ ...x, engine: v, videoModel: "", seconds: secondsFor(v).includes(x.seconds ?? 0) ? x.seconds : v === "motion" ? 4 : 8 }))} options={engines.length ? engines.map((e) => ({ value: e, label: ENGINE_LABEL[e] ?? e })) : [{ value: "", label: "Not connected" }]} />
            </label>
            {modelOptions(modelsFor(st.videoModels, f.engine)).length > 0 && (
              <label className="field"><span>Video model</span>
                <Select value={f.videoModel || modelsFor(st.videoModels, f.engine)[0].id} onChange={(v) => set("videoModel", v)} options={modelOptions(modelsFor(st.videoModels, f.engine))} />
              </label>
            )}
            <label className="field"><span>Look &amp; feel (optional)</span>
              <input className="input" value={f.style} onChange={(e) => set("style", e.target.value)} placeholder="bright, handheld, real job sites" />
            </label>
            {f.engine !== "motion" && <label className="row" style={{ gap: 8, gridColumn: "1 / -1" }}><Switch on={!f.noPhotos} onChange={(v) => set("noPhotos", !v)} />
              <span className="hint">Use our brand photos (logo, van, shop, team, before &amp; after) where they fit the story — add them under <b>Brand photos</b> below</span></label>}
          </div>
        ) : photo ? (
          <div className="grid" style={{ gridTemplateColumns: st.images ? `0.8fr 0.7fr ${modelOptions(st.imageModels ?? []).length > 0 ? "1fr " : ""}1.4fr` : "1fr", gap: 10 }}>
            {st.images && <label className="field"><span>Photos to make</span>
              <Select value={String(phCount)} onChange={(v) => setPhCount(Number(v))} options={[0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: n === 0 ? "None (use picked)" : String(n) }))} />
            </label>}
            {st.images && <label className="field"><span>Shape</span><Select value={phAspect} onChange={setPhAspect} options={ASPECTS} /></label>}
            {st.images && modelOptions(st.imageModels ?? []).length > 0 && (
              <label className="field"><span>Photo model</span>
                <Select value={f.imageModel || st.imageModels![0].id} onChange={(v) => set("imageModel", v)} options={modelOptions(st.imageModels ?? [])} />
              </label>
            )}
            {!st.images && <div className="hint">Photo generation isn't connected — pick or upload photos below instead.</div>}
            <label className="field"><span>Look &amp; feel (optional)</span>
              <input className="input" value={f.style} onChange={(e) => set("style", e.target.value)} placeholder="bright, natural light, real job sites" />
            </label>
          </div>
        ) : (
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 1.4fr auto", gap: 10, alignItems: "end" }}>
            <label className="field"><span>Post type</span>
              <Select value={f.postType ?? "STANDARD"} onChange={(v) => set("postType", v)} options={[{ value: "STANDARD", label: "Update" }, { value: "OFFER", label: "Offer" }, { value: "EVENT", label: "Event" }]} />
            </label>
            <label className="field"><span>Button</span>
              <Select value={f.cta ?? "LEARN_MORE"} onChange={(v) => set("cta", v)} options={st.ctas.map((c) => ({ value: c, label: CTA_LABEL[c] ?? c }))} />
            </label>
            <label className="field"><span>Button link (optional)</span>
              <input className="input" value={f.ctaUrl ?? ""} onChange={(e) => set("ctaUrl", e.target.value)} placeholder="defaults to the website" />
            </label>
            {st.images && <div className="row" style={{ gap: 8, paddingBottom: 10 }}><Switch on={!!f.image} onChange={(v) => set("image", v)} label="Plan a photo" /><span>Plan a photo</span></div>}
            {st.images && f.image && modelOptions(st.imageModels ?? []).length > 0 && (
              <label className="field"><span>Photo model</span>
                <Select value={f.imageModel || st.imageModels![0].id} onChange={(v) => set("imageModel", v)} options={modelOptions(st.imageModels ?? [])} />
              </label>
            )}
          </div>
        )}
        <div className="grid" style={{ gridTemplateColumns: "1.6fr 1fr 1fr", gap: 10 }}>
          <label className="field"><span>{reel || photo ? "Offer or details to mention (optional)" : f.postType === "STANDARD" ? "Details to include (optional)" : f.postType === "OFFER" ? "Offer details" : "Event details"}</span>
            <input className="input" value={f.offer} onChange={(e) => set("offer", e.target.value)} placeholder={f.postType === "OFFER" ? "$50 off drain cleaning through Dec 31" : "e.g. we now serve Alameda"} />
          </label>
          <label className="field"><span>Tone (optional)</span>
            <input className="input" value={f.tone} onChange={(e) => set("tone", e.target.value)} placeholder="friendly, upbeat" />
          </label>
          <label className="field"><span>Writer</span>
            <Select value={f.writer ?? ""} onChange={(v) => set("writer", v)} options={writerOptions(config)} />
          </label>
        </div>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="hint">{reel && f.engine === "motion" ? "The writer plans each scene's headline and motion; then Claude designs the animation (kinetic text, shapes, your logo) and it's rendered to a phone-size MP4 — usually under a minute." : reel ? "The writer scripts each scene (what the camera sees, the voiceover and on-screen text) from the brand's real details. You can edit everything before making the video." : photo ? "The writer drafts the caption, hashtags and a photo idea. Make the photo, or pick up to 10 from the library, then post to Facebook, Instagram, TikTok and Business Profile." : "Written from the brand's real details. Anything the writer can't know is left as [ADD: …]."}</span>
          <div className="row">
            <button className="btn" disabled={!!busy} onClick={() => run("blank", async () => onCreated(await api.createPost(brandId, f.kind)))}>Start blank</button>
            <button className="btn primary" disabled={!!busy || writers.length === 0 || !(f.topic.trim() || f.keyword?.trim())}
              onClick={() => run("plan", async () => (photo ? writePhotoPost() : onCreated(await api.planPost(brandId, f))), reel ? "Script ready" : photo ? "Photo post ready — pick where to publish" : "Post written")}>
              {busy === "plan" ? <><Spinner /> {photo && phCount > 0 ? "Writing & making photos…" : "Writing…"}</> : <><Icon name="sparkle" size={14} />{reel ? "Write the script" : photo ? (phCount > 0 ? `Write the post & make ${phCount === 1 ? "the photo" : `${phCount} photos`}` : "Write the post") : "Write the post"}</>}
            </button>
          </div>
        </div>
        {photo && (
          <div className="stack" style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}>
            <div className="row between wrap">
              <b>Photos for this post {picked.length > 0 && <span className="faint">· {picked.length} picked{phCount > 0 && st.images ? ` + ${phCount} to make` : ""}</span>}</b>
              <div className="row" style={{ gap: 6 }}>
                {picked.length > 0 && <button className="btn ghost sm" onClick={() => setPicked([])}>Clear</button>}
                <UploadButton brandId={brandId} accept="image/jpeg,image/png,image/webp" label="Upload photo" onDone={(m) => { void lib.reload(); setPicked((xs) => (xs.length < 10 ? [...xs, m.id] : xs)); }} />
              </div>
            </div>
            <div className="hint">Tick photos from the library to include (up to 10, in the order you pick). They go in after any photos made with the post. One photo posts as a photo; several post as a carousel on Instagram and a multi-photo post on Facebook.</div>
            {libImages.length === 0 ? <div className="hint">No photos in the library yet — make some below or upload one.</div> : (
              <div className="row wrap" style={{ gap: 6 }}>
                {libImages.slice(0, 40).map((m) => {
                  const at = picked.indexOf(m.id);
                  return (
                    <button key={m.id} className="btn ghost" title={at >= 0 ? `Photo ${at + 1} — click to remove` : "Add to the post"} style={{ padding: 2, width: 68, height: 68, position: "relative", outline: at >= 0 ? "2px solid var(--accent)" : undefined }}
                      disabled={at < 0 && picked.length >= 10} onClick={() => setPicked((xs) => (at >= 0 ? xs.filter((x) => x !== m.id) : [...xs, m.id]))}>
                      <MediaView id={m.id} kind="image" style={{ width: 62, height: 62, borderRadius: 8 }} />
                      {at >= 0 && <span className="chip" style={{ position: "absolute", top: 2, left: 2, padding: "0 5px", fontSize: 11 }}>{at + 1}</span>}
                    </button>
                  );
                })}
              </div>
            )}
            {st.images && <ImageCreator embedded brandId={brandId} brandName={brandName} onMade={() => void lib.reload()} />}
          </div>
        )}
      </div>
    </Panel>
  );
}

// ---------- editor ----------

function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function Editor({ brandId, post, setPost, conns, social, reloadSocial, reloadList, reloadConns }: {
  brandId: number; post: Post; setPost: (p: Post) => void; conns: PublishConnection[]; social: BrandSocial | null; reloadSocial: (fresh?: boolean) => Promise<void>;
  reloadList: () => Promise<void>; reloadConns: () => void;
}) {
  const { can, config } = useSession();
  const st = config!.studio!;
  const { busy, run } = useAction();
  const engines = Object.entries(st.videoEngines).filter(([, on]) => on).map(([k]) => k);
  const reel = post.kind === "reel";
  const photo = post.kind === "photo";
  const gbp = post.kind === "gbp";
  const [title, setTitle] = useState(post.title);
  const [caption, setCaption] = useState(post.caption);
  const [tags, setTags] = useState(post.hashtags);
  const [style, setStyle] = useState(post.script?.style ?? "");
  const [scenes, setScenes] = useState<Scene[]>(post.script?.scenes ?? []);
  const [imgPrompt, setImgPrompt] = useState(post.script?.imagePrompt ?? "");
  const [set, setSet] = useState<PostSettings>(post.settings ?? ({} as PostSettings));
  const [sel, setSel] = useState<Record<string, PostTarget>>(() => Object.fromEntries((post.targets ?? []).map((t) => [t.type + ":" + t.id, t])));
  const [when, setWhen] = useState("");
  const media = useLoad(() => api.media(brandId).catch(() => [] as MediaItem[]), [brandId]);

  // reset local state when another post is opened or the server changed it
  const key = `${post.id}:${post.updated_at}`;
  const lastKey = useRef(key);
  useEffect(() => {
    if (lastKey.current.split(":")[0] !== String(post.id) || !dirtyRef.current) {
      setTitle(post.title); setCaption(post.caption); setTags(post.hashtags);
      setStyle(post.script?.style ?? ""); setScenes(post.script?.scenes ?? []); setImgPrompt(post.script?.imagePrompt ?? "");
      setSet(post.settings ?? ({} as PostSettings));
      if (lastKey.current.split(":")[0] !== String(post.id)) setSel(Object.fromEntries((post.targets ?? []).map((t) => [t.type + ":" + t.id, t])));
    }
    lastKey.current = key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const script = { style, scenes, imagePrompt: imgPrompt, motion: post.script?.motion };
  const motion = reel && (set.engine || engines[0]) === "motion";
  const dirty = title !== post.title || caption !== post.caption || tags !== post.hashtags || JSON.stringify({ style, scenes, imagePrompt: imgPrompt }) !== JSON.stringify({ style: post.script?.style ?? "", scenes: post.script?.scenes ?? [], imagePrompt: post.script?.imagePrompt ?? "" })
    || JSON.stringify(set) !== JSON.stringify(post.settings ?? {});
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const busyPost = post.status === "generating" || post.status === "publishing";
  const canEdit = can("create_content") && !busyPost;

  async function save(): Promise<Post> {
    const p = await api.updatePost(brandId, post.id, { title, caption, hashtags: tags, script, settings: set });
    setPost(p);
    void reloadList();
    return p;
  }
  const S = <K extends keyof PostSettings>(k: K, v: PostSettings[K]) => setSet((x) => ({ ...x, [k]: v }));
  const scene = (i: number, k: keyof Scene, v: string | number) => setScenes((xs) => xs.map((s, j) => (j === i ? { ...s, [k]: v } : s)));

  const routes = social?.routes ?? st.socialRoutes;
  const allTargets: (PublishTarget & { conn: number; via?: "zernio" })[] = [
    ...conns.flatMap((c) => (c.targets ?? []).filter((t) => routeOf(routes, t.type) === "direct").map((t) => ({ ...t, conn: c.id }))),
    ...(social?.enabled ? social.accounts.filter((t) => routeOf(routes, t.type) === "zernio").map((t) => ({ ...t, conn: 0, via: "zernio" as const })) : []),
  ];
  const usable = allTargets.filter((t) => kindAllows(post.kind, t.type));
  const chosen = Object.values(sel).filter((t) => usable.some((u) => u.type === t.type && u.id === t.id));
  const needsPublicLink = chosen.some((t) => t.type === "instagram" || (photo && t.type === "tiktok")) || (!reel && post.media_id);
  const images = (media.data ?? []).filter((m) => m.kind === "image");
  const photoIds = post.media_id ? [post.media_id, ...(post.settings?.photos ?? []).filter((x) => x !== post.media_id)] : [];
  const setPhotos = (ids: number[]) => run("ph", async () => {
    if (dirtyRef.current) await save();
    setPost(await api.updatePost(brandId, post.id, { mediaId: ids[0] ?? null, settings: { ...set, photos: ids.slice(1) } }));
  });
  const togglePhoto = (id: number) => {
    if (photoIds.includes(id)) void setPhotos(photoIds.filter((x) => x !== id));
    else if (photoIds.length < 10) void setPhotos([...photoIds, id]);
  };
  const capLen = [...caption].length;

  return (
    <div className="stack">
      <div className="row between wrap">
        <div className="row wrap" style={{ gap: 6 }}>
          <StatusPill s={post.status} />
          <span className="chip">{reel ? "Reel / Short" : photo ? "Photo post" : "Business Profile post"}</span>
          {post.writer && <span className="chip" title="The AI that wrote the title, caption and scenes">Script: {writerName(post.writer)}</span>}
          {reel && !motion && engines.length > 0 && <span className="chip" title="The model that will make the video clips">Video: {videoName(st, set.engine || engines[0], set.videoModel)}</span>}
          {reel && motion && <span className="chip">Video: {ENGINE_LABEL.motion}</span>}
          {post.scheduled_at && post.status === "scheduled" && <span className="chip"><Icon name="calendar" size={12} /> {new Date(post.scheduled_at).toLocaleString()}</span>}
        </div>
        <div className="row">
          {(dirty || busy === "save") && <button className="btn primary sm" disabled={!canEdit || !!busy} onClick={() => run("save", save, "Saved")}>{busy === "save" ? <Spinner /> : "Save"}</button>}
          <button className="btn ghost sm" title="Delete" disabled={busyPost || !!busy || !can("create_content")} onClick={() => { if (window.confirm("Delete this post? Published copies stay where they are.")) void run("del", async () => { await api.deletePost(brandId, post.id); await reloadList(); }, "Deleted"); }}><Icon name="trash" size={13} /></button>
        </div>
      </div>
      {busyPost && <div className="stack" style={{ gap: 6 }}><Progress active /><div className="hint"><Spinner /> {post.progress || (post.status === "generating" ? "Generating…" : "Publishing…")} {post.status === "generating" && reel ? (motion ? "— usually under a minute." : "— each scene takes about 1–3 minutes.") : ""}</div></div>}
      {post.error && <div className="callout bad"><Icon name="alert" /><div style={{ flex: 1 }}>{post.error}</div></div>}

      <div className="grid" style={{ gridTemplateColumns: reel ? "minmax(0,1.5fr) minmax(0,1fr)" : "minmax(0,1.5fr) minmax(0,1fr)", gap: 16, alignItems: "start" }}>
        <div className="stack">
          <label className="field"><span>{reel ? "Title (YouTube)" : photo ? "Title (TikTok photo title, max 90)" : "Title (internal; event / offer title)"}</span>
            <input className="input" value={title} disabled={!canEdit} maxLength={reel ? 100 : photo ? 90 : 200} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="field"><span>{reel ? "Caption (Facebook, Instagram, TikTok, YouTube description)" : photo ? "Caption (Facebook, Instagram, TikTok, Business Profile)" : `Post text · ${capLen} / 1,500`}</span>
            <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: reel ? 110 : photo ? 150 : 200, borderColor: gbp && capLen > 1500 ? "var(--bad)" : undefined }} value={caption} disabled={!canEdit} onChange={(e) => setCaption(e.target.value)} />
          </label>
          {(reel || photo) && (
            <label className="field"><span>Hashtags</span>
              <input className="input" value={tags} disabled={!canEdit} onChange={(e) => setTags(e.target.value)} placeholder="#plumber #oakland" />
            </label>
          )}

          {reel ? (
            <>
              <label className="field"><span>Look &amp; feel (shared by every scene)</span>
                <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 60 }} value={style} disabled={!canEdit} onChange={(e) => setStyle(e.target.value)} />
              </label>
              {scenes.map((s, i) => (
                <div key={i} className="card" style={{ padding: 12 }}>
                  <div className="row between" style={{ marginBottom: 8 }}>
                    <b>Scene {i + 1}</b>
                    <div className="row">
                      <Select value={String(s.seconds || set.seconds || 8)} onChange={(v) => scene(i, "seconds", Number(v))} style={{ width: 80 }}
                        options={secondsFor(set.engine || engines[0]).map((n) => ({ value: String(n), label: `${n}s` }))} />
                      <button className="btn ghost sm" disabled={!canEdit || i === 0} title="Move up" onClick={() => setScenes((xs) => { const c = [...xs]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; })}>↑</button>
                      <button className="btn ghost sm" disabled={!canEdit || scenes.length <= 1} title="Remove scene" onClick={() => setScenes((xs) => xs.filter((_, j) => j !== i))}><Icon name="x" size={13} /></button>
                    </div>
                  </div>
                  <label className="field"><span>{motion ? "Motion direction (what animates and how)" : "What the camera sees"}</span>
                    <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 70 }} value={s.prompt} disabled={!canEdit} onChange={(e) => scene(i, "prompt", e.target.value)} placeholder={motion ? "Big headline slides up, yellow bar wipes across, logo fades in" : "A plumber kneels under a kitchen sink, warm morning light, slow push-in"} />
                  </label>
                  <div className="grid" style={{ gridTemplateColumns: "1.5fr 1fr", gap: 10 }}>
                    <label className="field"><span>{motion ? "Supporting line" : "Voiceover"}</span>
                      <input className="input" value={s.narration} disabled={!canEdit} onChange={(e) => scene(i, "narration", e.target.value)} />
                    </label>
                    <label className="field"><span>{motion ? "Headline" : "On-screen text"}</span>
                      <input className="input" value={s.onScreen} disabled={!canEdit} maxLength={60} onChange={(e) => scene(i, "onScreen", e.target.value)} />
                    </label>
                  </div>
                </div>
              ))}
              <button className="btn sm" style={{ alignSelf: "flex-start" }} disabled={!canEdit || scenes.length >= (st.joinScenes ? 8 : 1)} onClick={() => setScenes((xs) => [...xs, { prompt: "", narration: "", onScreen: "", seconds: set.seconds || 8 }])}><Icon name="plus" size={13} />Add scene</button>
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label className="field"><span>Engine</span>
                  <Select value={set.engine || engines[0] || ""} onChange={(v) => { S("engine", v); S("videoModel", ""); }} options={engines.length ? engines.map((e) => ({ value: e, label: ENGINE_LABEL[e] ?? e })) : [{ value: "", label: "Not connected" }]} />
                </label>
                {modelOptions(modelsFor(st.videoModels, set.engine || engines[0])).length > 0 && (
                  <label className="field"><span>Video model</span>
                    <Select value={set.videoModel || modelsFor(st.videoModels, set.engine || engines[0])[0].id} onChange={(v) => S("videoModel", v)} options={modelOptions(modelsFor(st.videoModels, set.engine || engines[0]))} />
                  </label>
                )}
                {st.keyframes && st.keyframes !== "off" && modelOptions(st.imageModels ?? []).length > 0 && (
                  <label className="field"><span>Keyframe image model</span>
                    <Select value={set.imageModel || st.imageModels![0].id} onChange={(v) => S("imageModel", v)} options={modelOptions(st.imageModels ?? [])} />
                  </label>
                )}
                <label className="field"><span>Shape</span>
                  <Select value={set.aspect || "9:16"} onChange={(v) => S("aspect", v)} options={[{ value: "9:16", label: "Vertical 9:16" }, { value: "16:9", label: "Wide 16:9" }]} />
                </label>
                <label className="field"><span>Quality</span>
                  <Select value={set.resolution || "720p"} onChange={(v) => S("resolution", v)} options={[{ value: "720p", label: "720p" }, { value: "1080p", label: "1080p" }]} />
                </label>
                <label className="field"><span>YouTube visibility</span>
                  <Select value={set.privacy || "public"} onChange={(v) => S("privacy", v)} options={[{ value: "public", label: "Public" }, { value: "unlisted", label: "Unlisted" }, { value: "private", label: "Private" }]} />
                </label>
              </div>
              {motion ? (post.script?.motion ? <div className="row" style={{ gap: 8 }}><Switch on={!!set.keepDesign} onChange={(v) => S("keepDesign", v)} label="Keep design" /><span>Keep Claude's current design when re-rendering (off = a fresh design from your scenes)</span></div> : null)
                : <div className="stack" style={{ gap: 8 }}>
                    <div className="row" style={{ gap: 8 }}><Switch on={!!set.overlay} onChange={(v) => S("overlay", v)} label="On-screen text" /><span>Burn the on-screen text into the video</span></div>
                    <div className="row" style={{ gap: 8 }}><Switch on={!set.noPhotos} onChange={(v) => S("noPhotos", !v)} label="Your photos" /><span>Use your brand photos in the scenes the script picked them for</span></div>
                    <div className="row" style={{ gap: 8 }}><Switch on={!set.noLogo} onChange={(v) => S("noLogo", !v)} label="Logo" /><span>Your logo in the corner (from Brand photos → Logo)</span></div>
                    <div className="row" style={{ gap: 8 }}><Switch on={!set.noEndCard} onChange={(v) => S("noEndCard", !v)} label="End card" /><span>Close with your logo, name, phone and website</span></div>
                  </div>}
            </>
          ) : photo ? (
            <>
              <label className="field"><span>Photo idea (for a generated photo)</span>
                <input className="input" value={imgPrompt} disabled={!canEdit} onChange={(e) => setImgPrompt(e.target.value)} placeholder="a finished water heater install in a clean garage, natural light" />
              </label>
              {modelOptions(st.imageModels ?? []).length > 0 && (
                <label className="field"><span>Photo model</span>
                  <Select value={set.imageModel || st.imageModels![0].id} onChange={(v) => S("imageModel", v)} options={modelOptions(st.imageModels ?? [])} />
                </label>
              )}
            </>
          ) : (
            <>
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 1.4fr", gap: 10 }}>
                <label className="field"><span>Post type</span>
                  <Select value={set.topic || "STANDARD"} onChange={(v) => S("topic", v)} options={[{ value: "STANDARD", label: "Update" }, { value: "OFFER", label: "Offer" }, { value: "EVENT", label: "Event" }]} />
                </label>
                <label className="field"><span>Button</span>
                  <Select value={set.cta || "LEARN_MORE"} onChange={(v) => S("cta", v)} options={st.ctas.map((c) => ({ value: c, label: CTA_LABEL[c] ?? c }))} />
                </label>
                <label className="field"><span>Button link</span>
                  <input className="input" value={set.ctaUrl ?? ""} disabled={set.cta === "CALL" || set.cta === "NONE"} onChange={(e) => S("ctaUrl", e.target.value)} placeholder="https://…" />
                </label>
              </div>
              {(set.topic === "EVENT" || set.topic === "OFFER") && (
                <div className="grid" style={{ gridTemplateColumns: "1.4fr 1fr 1fr", gap: 10 }}>
                  <label className="field"><span>{set.topic === "OFFER" ? "Offer title" : "Event title"}</span>
                    <input className="input" maxLength={58} value={set.eventTitle ?? ""} onChange={(e) => S("eventTitle", e.target.value)} />
                  </label>
                  <label className="field"><span>Starts</span><input className="input" type="date" value={set.eventStart ?? ""} onChange={(e) => S("eventStart", e.target.value)} /></label>
                  <label className="field"><span>Ends</span><input className="input" type="date" value={set.eventEnd ?? ""} onChange={(e) => S("eventEnd", e.target.value)} /></label>
                </div>
              )}
              {set.topic === "OFFER" && (
                <div className="grid" style={{ gridTemplateColumns: "0.8fr 1.2fr 1.2fr", gap: 10 }}>
                  <label className="field"><span>Coupon code</span><input className="input" value={set.coupon ?? ""} onChange={(e) => S("coupon", e.target.value)} /></label>
                  <label className="field"><span>Redeem online link</span><input className="input" value={set.offerLink ?? ""} onChange={(e) => S("offerLink", e.target.value)} /></label>
                  <label className="field"><span>Terms</span><input className="input" value={set.terms ?? ""} onChange={(e) => S("terms", e.target.value)} /></label>
                </div>
              )}
              <label className="field"><span>Photo idea (for a generated photo)</span>
                <input className="input" value={imgPrompt} disabled={!canEdit} onChange={(e) => setImgPrompt(e.target.value)} placeholder="a technician clearing a kitchen drain, natural light" />
              </label>
              {modelOptions(st.imageModels ?? []).length > 0 && (
                <label className="field"><span>Photo model</span>
                  <Select value={set.imageModel || st.imageModels![0].id} onChange={(v) => S("imageModel", v)} options={modelOptions(st.imageModels ?? [])} />
                </label>
              )}
            </>
          )}
        </div>

        {/* right column: media + publishing */}
        <div className="stack">
          <div className="card" style={{ padding: 12 }}>
            <div className="row between" style={{ marginBottom: 8 }}>
              <b>{reel ? "Video" : photo ? `Photos${photoIds.length ? ` · ${photoIds.length} / 10` : ""}` : "Photo"}</b>
              {post.media_id && <div className="row" style={{ gap: 4 }}>
                <button className="btn ghost sm" disabled={!!busy} onClick={() => run("dl", () => download(`/v1/media/${post.media_id}`, `${(title || (reel ? "reel" : "photo")).replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "media"}.${reel ? "mp4" : "jpg"}`), "Downloading")}><Icon name="download" size={13} />Download</button>
                <button className="btn ghost sm" disabled={!canEdit} onClick={() => photo ? void setPhotos(photoIds.slice(1)) : run("rm", async () => setPost(await api.updatePost(brandId, post.id, { mediaId: null })))}>{photo && photoIds.length > 1 ? "Remove first" : "Remove"}</button>
              </div>}
            </div>
            {post.media_id ? <MediaView id={post.media_id} kind={reel ? "video" : "image"} style={reel && set.aspect !== "16:9" ? { aspectRatio: "9 / 16", objectFit: "contain" } : undefined} />
              : <div className="empty" style={{ minHeight: 140 }}><Icon name={reel ? "video" : "image"} size={28} /><div className="hint">{reel ? "No video yet" : photo ? "No photo yet" : "No photo (optional)"}</div></div>}
            {photo && images.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div className="hint" style={{ marginBottom: 6 }}>Pick up to 10 from the library — they post in this order (Facebook and Instagram show them as a carousel).</div>
                <div className="row wrap" style={{ gap: 6 }}>
                  {images.slice(0, 30).map((m) => {
                    const at = photoIds.indexOf(m.id);
                    return (
                      <button key={m.id} className="btn ghost" title={at >= 0 ? `Photo ${at + 1} — click to remove` : "Add to the post"} style={{ padding: 2, width: 60, height: 60, position: "relative", outline: at >= 0 ? "2px solid var(--accent)" : undefined }}
                        disabled={!canEdit || !!busy || (at < 0 && photoIds.length >= 10)} onClick={() => togglePhoto(m.id)}>
                        <MediaView id={m.id} kind="image" style={{ width: 54, height: 54, borderRadius: 8 }} />
                        {at >= 0 && <span className="chip" style={{ position: "absolute", top: 2, left: 2, padding: "0 5px", fontSize: 11 }}>{at + 1}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="row wrap" style={{ marginTop: 10 }}>
              {reel ? (
                <button className="btn primary sm" disabled={!canEdit || !!busy || engines.length === 0 || scenes.length === 0 || scenes.some((s) => !s.prompt.trim())}
                  onClick={() => run("gen", async () => { if (dirtyRef.current) await save(); setPost(await api.generatePost(brandId, post.id, set.engine || undefined)); }, "Making the video")}>
                  {busy === "gen" ? <Spinner /> : <Icon name={motion ? "sparkle" : "play"} size={13} />}{motion ? (post.media_id ? "Make again with Claude Motion" : "Create Claude Motion reel") : post.media_id ? "Make again" : "Make the video"}
                </button>
              ) : st.images && (
                <button className="btn primary sm" disabled={!canEdit || !!busy || !imgPrompt.trim()}
                  onClick={() => run("gen", async () => { if (dirtyRef.current) await save(); setPost(await api.generatePost(brandId, post.id)); }, "Making the photo")}>
                  {busy === "gen" ? <Spinner /> : <Icon name="sparkle" size={13} />}Generate photo
                </button>
              )}
              {canEdit && <UploadButton brandId={brandId} accept={reel ? "video/mp4,video/quicktime" : "image/jpeg,image/png,image/webp"} label={reel ? "Upload video" : "Upload photo"}
                onDone={(m) => void run("att", async () => { if (photo && photoIds.length > 0) { await media.reload(); togglePhoto(m.id); return; } setPost(await api.updatePost(brandId, post.id, { mediaId: m.id })); await media.reload(); })} />}
            </div>
            {reel && engines.length > 0 && <div className="hint" style={{ marginTop: 8 }}>{scenes.length} scene{scenes.length === 1 ? "" : "s"} · about {scenes.reduce((a, s) => a + (s.seconds || set.seconds || (motion ? 4 : 8)), 0)}s · {motion ? "Claude designs the animation and the server renders it — doesn't use your video clips." : (set.engine || engines[0]) === "eden" ? `the whole script goes to the video model as one prompt and comes back as one video — uses 1 of your monthly clips${st.keyframes && st.keyframes !== "off" ? " and 1 image (an opening still)" : ""}.` : `uses ${scenes.length} of your monthly clips${st.keyframes === "every" ? ` and ${scenes.length} images (a still is made for each scene, then animated)` : st.keyframes === "first" ? " and 1 image (a still is made for the first scene, then animated)" : ""}.`}</div>}
          </div>

          {reel && (
            <div className="card" style={{ padding: 12 }}>
              <b>{motion ? "Logo or photo (optional)" : "First frame (optional)"}</b>
              <div className="hint" style={{ margin: "4px 0 8px" }}>{motion ? "Claude puts it in the animation — first scene and end card. PNG or JPG works best (a transparent PNG logo looks great)." : "Start scene 1 from a real photo — your van, storefront or team."}</div>
              <div className="row wrap" style={{ gap: 8 }}>
                {images.slice(0, 8).map((m) => (
                  <button key={m.id} className="btn ghost" style={{ padding: 2, width: 64, height: 64, outline: post.image_id === m.id ? "2px solid var(--accent)" : undefined }} disabled={!canEdit}
                    onClick={() => run("img", async () => setPost(await api.updatePost(brandId, post.id, { imageId: post.image_id === m.id ? null : m.id })))}>
                    <MediaView id={m.id} kind="image" style={{ width: 58, height: 58, borderRadius: 8 }} />
                  </button>
                ))}
                {canEdit && <UploadButton brandId={brandId} accept="image/jpeg,image/png,image/webp" label="Photo" onDone={(m) => void run("img", async () => { setPost(await api.updatePost(brandId, post.id, { imageId: m.id })); await media.reload(); })} />}
              </div>
            </div>
          )}

          <div className="card" style={{ padding: 12 }}>
            <b>Publish</b>
            {usable.length === 0 ? (
              <div className="stack" style={{ marginTop: 8 }}>
                <div className="hint">{reel ? "Connect YouTube, TikTok, Facebook, Instagram or X to publish." : photo ? "Connect Facebook, Instagram, TikTok, X or a Business Profile to publish." : "Connect the Business Profile location to publish."}</div>
                <BrandAccounts compact brandId={brandId} data={social} reload={reloadSocial} />
                <PublishingAccounts compact onChange={reloadConns} />
              </div>
            ) : (
              <div className="stack" style={{ marginTop: 8 }}>
                {usable.map((t) => {
                  const k = t.type + ":" + t.id;
                  const r = post.results?.[k];
                  return (
                    <label key={k} className="row" style={{ gap: 8, alignItems: "flex-start", cursor: "pointer" }}>
                      <input type="checkbox" checked={!!sel[k]} disabled={busyPost || !can("publish_content")} onChange={(e) => setSel((x) => { const c = { ...x }; if (e.target.checked) c[k] = { conn: t.conn, type: t.type, id: t.id, name: t.name, page: t.page, ...(t.via ? { via: t.via } : {}) }; else delete c[k]; return c; })} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div>{DEST[t.type]} · {t.name}{t.detail ? <span className="faint"> · {t.detail}</span> : null}</div>
                        {r && (r.status === "published"
                          ? <div className="hint" style={{ color: "var(--good)" }}><Icon name="check" size={12} /> Published {timeAgo(r.at)}{r.url ? <> · <Ext url={r.url} max={40} /></> : null}{r.note ? <div style={{ color: "var(--warn)" }}>{r.note}</div> : null}</div>
                          : <div className="hint" style={{ color: "var(--bad)" }}>{r.error}</div>)}
                      </div>
                    </label>
                  );
                })}
                {needsPublicLink && !st.publicMedia && <div className="callout warn"><Icon name="alert" />The server's public address isn't set, so Instagram and Business Profile can't fetch the file.</div>}
                {chosen.some((t) => t.type === "tiktok") && (
                  <label className="field"><span>TikTok visibility</span>
                    <Select value={set.tiktokPrivacy || "PUBLIC_TO_EVERYONE"} onChange={(v) => S("tiktokPrivacy", v)} options={[{ value: "PUBLIC_TO_EVERYONE", label: "Everyone" }, { value: "MUTUAL_FOLLOW_FRIENDS", label: "Friends" }, { value: "FOLLOWER_OF_CREATOR", label: "Followers" }, { value: "SELF_ONLY", label: "Only me" }]} />
                  </label>
                )}
                {reel && !post.media_id && <div className="hint">Make or upload the video first.</div>}
                {photo && !post.media_id && <div className="hint">Make, upload or pick a photo first.</div>}
                {gbp && capLen > 1500 && <div className="hint" style={{ color: "var(--bad)" }}>Business Profile posts are limited to 1,500 characters.</div>}
                {can("publish_content") && (
                  <div className="row wrap" style={{ gap: 8 }}>
                    <input className="input" type="datetime-local" style={{ width: 210 }} value={when} min={toLocalInput(new Date())} onChange={(e) => setWhen(e.target.value)} disabled={busyPost} />
                    {post.status === "scheduled" ? (
                      <button className="btn sm" disabled={!!busy} onClick={() => run("uns", async () => setPost(await api.unschedulePost(brandId, post.id)), "Unscheduled")}>Cancel schedule</button>
                    ) : null}
                    <button className="btn primary sm" disabled={busyPost || !!busy || chosen.length === 0 || ((reel || photo) && !post.media_id) || (gbp && (capLen === 0 || capLen > 1500))}
                      onClick={() => run("pub", async () => {
                        if (dirtyRef.current) await save();
                        const at = when ? new Date(when).toISOString() : undefined;
                        setPost(await api.publishPost(brandId, post.id, chosen, at));
                        if (at) setWhen("");
                        void reloadList();
                      }, when ? "Scheduled" : "Publishing")}>
                      {busy === "pub" ? <Spinner /> : <Icon name={when ? "calendar" : "send"} size={13} />}{when ? "Schedule" : "Publish now"}
                    </button>
                  </div>
                )}
                {reel && <div className="hint">Marked as AI-generated on YouTube. Instagram reels need an Instagram professional account linked to a Facebook Page.</div>}
                {photo && <div className="hint">Instagram needs a professional account linked to a Facebook Page. Business Profile shows the first photo and the caption (no hashtags needed there).</div>}
              </div>
            )}
          </div>
          {post.error === "" && dirty && <div className="hint">Unsaved changes are saved automatically when you make the video or publish.</div>}
        </div>
      </div>
    </div>
  );
}

// ---------- tab ----------

// ---------- month plan ----------

const PLAN_KIND: Record<PlanKind, { label: string; icon: "image" | "pin" | "video" | "file"; one: string }> = {
  photo: { label: "Photo posts", icon: "image", one: "Photo post" },
  gbp: { label: "Business Profile posts", icon: "pin", one: "Business Profile post" },
  reel: { label: "Reels", icon: "video", one: "Reel" },
  blog: { label: "Blog articles", icon: "file", one: "Blog article" },
};
const ITEM_STATUS: Record<PlanItem["status"], [string, "good" | "warn" | "bad" | undefined]> = {
  planned: ["Planned", undefined], writing: ["Writing", "warn"], written: ["To review", undefined], failed: ["Needs a rewrite", "bad"],
  skipped: ["Skipped", undefined], approved: ["Approved", "good"], making: ["Making media", "warn"], scheduled: ["Scheduled", "good"],
};
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function MonthPlan({ brandId, conns, social, onOpenPost }: { brandId: number; conns: PublishConnection[]; social: BrandSocial | null; onOpenPost: (id: number) => void }) {
  const { config, can } = useSession();
  const st = config!.studio!;
  const { busy, run } = useAction();
  const engines = Object.entries(st.videoEngines).filter(([, on]) => on).map(([k]) => k).filter((e) => e !== "motion");
  const plans = useLoad(() => api.contentPlans(brandId).then((r) => r.plans).catch(() => [] as ContentPlanSummary[]), [brandId]);
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<ContentPlan | null>(null);
  const [item, setItem] = useState<number | null>(null);
  const tomorrow = new Date(Date.now() + 86400000);
  const [f, setF] = useState<MonthPlanRequest>({ start: ymd(tomorrow), days: 28, mix: { photo: 3, gbp: 2, reel: 1, blog: 1 }, time: "10:00", tzOffset: 0, writer: "", focus: "", offer: "", engine: engines[0] ?? "" });
  const [dest, setDest] = useState<Partial<Record<PlanKind, Record<string, PostTarget>>>>({});

  const busyPlan = !!plan && (plan.status === "writing" || plan.items.some((i) => i.status === "approved" && i.kind !== "blog" || i.status === "making" || i.status === "writing"));
  usePoll(busyPlan, async () => { if (plan) setPlan(await api.contentPlan(brandId, plan.id)); }, 4000);
  useEffect(() => { if (plan && plan.status !== "writing") void plans.reload(); }, [plan?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const routes = social?.routes ?? st.socialRoutes;
  const allTargets: (PublishTarget & { conn: number; via?: "zernio" })[] = [
    ...conns.flatMap((c) => (c.targets ?? []).filter((t) => routeOf(routes, t.type) === "direct").map((t) => ({ ...t, conn: c.id }))),
    ...(social?.enabled ? social.accounts.filter((t) => routeOf(routes, t.type) === "zernio").map((t) => ({ ...t, conn: 0, via: "zernio" as const })) : []),
  ];
  const perWeek = f.mix.photo + f.mix.gbp + f.mix.reel + f.mix.blog;
  const total = Math.round(perWeek * f.days / 7);

  const kindsIn = plan ? (["photo", "gbp", "reel", "blog"] as PlanKind[]).filter((k) => plan.items.some((i) => i.kind === k)) : [];
  const toApprove = plan ? plan.items.filter((i) => i.status === "written") : [];
  const missingDest = kindsIn.filter((k) => k !== "blog" && toApprove.some((i) => i.kind === k) && Object.keys(dest[k] ?? {}).length === 0);
  const approve = (ids?: number[]) => run("approve", async () => {
    const targets: Partial<Record<PlanKind, PostTarget[]>> = {};
    for (const k of kindsIn) if (k !== "blog") targets[k] = Object.values(dest[k] ?? {});
    const p = await api.approveContentPlan(brandId, plan!.id, { items: ids, targets });
    setPlan(p);
    return p.approved ?? 0;
  }, (n) => `Approved ${n}. Photos and videos are being made, then each goes out on its day.`);

  // calendar weeks (Mon..Sun) covering the plan
  const weeks: Date[][] = [];
  if (plan) {
    const s0 = new Date(plan.start_date.slice(0, 10) + "T00:00:00");
    const first = new Date(s0); first.setDate(s0.getDate() - ((s0.getDay() + 6) % 7));
    const end = new Date(s0); end.setDate(s0.getDate() + plan.days - 1);
    for (let d = new Date(first); d <= end;) {
      const w: Date[] = [];
      for (let i = 0; i < 7; i++) { w.push(new Date(d)); d.setDate(d.getDate() + 1); }
      weeks.push(w);
    }
  }
  const inPlan = (d: Date) => { if (!plan) return false; const s0 = new Date(plan.start_date.slice(0, 10) + "T00:00:00"); const diff = Math.round((d.getTime() - s0.getTime()) / 86400000); return diff >= 0 && diff < plan.days; };
  const onDay = (d: Date) => (plan?.items ?? []).filter((i) => ymd(new Date(i.planned_for)) === ymd(d));
  const cur = plan?.items.find((i) => i.id === item) ?? null;
  const mixSel = (k: PlanKind) => (
    <label className="field" key={k}><span>{PLAN_KIND[k].label} / week</span>
      <Select value={String(f.mix[k])} onChange={(v) => setF((x) => ({ ...x, mix: { ...x.mix, [k]: Number(v) } }))} options={[0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: String(n), label: String(n) }))} />
    </label>
  );

  return (
    <Panel title="Month plan" action={<button className="btn ghost sm" onClick={() => setOpen((v) => !v)}>{open ? "Hide" : plans.data?.length ? `Show (${plans.data.length})` : "Plan a month"}</button>}>
      {!open ? <p className="muted" style={{ margin: 0 }}>Write a month of photo posts, Business Profile posts, reels and blog articles in one go. You review everything on a calendar; nothing posts until you approve it.</p> : (
        <div className="stack">
          {(plans.data ?? []).length > 0 && (
            <div className="row wrap" style={{ gap: 6 }}>
              <button className={`chip${!plan ? " on" : ""}`} onClick={() => { setPlan(null); setItem(null); }}><Icon name="plus" size={12} /> New plan</button>
              {(plans.data ?? []).map((p) => (
                <button key={p.id} className={`chip${plan?.id === p.id ? " on" : ""}`} onClick={() => void run("open", async () => { setPlan(await api.contentPlan(brandId, p.id)); setItem(null); })}>
                  {new Date(p.start_date.slice(0, 10) + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {p.days} days · {p.status === "writing" ? "writing…" : `${p.scheduled}/${p.items} scheduled`}
                </button>
              ))}
            </div>
          )}

          {!plan ? (
            can("create_content") ? (
              <div className="stack">
                <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 0.8fr 1.2fr", gap: 10 }}>
                  <label className="field"><span>First day</span><input className="input" type="date" value={f.start} onChange={(e) => setF((x) => ({ ...x, start: e.target.value }))} /></label>
                  <label className="field"><span>Length</span>
                    <Select value={String(f.days)} onChange={(v) => setF((x) => ({ ...x, days: Number(v) }))} options={[[7, "1 week"], [14, "2 weeks"], [28, "4 weeks"], [31, "A month (31 days)"], [35, "5 weeks"]].map(([v, l]) => ({ value: String(v), label: String(l) }))} />
                  </label>
                  <label className="field"><span>Post time</span><input className="input" type="time" value={f.time} onChange={(e) => setF((x) => ({ ...x, time: e.target.value }))} /></label>
                  <label className="field"><span>Writer</span><Select value={f.writer ?? ""} onChange={(v) => setF((x) => ({ ...x, writer: v }))} options={writerOptions(config)} /></label>
                </div>
                <div className="grid" style={{ gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>{(["photo", "gbp", "reel", "blog"] as PlanKind[]).map(mixSel)}</div>
                <div className="grid" style={{ gridTemplateColumns: f.mix.reel > 0 && engines.length > 0 ? "1.4fr 1fr 1fr" : "1.4fr 1fr", gap: 10 }}>
                  <label className="field"><span>Focus (optional)</span><input className="input" value={f.focus} onChange={(e) => setF((x) => ({ ...x, focus: e.target.value }))} placeholder="Water heaters and drain cleaning; winter prep" /></label>
                  <label className="field"><span>Promotion to mention (optional)</span><input className="input" value={f.offer} onChange={(e) => setF((x) => ({ ...x, offer: e.target.value }))} placeholder="$50 off any water heater install" /></label>
                  {f.mix.reel > 0 && engines.length > 0 && <label className="field"><span>Reel video engine</span>
                    <Select value={f.engine ?? ""} onChange={(v) => setF((x) => ({ ...x, engine: v, videoModel: "" }))} options={engines.map((e) => ({ value: e, label: ENGINE_LABEL[e] ?? e }))} />
                  </label>}
                </div>
                <div className="row between wrap">
                  <span className="hint">About {total} items. Topics use this brand's tracked keywords. Photos and videos are only made after you approve, and count toward this month's allowance{st.limits.clipsLimit > 0 ? ` (video clips: ${st.limits.clips} / ${st.limits.clipsLimit})` : ""}.</span>
                  <button className="btn primary" style={{ marginLeft: "auto" }} disabled={!!busy || total === 0} onClick={() => void run("make", async () => {
                    const p = await api.createContentPlan(brandId, { ...f, tzOffset: -new Date(f.start + "T12:00:00").getTimezoneOffset() });
                    setPlan(p); setItem(null); void plans.reload();
                  })}>{busy === "make" ? <Spinner /> : <Icon name="calendar" size={14} />}Write the plan</button>
                </div>
              </div>
            ) : <div className="callout"><Icon name="alert" />Your plan can view posts but not create them.</div>
          ) : (
            <div className="stack">
              {plan.status === "writing" && <div className="stack" style={{ gap: 6 }}><Progress active /><div className="hint"><Spinner /> {plan.progress || "Writing…"} — this takes a few minutes; you can leave this page.</div></div>}
              {plan.status === "failed" && <div className="callout warn"><Icon name="alert" />{plan.error || "The plan couldn't be written."}</div>}
              <div className="row wrap" style={{ gap: 6 }}>
                {kindsIn.map((k) => <span key={k} className="chip"><Icon name={PLAN_KIND[k].icon} size={12} /> {plan.items.filter((i) => i.kind === k).length} {PLAN_KIND[k].label.toLowerCase()}</span>)}
                <span className="chip">{plan.items.filter((i) => i.status === "scheduled").length} scheduled</span>
              </div>
              <div className="plan-cal">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="plan-dow">{d}</div>)}
                {weeks.flat().map((d) => (
                  <div key={ymd(d)} className={`plan-day${inPlan(d) ? "" : " out"}`}>
                    <div className="plan-date">{d.getDate() === 1 || ymd(d) === plan.start_date.slice(0, 10) ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : d.getDate()}</div>
                    {onDay(d).map((i) => (
                      <button key={i.id} className={`plan-item k-${i.kind} s-${i.status}${item === i.id ? " on" : ""}`} onClick={() => setItem(i.id)} title={i.topic}>
                        <Icon name={PLAN_KIND[i.kind].icon} size={11} />
                        <span>{i.post_title || i.draft_title || i.topic || "…"}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>

              {cur && <PlanItemCard brandId={brandId} plan={plan} it={cur} setPlan={setPlan} onOpenPost={onOpenPost} onClose={() => setItem(null)} />}

              {plan.status !== "writing" && toApprove.length > 0 && can("publish_content") && (
                <div className="stack" style={{ borderTop: "1px solid var(--border)", paddingTop: 12 }}>
                  <b>Where each kind goes</b>
                  {kindsIn.filter((k) => k !== "blog").map((k) => {
                    const usable = allTargets.filter((t) => kindAllows(k as Post["kind"], t.type));
                    return (
                      <div key={k} className="row wrap" style={{ gap: 6 }}>
                        <span className="label" style={{ minWidth: 170 }}><Icon name={PLAN_KIND[k].icon} size={12} /> {PLAN_KIND[k].label}</span>
                        {usable.length === 0 && <span className="hint">Connect an account under Publishing accounts first.</span>}
                        {usable.map((t) => {
                          const key = t.type + ":" + t.id;
                          const on = !!dest[k]?.[key];
                          return <button key={key} className={`chip${on ? " on" : ""}`} onClick={() => setDest((x) => {
                            const m = { ...(x[k] ?? {}) };
                            if (on) delete m[key]; else m[key] = { conn: t.conn, type: t.type, id: t.id, name: t.name, page: t.page, via: t.via };
                            return { ...x, [k]: m };
                          })}>{on && <Icon name="check" size={11} />}{DEST[t.type]}: {t.name}</button>;
                        })}
                      </div>
                    );
                  })}
                  {kindsIn.includes("blog") && <div className="hint">Blog articles are marked approved in Content drafts, ready to put on the website.</div>}
                  <div className="row between wrap">
                    <span className="hint">{missingDest.length > 0 ? `Pick where the ${missingDest.map((k) => PLAN_KIND[k].label.toLowerCase()).join(" and ")} go.` : `${toApprove.length} to approve. Each goes out at its time on the calendar.`}</span>
                    <button className="btn primary" disabled={!!busy || missingDest.length > 0} onClick={() => void approve()}>{busy === "approve" ? <Spinner /> : <Icon name="check" size={14} />}Approve &amp; schedule {toApprove.length}</button>
                  </div>
                </div>
              )}
              <div className="row">
                {can("create_content") && plan.status !== "writing" && <button className="btn ghost sm" disabled={!!busy} onClick={() => {
                  if (window.confirm("Delete this plan? Drafts you haven't approved are deleted too. Scheduled posts stay scheduled in Studio.")) void run("del", async () => { await api.deleteContentPlan(brandId, plan.id); setPlan(null); setItem(null); await plans.reload(); }, "Plan deleted");
                }}><Icon name="trash" size={13} /> Delete plan</button>}
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

function PlanItemCard({ brandId, plan, it, setPlan, onOpenPost, onClose }: { brandId: number; plan: ContentPlan; it: PlanItem; setPlan: (p: ContentPlan) => void; onOpenPost: (id: number) => void; onClose: () => void }) {
  const { can } = useSession();
  const { busy, run } = useAction();
  const [topic, setTopic] = useState("");
  const [when, setWhen] = useState(toLocalInput(new Date(it.planned_for)));
  useEffect(() => { setWhen(toLocalInput(new Date(it.planned_for))); setTopic(""); }, [it.id, it.planned_for]);
  const [lbl, tone] = ITEM_STATUS[it.status] ?? [it.status, undefined];
  const locked = it.status === "scheduled" || it.status === "making" || it.status === "writing";
  const editable = can("create_content") && !locked && plan.status !== "writing";
  return (
    <div className="card" style={{ padding: 14 }}>
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div className="stack" style={{ gap: 4, minWidth: 0 }}>
          <div className="row wrap" style={{ gap: 6 }}><span className="chip"><Icon name={PLAN_KIND[it.kind].icon} size={12} /> {PLAN_KIND[it.kind].one}</span><Pill tone={tone}>{lbl}</Pill>
            <span className="hint">{new Date(it.planned_for).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span></div>
          <b>{it.post_title || it.draft_title || it.topic}</b>
          {it.topic && (it.post_title || it.draft_title) && <span className="hint">Topic: {it.topic}{it.keyword ? ` · keyword: ${it.keyword}` : ""}</span>}
        </div>
        <button className="btn ghost sm" onClick={onClose}><Icon name="x" size={13} /></button>
      </div>
      {(it.caption || it.draft_preview) && <p className="muted" style={{ whiteSpace: "pre-wrap", margin: "10px 0 0", maxHeight: 160, overflow: "auto" }}>{it.caption || it.draft_preview}{it.draft_preview && it.draft_preview.length >= 300 ? "…" : ""}</p>}
      {(it.error || it.post_error) && (it.status === "failed") && <div className="callout warn" style={{ marginTop: 10 }}><Icon name="alert" />{it.error || it.post_error}</div>}
      <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
        {it.post_id && <button className="btn sm" onClick={() => onOpenPost(it.post_id!)}><Icon name="edit" size={13} />Open in Studio to edit</button>}
        {it.draft_id && <span className="hint">The full article is in Content drafts.</span>}
        {editable && <>
          <input className="input" type="datetime-local" style={{ width: 210 }} value={when} onChange={(e) => setWhen(e.target.value)} />
          {when !== toLocalInput(new Date(it.planned_for)) && <button className="btn sm" disabled={!!busy} onClick={() => void run("move", async () => setPlan(await api.updatePlanItem(brandId, plan.id, it.id, { plannedFor: new Date(when).toISOString() })), "Moved")}>Move</button>}
          {it.status !== "skipped" ? <button className="btn ghost sm" disabled={!!busy} onClick={() => void run("skip", async () => setPlan(await api.updatePlanItem(brandId, plan.id, it.id, { skip: true })))}>Skip</button>
            : <button className="btn ghost sm" disabled={!!busy} onClick={() => void run("skip", async () => setPlan(await api.updatePlanItem(brandId, plan.id, it.id, { skip: false })))}>Include again</button>}
        </>}
      </div>
      {editable && it.status !== "approved" && (
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          <input className="input" style={{ flex: 1 }} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="New topic (optional) — or leave empty to rewrite the same topic" />
          <button className="btn sm" disabled={!!busy} onClick={() => void run("rw", async () => setPlan(await api.rewritePlanItem(brandId, plan.id, it.id, topic)), "Rewritten")}>{busy === "rw" ? <Spinner /> : <Icon name="refresh" size={13} />}Rewrite</button>
        </div>
      )}
      {it.status === "scheduled" && <div className="hint" style={{ marginTop: 8 }}>Scheduled. To change or cancel it, open it in Studio.</div>}
    </div>
  );
}

export default function Studio({ b }: { b: BrandBundle; reload: () => void }) {
  const brandId = b.brand.id;
  const { config, can } = useSession();
  const list = useLoad(() => api.posts(brandId), [brandId]);
  const conns = useLoad(() => api.publishConnections().then((r) => r.connections).catch(() => [] as PublishConnection[]), []);
  const [social, setSocial] = useState<BrandSocial | null>(null);
  const reloadSocial = async (fresh = false) => { try { setSocial(await api.brandSocial(brandId, fresh)); } catch { setSocial(null); } };
  useEffect(() => { if (config?.studio?.zernio) void reloadSocial(); }, [brandId, config?.studio?.zernio]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<number | null>(null);
  const [post, setPost] = useState<Post | null>(null);
  const [filter, setFilter] = useState<"all" | "reel" | "photo" | "gbp">("all");
  const [createKind, setCreateKind] = useState<Post["kind"]>("reel");
  const [top, setTop] = useState(false); // a just-written photo post is edited right under Create
  const pick = (id: number) => { setTop(false); setSel(id); };

  useEffect(() => {
    if (!sel) { setPost(null); return; }
    api.post(brandId, sel).then(setPost).catch(() => setPost(null));
  }, [brandId, sel]);
  const active = !!post && (post.status === "generating" || post.status === "publishing");
  usePoll(active, async () => {
    if (!post) return;
    const p = await api.post(brandId, post.id);
    setPost(p);
    if (p.status !== "generating" && p.status !== "publishing") void list.reload();
  }, 3000);

  if (!config?.studio) return <Empty title="The content studio isn't available on this server yet" />;
  const posts = (list.data?.posts ?? []).filter((p) => filter === "all" || p.kind === filter);
  const loc = [b.brand.city, b.brand.state_iso].filter(Boolean).join(", ");

  return (
    <div className="stack-lg">
      {can("create_content") ? <CreatePanel brandId={brandId} brandName={b.brand.name} defaultLocation={loc} onKind={setCreateKind}
        onCreated={(p) => { void list.reload(); setSel(p.id); setPost(p); setTop(p.kind === "photo"); if (p.kind === "photo") setTimeout(() => document.getElementById("studio-new")?.scrollIntoView({ behavior: "smooth" }), 150); }} />
        : <div className="callout"><Icon name="alert" />Your plan can view posts but not create them.</div>}
      {top && post && (
        <div id="studio-new">
          <Panel title="Your photo post" action={<button className="btn ghost sm" onClick={() => setTop(false)}>Move to posts list</button>}>
            <Editor key={post.id} brandId={brandId} post={post} setPost={setPost} conns={conns.data ?? []} social={social} reloadSocial={reloadSocial} reloadList={list.reload} reloadConns={() => void conns.reload()} />
          </Panel>
        </div>
      )}
      {can("create_content") && config.studio.images && createKind !== "photo" && <ImageCreator brandId={brandId} brandName={b.brand.name}
        onPost={(p) => { void list.reload(); setFilter("all"); setTop(false); setSel(p.id); setPost(p); setTimeout(() => document.getElementById("studio-posts")?.scrollIntoView({ behavior: "smooth" }), 150); }} />}
      <MonthPlan brandId={brandId} conns={conns.data ?? []} social={social} onOpenPost={(id) => { setFilter("all"); pick(id); setTimeout(() => document.getElementById("studio-posts")?.scrollIntoView({ behavior: "smooth" }), 150); }} />
      <BrandPhotos brandId={brandId} />
      {config.studio.zernio && <BrandAccounts brandId={brandId} data={social} reload={reloadSocial} />}
      <div id="studio-posts" />
      <Panel title="Posts" action={<div className="segmented">{(["all", "reel", "photo", "gbp"] as const).map((k) => <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{k === "all" ? "All" : k === "reel" ? "Reels" : k === "photo" ? "Photos" : "Business Profile"}</button>)}</div>}>
        {list.loading && !list.data ? <div className="empty"><Spinner /></div> : posts.length === 0 ? <Empty title="No posts yet">Write a reel script, a photo post or a Business Profile post above.</Empty> : (
          <div className="grid" style={{ gridTemplateColumns: "minmax(0,0.75fr) minmax(0,2.25fr)", gap: 16, alignItems: "start" }}>
            <div className="list" style={{ maxHeight: 900, overflow: "auto" }}>
              {posts.map((p) => (
                <div key={p.id} className="list-item click" style={{ background: sel === p.id ? "var(--raised)" : undefined, alignItems: "flex-start" }} onClick={() => pick(p.id)}>
                  <Icon name={p.kind === "reel" ? "video" : p.kind === "photo" ? "image" : "pin"} size={16} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <b className="truncate" style={{ display: "block" }}>{p.title || "Untitled"}</b>
                    <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
                      <StatusPill s={(sel === p.id && post ? post.status : p.status)} />
                      <span className="hint">{p.status === "scheduled" && p.scheduled_at ? new Date(p.scheduled_at).toLocaleString() : timeAgo(p.updated_at)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {post && top ? <Empty title="Editing above">This photo post is open under Create.</Empty> : post ? <Editor key={post.id} brandId={brandId} post={post} setPost={setPost} conns={conns.data ?? []} social={social} reloadSocial={reloadSocial} reloadList={list.reload} reloadConns={() => void conns.reload()} />
              : <Empty title="Pick a post" />}
          </div>
        )}
      </Panel>
    </div>
  );
}
