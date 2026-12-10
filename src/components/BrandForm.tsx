import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import type { Brand, BrandDraft, Business, City, User } from "../lib/types";
import { useSession } from "../lib/session";
import { Field, Modal, Spinner, errText } from "./ui";
import { Icon } from "./Icon";

const blank: BrandDraft = {
  name: "", website: "", phone: "", street: "", city: "", state_iso: "", postal_code: "", country_iso: "US",
  category: "", description: "", hide_address: false, place_id: "", cid: "", service_cities: [], proxy_location: "",
};

function fromBrand(b?: Brand): BrandDraft {
  if (!b) return { ...blank };
  return {
    name: b.name, website: b.website, phone: b.phone, street: b.street, city: b.city, state_iso: b.state_iso, postal_code: b.postal_code,
    country_iso: b.country_iso || "US", category: b.category, description: b.description, hide_address: b.hide_address, place_id: b.place_id,
    cid: b.cid, latitude: b.latitude, longitude: b.longitude, rating: b.rating, reviews: b.reviews,
    service_cities: [...(b.service_cities ?? [])], proxy_location: b.proxy_location ?? "",
  };
}

/** Create / edit a brand. New brands start with a business lookup that fills the form. */
export function BrandForm({ brand, onClose, onSaved }: { brand?: Brand; onClose: () => void; onSaved: (b: Brand) => void }) {
  const { isAdmin, config, user } = useSession();
  const [d, setD] = useState<BrandDraft>(() => fromBrand(brand));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [owners, setOwners] = useState<User[]>([]);
  const [owner, setOwner] = useState(brand?.owner_email ?? "");

  useEffect(() => {
    if (isAdmin) api.admin.users().then((r) => setOwners(r.users)).catch(() => {});
  }, [isAdmin]);

  const set = <K extends keyof BrandDraft>(k: K, v: BrandDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  function applyMatch(m: Business) {
    setD((x) => ({
      ...x,
      name: m.name || x.name,
      website: m.website || (m.domain ? `https://${m.domain}` : x.website),
      phone: m.phone || x.phone,
      street: m.street || x.street,
      city: m.city || x.city,
      state_iso: m.state_iso || x.state_iso,
      postal_code: m.postal_code || x.postal_code,
      country_iso: m.country_iso || x.country_iso,
      category: m.category || x.category,
      place_id: m.place_id || x.place_id,
      cid: m.cid || x.cid,
      latitude: m.latitude ?? x.latitude,
      longitude: m.longitude ?? x.longitude,
      rating: m.rating ?? x.rating,
      reviews: m.reviews ?? x.reviews,
    }));
  }

  async function save() {
    if (!d.name?.trim()) return setErr("Brand name is required.");
    setBusy(true);
    setErr(null);
    // admins: the chosen owner, or themselves ("Me") — which also takes a brand back from a client
    const ownerEmail = owner || (brand && brand.owner_email && brand.owner_email !== user?.email ? user?.email : "");
    const payload: BrandDraft = { ...d, ...(isAdmin && ownerEmail ? { owner_email: ownerEmail } : {}) };
    try {
      let saved;
      try {
        saved = brand ? await api.updateBrand(brand.id, payload) : await api.createBrand(payload);
      } catch (e) {
        // past the brands the subscription includes: confirm the monthly charge, then add it
        if (!brand && e instanceof ApiError && e.status === 428 && window.confirm(`${e.message}\n\nAdd this brand?`)) {
          saved = await api.createBrand({ ...payload, confirm_extra: true } as BrandDraft);
        } else throw e;
      }
      onSaved(saved.brand);
    } catch (e) {
      setErr(errText(e, "Couldn't save the brand."));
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
        {!brand && config?.businessSearch && <Lookup onPick={applyMatch} />}
        {err && <div className="callout bad">{err}</div>}

        {isAdmin && owners.length > 0 && (
          <label className="field">
            <span>Owner</span>
            <select className="input" value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Me</option>
              {owners.map((u) => <option key={u.id} value={u.email}>{u.name ? `${u.name} · ${u.email}` : u.email} ({u.plan})</option>)}
            </select>
          </label>
        )}

        {config?.siteDetails && <SiteFill website={d.website ?? ""} onFill={(patch) => setD((x) => ({ ...x, ...patch }))} current={d} />}
        <div className="grid cols-2">
          <Field label="Business name" value={d.name ?? ""} onChange={(e) => set("name", e.target.value)} autoFocus={!!brand} />
          <Field label="Website" value={d.website ?? ""} placeholder="https://" onChange={(e) => set("website", e.target.value)} />
          <Field label="Phone" value={d.phone ?? ""} onChange={(e) => set("phone", e.target.value)} />
          <Field label="Category" value={d.category ?? ""} placeholder="e.g. Plumber" onChange={(e) => set("category", e.target.value)} />
        </div>
        <div className="grid cols-4">
          <div style={{ gridColumn: "span 2" }}><Field label="Street address" value={d.street ?? ""} onChange={(e) => set("street", e.target.value)} /></div>
          <Field label="City" value={d.city ?? ""} onChange={(e) => set("city", e.target.value)} />
          <Field label="State" value={d.state_iso ?? ""} maxLength={3} placeholder="CA" onChange={(e) => set("state_iso", e.target.value.toUpperCase())} />
          <Field label="ZIP" value={d.postal_code ?? ""} onChange={(e) => set("postal_code", e.target.value)} />
          <Field label="Country" value={d.country_iso ?? "US"} maxLength={2} onChange={(e) => set("country_iso", e.target.value.toUpperCase())} />
          <label className="check" style={{ gridColumn: "span 2", alignSelf: "end", paddingBottom: 10 }}>
            <input type="checkbox" checked={!!d.hide_address} onChange={(e) => set("hide_address", e.target.checked)} /> Service-area business (hide street address)
          </label>
        </div>
        <label className="field">
          <span>Description</span>
          <textarea className="input" style={{ fontFamily: "var(--font-sans)", fontSize: 13.5 }} value={d.description ?? ""}
            placeholder="What the business does, where, and for whom. Used for citations." onChange={(e) => set("description", e.target.value)} />
        </label>

        <div>
          <div className="label" style={{ marginBottom: 8 }}>Service cities</div>
          <CityPicker value={d.service_cities ?? []} state={d.state_iso} onChange={(v) => set("service_cities", v)} />
        </div>

        <div className="grid cols-2">
          <Field label="Default check location" value={d.proxy_location ?? ""} placeholder="Oakland, CA · 94601 · 37.80,-122.27,5"
            onChange={(e) => set("proxy_location", e.target.value)} />
          <div className="hint" style={{ alignSelf: "end", paddingBottom: 6 }}>
            Where ranking and AI checks run from when a keyword has no location of its own. City + state, state, ZIP,
            GPS <span className="code">lat,lon,km</span> or <span className="code">country:GB</span>. Blank = the brand's city.
          </div>
        </div>
        <div className="grid cols-4">
          <Field label="Google place ID" value={d.place_id ?? ""} onChange={(e) => set("place_id", e.target.value)} />
          <Field label="Maps CID" value={d.cid ?? ""} onChange={(e) => set("cid", e.target.value)} />
          <Field label="Latitude" type="number" step="any" value={d.latitude ?? ""} onChange={(e) => set("latitude", e.target.value === "" ? null : Number(e.target.value))} />
          <Field label="Longitude" type="number" step="any" value={d.longitude ?? ""} onChange={(e) => set("longitude", e.target.value === "" ? null : Number(e.target.value))} />
        </div>
      </div>
    </Modal>
  );
}

function Lookup({ onPick }: { onPick: (m: Business) => void }) {
  const [text, setText] = useState("");
  const [list, setList] = useState<Business[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const t = useRef<number>();

  useEffect(() => {
    window.clearTimeout(t.current);
    if (text.trim().length < 3) {
      setList([]);
      return;
    }
    t.current = window.setTimeout(async () => {
      setBusy(true);
      try {
        setList((await api.businessSearch(text.trim())).results ?? []);
        setErr(null);
      } catch (e) {
        setErr(errText(e));
      } finally {
        setBusy(false);
      }
    }, 450);
  }, [text]);

  return (
    <div className="panel raised" style={{ padding: 16 }}>
      <div className="label" style={{ marginBottom: 8 }}>Find the business</div>
      <div className="search">
        <Icon name="search" />
        <input className="input" placeholder="Business name and city, e.g. Acme Plumbing Oakland" value={text} onChange={(e) => setText(e.target.value)} />
        {busy && <Spinner />}
      </div>
      {err && <div className="hint bad" style={{ marginTop: 8 }}>{err}</div>}
      {list.length > 0 && (
        <div className="list" style={{ marginTop: 10, maxHeight: 240, overflow: "auto" }}>
          {list.map((m, i) => (
            <div key={i} className="list-item click" onClick={() => { onPick(m); setList([]); setText(""); }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{m.name}</div>
                <div className="hint truncate">{[m.category, m.address, m.phone].filter(Boolean).join(" · ")}</div>
              </div>
              {m.rating !== null && <span className="mono faint">★ {m.rating} ({m.reviews ?? 0})</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CityPicker({ value, onChange, state }: { value: string[]; onChange: (v: string[]) => void; state?: string }) {
  const [text, setText] = useState("");
  const [opts, setOpts] = useState<City[]>([]);
  const t = useRef<number>();
  const seq = useRef(0); // only the newest search may update the list (fast typing sends several)
  useEffect(() => {
    window.clearTimeout(t.current);
    const my = ++seq.current;
    if (text.trim().length < 2) {
      setOpts([]);
      return;
    }
    t.current = window.setTimeout(() => {
      api.cities(text.trim(), state)
        .then((r) => { if (my === seq.current) setOpts(Array.isArray(r?.cities) ? r.cities.filter((c) => c && c.label) : []); })
        .catch(() => { if (my === seq.current) setOpts([]); });
    }, 250);
    return () => window.clearTimeout(t.current);
  }, [text, state]);
  const add = (c: string) => {
    seq.current++;
    window.clearTimeout(t.current);
    const v = (c ?? "").trim();
    if (v && !value.includes(v) && value.length < 25) onChange([...value, v]);
    setText("");
    setOpts([]);
  };
  return (
    <div>
      <div className="row wrap" style={{ gap: 6, marginBottom: value.length ? 8 : 0 }}>
        {value.map((c) => (
          <span key={c} className="chip on">{c}
            <button className="btn ghost sm" style={{ padding: 0, height: 16 }} onClick={() => onChange(value.filter((x) => x !== c))} aria-label={`Remove ${c}`}><Icon name="x" size={12} /></button>
          </span>
        ))}
      </div>
      <div style={{ position: "relative" }}>
        <input className="input" placeholder="Add a city (type to search, Enter to add)" value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(opts[0]?.label ?? text); } }} />
        {opts.length > 0 && (
          <div className="dropdown">
            {opts.map((o, i) => <div key={`${o.label}-${i}`} className="opt" onMouseDown={(e) => { e.preventDefault(); add(o.label); }}>{o.label}</div>)}
          </div>
        )}
      </div>
    </div>
  );
}

/** Reads the business's details off its website and fills the fields that are still empty. */
function SiteFill({ website, current, onFill }: { website: string; current: BrandDraft; onFill: (patch: Partial<BrandDraft>) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const { details: x } = await api.siteDetails(website);
      const patch: Partial<BrandDraft> = {};
      const fill = (k: keyof BrandDraft, v?: string | null) => { if (v && v.trim() && !String(current[k] ?? "").trim()) (patch as Record<string, unknown>)[k] = v.trim(); };
      fill("name", x.name); fill("phone", x.phone); fill("category", x.category); fill("street", x.street); fill("city", x.city);
      fill("state_iso", x.state); fill("postal_code", x.postalCode); fill("description", x.description);
      if (x.country && (!current.country_iso || current.country_iso === "US" && !current.city)) patch.country_iso = x.country;
      if (x.serviceArea?.length && !(current.service_cities ?? []).length) patch.service_cities = x.serviceArea.slice(0, 20);
      const n = Object.keys(patch).length;
      onFill(patch);
      setMsg(n ? `Filled ${n} empty field${n === 1 ? "" : "s"} from the website. Check them before saving.` : "Nothing new found: the fields that were empty aren't on the website.");
    } catch (e) {
      setMsg(errText(e));
    }
    setBusy(false);
  };
  return (
    <div className="row wrap" style={{ gap: 8, alignItems: "center" }}>
      <button type="button" className="btn sm" disabled={busy || !website.trim()} onClick={() => void go()} title={website.trim() ? "" : "Enter the website first"}>
        {busy ? <Spinner /> : <Icon name="globe" size={13} />}{busy ? "Reading the website…" : "Fill from website"}</button>
      <span className="hint">{msg ?? "Reads the name, phone, address, category and service area off the website and fills what's empty."}</span>
    </div>
  );
}
