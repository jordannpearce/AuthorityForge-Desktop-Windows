import { useEffect, useState, type ReactNode } from "react";
import { shotUrl } from "../../lib/api";
import { openExternal } from "../../lib/secure";
import type { BrandBundle } from "../../lib/types";
import { Modal, Spinner } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { shortUrl } from "../../lib/format";

export interface TabProps {
  b: BrandBundle;
  reload: () => Promise<void>;
}

/** Authenticated screenshot thumbnail that opens full size. */
export function Shot({ id, label }: { id: number | null | undefined; label?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!id) return;
    let live = true;
    shotUrl(id).then((u) => live && setSrc(u)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [id]);
  if (!id || failed) return null;
  return (
    <div>
      {label && <div className="label" style={{ fontSize: 10, marginBottom: 4 }}>{label}</div>}
      {src ? <img className="shot" src={src} alt={label ?? "Screenshot"} onClick={() => setOpen(true)} /> : <div className="shot" style={{ height: 90, display: "grid", placeItems: "center" }}><Spinner /></div>}
      {open && src && (
        <Modal wide title={label ?? "Screenshot"} onClose={() => setOpen(false)}>
          <img className="shot-full" src={src} alt={label ?? "Screenshot"} />
        </Modal>
      )}
    </div>
  );
}

export function Ext({ url, max = 60, children }: { url: string; max?: number; children?: ReactNode }) {
  if (!url) return <span className="faint">—</span>;
  return (
    <a href={url} className="url" onClick={(e) => { e.preventDefault(); void openExternal(url); }} title={url}>
      {children ?? shortUrl(url, max)} <Icon name="external" size={11} />
    </a>
  );
}
