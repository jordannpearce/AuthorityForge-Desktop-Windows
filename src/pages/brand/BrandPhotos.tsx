import { useEffect, useRef, useState } from "react";
import { api, mediaUrl, uploadMedia } from "../../lib/api";
import { useSession } from "../../lib/session";
import type { MediaItem } from "../../lib/types";
import { Empty, Modal, Panel, Select, Spinner, useAction, useLoad, useToast } from "../../components/ui";
import { Icon } from "../../components/Icon";

/** Studio → Brand photos: the real logo and photos reels and posts are made from. */
export function BrandPhotos({ brandId, open: startOpen }: { brandId: number; open?: boolean }) {
  const { can, config } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.brandPhotos(brandId), [brandId]);
  const [open, setOpen] = useState(!!startOpen);
  const [folder, setFolder] = useState("logo");
  const [creating, setCreating] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const files = useRef<HTMLInputElement | null>(null);
  const dir = useRef<HTMLInputElement | null>(null);
  const toast = useToast();
  const edit = can("create_content");
  useEffect(() => { // pick folders from the computer: <input webkitdirectory>
    if (dir.current) dir.current.setAttribute("webkitdirectory", "");
  }, [open]);
  const photos = data?.photos ?? [];
  const inFolder = photos.filter((p) => p.folder === folder);
  const count = (k: string) => photos.filter((p) => p.folder === k).length;
  const cur = data?.folders.find((f) => f.key === folder);

  const upload = async (list: FileList | null) => {
    const imgs = Array.from(list ?? []).filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name) || /^image\/(jpeg|png|webp)$/.test(f.type));
    if (!imgs.length) { toast("Pick JPG, PNG or WebP photos.", "bad"); return; }
    let ok = 0;
    const failed: string[] = [];
    for (let i = 0; i < imgs.length; i++) {
      setProgress(`Uploading ${i + 1} of ${imgs.length}…`);
      try { await uploadMedia(brandId, imgs[i], folder); ok++; } catch (e) { failed.push(`${imgs[i].name}: ${e instanceof Error ? e.message : "failed"}`); }
    }
    setProgress(null);
    await reload();
    toast(`${ok} photo${ok === 1 ? "" : "s"} added to ${cur?.label ?? "the folder"}${failed.length ? ` — ${failed.length} skipped (${failed[0]})` : ""}`, failed.length && !ok ? "bad" : undefined);
  };

  return (
    <Panel title={<span className="row" style={{ gap: 8 }}><Icon name="folder" size={16} />Brand photos <span className="hint" style={{ fontWeight: 400 }}>{photos.length ? `${photos.length} photo${photos.length === 1 ? "" : "s"}` : "add your logo and real photos"}</span></span>}
      action={<button className="btn ghost sm" onClick={() => setOpen(!open)}>{open ? "Hide" : "Open"}</button>}>
      {!open ? (
        <p className="muted" style={{ margin: 0 }}>Your logo and real photos (van, shop, team, before &amp; after) make reels and posts look like <i>your</i> business. Reels show the logo and an end card, and use these photos for the scenes that show the business.</p>
      ) : loading && !data ? <Spinner /> : error && !data ? <div className="hint">{error}</div> : (
        <div className="stack">
          <div className="row wrap" style={{ gap: 6 }}>
            {(data?.folders ?? []).map((f) => (
              <button key={f.key} className={`chip ${folder === f.key ? "on" : ""}`} onClick={() => setFolder(f.key)}>{f.label}{count(f.key) ? ` · ${count(f.key)}` : ""}</button>
            ))}
          </div>
          {cur && <div className="hint">{cur.hint}</div>}
          {edit && (
            <div className="row wrap" style={{ gap: 8 }}>
              <input ref={files} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { const l = e.target.files; void upload(l).finally(() => { e.target.value = ""; }); }} />
              <input ref={dir} type="file" multiple hidden onChange={(e) => { const l = e.target.files; void upload(l).finally(() => { e.target.value = ""; }); }} />
              <button className="btn sm" disabled={!!progress} onClick={() => files.current?.click()}><Icon name="upload" size={13} />Add photos</button>
              <button className="btn sm" disabled={!!progress} onClick={() => dir.current?.click()}><Icon name="folder" size={13} />Add a folder from your computer</button>
              {config?.studio?.images && folder !== "logo" && folder !== "before_after" && <button className="btn sm" disabled={!!progress} onClick={() => setCreating(true)}><Icon name="sparkle" size={13} />Create with AI</button>}
              {progress && <span className="hint"><Spinner /> {progress}</span>}
            </div>
          )}
          {inFolder.length === 0 ? <Empty title={`No ${cur?.label.toLowerCase() ?? ""} photos yet`} /> : (
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
              {inFolder.map((m) => <PhotoCard key={m.id} brandId={brandId} m={m} folders={data!.folders} edit={edit} onChange={reload} />)}
            </div>
          )}
        </div>
      )}
      {creating && <CreateIntoFolder brandId={brandId} folder={folder} label={cur?.label ?? ""} onClose={() => setCreating(false)} onMade={() => { setCreating(false); void reload(); }} />}
    </Panel>
  );
}

