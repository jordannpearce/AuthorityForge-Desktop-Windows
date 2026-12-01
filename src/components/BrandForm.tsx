import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { Brand, BrandDraft, BusinessMatch, User } from "../lib/types";
import { useSession } from "../lib/session";
import { Field, Modal, Spinner } from "./ui";
import { Icon } from "./Icon";

const PROFILE_KEYS = ["facebook", "instagram", "linkedin", "x", "youtube", "tiktok", "pinterest", "yelp", "bbb", "medium", "wordpress"];

const blank: BrandDraft = {
  name: "", website: "", phone: "", address: "", city: "", region: "", postalCode: "", country: "US",
  category: "", keywords: [], profiles: {}, placeId: "",
};

function fromBrand(b?: Brand): BrandDraft {
  if (!b) return { ...blank };
  const { id: _i, ownerId: _o, createdAt: _c, updatedAt: _u, latestScore: _l, lastScanAt: _s, ...draft } = b;
  return { ...blank, ...draft, keywords: [...(b.keywords ?? [])], profiles: { ...(b.profiles ?? {}) } };
}

/** Create / edit a brand. New brands start with a lookup search bar that auto-fills the form. */
export function BrandForm({ brand, onClose, onSaved }: { brand?: Brand; onClose: () => void; onSaved: (b: Brand) => void }) {
  const { user, canScan } = useSession();
  const [d, setD] = useState<BrandDraft>(() => fromBrand(brand));
  const [kw, setKw] = useState((brand?.keywords ?? []).join("\n"));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [owners, setOwners] = useState<User[]>([]);
  const [ownerId, setOwnerId] = useState("");

  useEffect(() => {
    if (!brand && user?.role === "admin") api.users().then(setOwners).catch(() => {});
  }, [brand, user]);

  const set = <K extends keyof BrandDraft>(k: K, v: BrandDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  function applyMatch(m: BusinessMatch) {
    setD((x) => ({
      ...x,
      name: m.title || x.name,
      website: m.url || (m.domain ? `https://${m.domain}` : x.website),
      phone: m.phone || x.phone,
      address: m.address || x.address,
      city: m.city || x.city,
      region: m.region || x.region,
      postalCode: m.postalCode || x.postalCode,
      country: m.country || x.country,
      category: m.category || x.category,
      placeId: m.placeId || x.placeId,
    }));
  }

  async function save() {
    if (!d.name.trim()) return setErr("Brand name is required.");
    setBusy(true);
    setErr(null);
    const payload = { ...d, keywords: kw.split("\n").map((s) => s.trim()).filter(Boolean) };
    try {
      const saved = brand
        ? await api.updateBrand(brand.id, payload)
        : await api.createBrand({ ...payload, ...(ownerId ? { ownerId } : {}) });
      onSaved(saved);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't save the brand.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal wide title={brand ? "Edit brand" : <>Add a <span className="serif">brand</span></>} onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? <Spinner /> : brand ? "Save changes" : "Add brand"}</button>
      </>}>
      <div className="stack-lg">
        {!brand && canScan && <Lookup onPick={applyMatch} />}
        {err && <div className="callout bad">{err}</div>}

        {!brand && user?.role === "admin" && owners.length > 0 && (
          <label className="field">
            <span>Owner account</span>
            <select className="input" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              <option value="">Me ({user.email})</option>
              {owners.filter((o) => o.id !== user.id).map((o) => <option key={o.id} value={o.id}>{o.name || o.email} · {o.plan}</option>)}
            </select>
          </label>
        )}

        <div className="grid cols-2">
          <Field label="Brand name" value={d.name} onChange={(e) => set("name", e.target.value)} autoFocus={!!brand} />
          <Field label="Website" placeholder="https://" value={d.website} onChange={(e) => set("website", e.target.value)} />
          <Field label="Phone" value={d.phone} onChange={(e) => set("phone", e.target.value)} />
          <Field label="Category" placeholder="e.g. Plumber" value={d.category} onChange={(e) => set("category", e.target.value)} />
        </div>
        <Field label="Street address" value={d.address} onChange={(e) => set("address", e.target.value)} />
        <div className="grid cols-4">
          <Field label="City" value={d.city} onChange={(e) => set("city", e.target.value)} />
          <Field label="State / region" value={d.region} onChange={(e) => set("region", e.target.value)} />
          <Field label="Postal code" value={d.postalCode} onChange={(e) => set("postalCode", e.target.value)} />
          <Field label="Country" value={d.country} onChange={(e) => set("country", e.target.value)} />
        </div>

        <label className="field">
          <span>AI prompts to track (one per line, optional)</span>
          <textarea className="input" rows={3} placeholder={`e.g. Who is the best ${d.category ? d.category.toLowerCase() : "plumber"} in ${d.city || "Hayward"}?`} value={kw} onChange={(e) => setKw(e.target.value)} />
        </label>

        <div>
          <div className="label" style={{ marginBottom: 8 }}>Known profiles (optional)</div>
          <div className="grid cols-2">
            {PROFILE_KEYS.map((k) => (
              <Field key={k} label={k === "x" ? "X (Twitter)" : k} placeholder="https://"
                value={d.profiles[k] ?? ""} onChange={(e) => set("profiles", { ...d.profiles, [k]: e.target.value })} />
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function Lookup({ onPick }: { onPick: (m: BusinessMatch) => void }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<BusinessMatch[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (q.trim().length < 3) {
      setItems([]);
      return;
    }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const res = await api.lookup(q.trim());
        if (n !== seq.current) return;
        setItems(res);
        setNote(res.length ? null : "No matches. Fill in the details below.");
        setOpen(true);
      } catch (e) {
        if (n === seq.current) setNote(e instanceof Error ? e.message : "Lookup failed.");
      } finally {
        if (n === seq.current) setBusy(false);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="panel raised" style={{ padding: 16 }}>
      <div className="label" style={{ marginBottom: 8 }}>Find the business to auto-fill</div>
      <div className="search">
        <Icon name="search" />
        <input className="input" placeholder="Business name, e.g. Acme Plumbing Hayward" value={q}
          onChange={(e) => setQ(e.target.value)} onFocus={() => items.length && setOpen(true)} />
        {busy && <span style={{ position: "absolute", right: 14, top: 15 }}><Spinner /></span>}
        {open && items.length > 0 && (
          <div className="dropdown">
            {items.map((m, i) => (
              <div key={`${m.placeId}-${i}`} className="opt" onMouseDown={() => { onPick(m); setOpen(false); setQ(m.title); }}>
                <div className="row between">
                  <b className="truncate">{m.title}</b>
                  {m.reviews > 0 && <span className="faint mono" style={{ fontSize: 12 }}>★ {m.rating.toFixed(1)} · {m.reviews}</span>}
                </div>
                <div className="faint truncate" style={{ fontSize: 12 }}>{[m.category, m.address].filter(Boolean).join(" · ")}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      {note && <div className="faint" style={{ fontSize: 12, marginTop: 8 }}>{note}</div>}
    </div>
  );
}