function Thumb({ id }: { id: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { mediaUrl(id).then(setUrl).catch(() => setUrl("")); }, [id]);
  if (url === null) return <div className="empty" style={{ height: 120 }}><Spinner /></div>;
  return <img src={url} alt="" style={{ width: "100%", height: 120, objectFit: "cover", borderRadius: 10, background: "var(--raised)" }} />;
}

function PhotoCard({ brandId, m, folders, edit, onChange }: { brandId: number; m: MediaItem; folders: { key: string; label: string }[]; edit: boolean; onChange: () => Promise<void> | void }) {
  const [label, setLabel] = useState(m.label ?? "");
  const { busy, run } = useAction();
  const name = typeof m.meta?.name === "string" ? (m.meta.name as string) : "";
  return (
    <div className="stack" style={{ gap: 6, border: "1px solid var(--border)", borderRadius: 12, padding: 8, background: "var(--raised)" }}>
      <Thumb id={m.id} />
      {edit ? (
        <>
          <input className="input" style={{ fontSize: 12, padding: "6px 8px" }} placeholder={name || "What's in it? (helps the AI)"} value={label} maxLength={120}
            onChange={(e) => setLabel(e.target.value)} onBlur={() => { if (label !== (m.label ?? "")) void run("lbl", async () => { await api.updateMedia(brandId, m.id, { label }); }); }} />
          <div className="row" style={{ gap: 4 }}>
            <Select value={m.folder ?? ""} style={{ flex: 1, minWidth: 0, fontSize: 12 }} onChange={(v) => void run("mv", async () => { await api.updateMedia(brandId, m.id, { folder: v }); await onChange(); }, "Moved")}
              options={[...folders.map((f) => ({ value: f.key, label: f.label })), { value: "", label: "Out of the folders" }]} />
            <button className="btn ghost sm" title="Delete" disabled={!!busy} onClick={() => { if (window.confirm("Delete this photo?")) void run("del", async () => { await api.deleteMedia(brandId, m.id); await onChange(); }, "Deleted"); }}><Icon name="trash" size={13} /></button>
          </div>
        </>
      ) : <div className="hint truncate">{m.label || name}</div>}
    </div>
  );
}

function CreateIntoFolder({ brandId, folder, label, onClose, onMade }: { brandId: number; folder: string; label: string; onClose: () => void; onMade: () => void }) {
  const [prompt, setPrompt] = useState("");
  const [aspect, setAspect] = useState("4:3");
  const { busy, run } = useAction();
  return (
    <Modal title={<>Create <span className="serif">{label.toLowerCase()}</span> photos</>} onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!!busy || !prompt.trim()} onClick={() => void run("mk", async () => { await api.createImages(brandId, { prompt, aspect, count: 2, folder }); onMade(); }, "Photos made")}>{busy ? <Spinner /> : <Icon name="sparkle" size={15} />}Create 2</button>
    </>}>
      <div className="stack">
        <label className="field"><span>Describe the photo</span>
          <textarea className="input" style={{ fontFamily: "var(--font-sans)", minHeight: 90 }} maxLength={3000} value={prompt} onChange={(e) => setPrompt(e.target.value)}
            placeholder="A white service van parked in front of a suburban home, sunny morning, photorealistic" /></label>
        <label className="field"><span>Shape</span><Select value={aspect} onChange={setAspect} options={[{ value: "4:3", label: "Landscape 4:3" }, { value: "1:1", label: "Square" }, { value: "9:16", label: "Tall 9:16" }]} /></label>
        <div className="hint">Real photos of your business always look better. AI photos can't show your actual van, logo or team.</div>
      </div>
    </Modal>
  );
}
