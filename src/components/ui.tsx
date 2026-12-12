import {
  createContext, useCallback, useContext, useEffect, useRef, useState,
  type ReactNode, type InputHTMLAttributes, type CSSProperties,
} from "react";
import { grade, gradeLabel } from "../lib/format";
import { Icon } from "./Icon";

export function Panel({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && (
        <div className="panel-head">
          {typeof title === "string" ? <h3>{title}</h3> : title}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="panel stat">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function Pill({ tone, children, dot }: { tone?: "good" | "warn" | "bad"; children: ReactNode; dot?: boolean }) {
  return <span className={`pill ${tone ?? ""}`}>{dot && <i className="dot" />}{children}</span>;
}

export function YesNo({ ok, yes = "Yes", no = "No" }: { ok: boolean; yes?: string; no?: string }) {
  return <Pill tone={ok ? "good" : "bad"} dot>{ok ? yes : no}</Pill>;
}

export function Spinner() {
  return <span className="spin" aria-label="Loading" />;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p style={{ margin: "0 0 16px" }}>{children}</p>}
      {action}
    </div>
  );
}

export function Field({ label, ...rest }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="input" {...rest} />
    </label>
  );
}

export function Bar({ value, tone }: { value: number; tone?: "good" | "warn" | "bad" }) {
  const t = tone ?? grade(value);
  return (
    <div className={`bar ${t === "good" ? "" : t}`}>
      <i style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={`tab ${value === t.id ? "on" : ""}`} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return <button type="button" className={`switch ${on ? "on" : ""}`} aria-pressed={on} aria-label={label} disabled={disabled} style={disabled ? { opacity: 0.4, cursor: "not-allowed" } : undefined} onClick={() => !disabled && onChange(!on)} />;
}

export function Modal({ title, onClose, children, wide, footer }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true">
        <div className="row between" style={{ marginBottom: 18 }}>
          <h2>{title}</h2>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>
        </div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/** Circular authority score gauge. */
export function ScoreRing({ score, size = 120, label = true }: { score?: number | null; size?: number; label?: boolean }) {
  const has = typeof score === "number";
  const v = has ? Math.max(0, Math.min(100, score!)) : 0;
  const stroke = Math.max(6, size / 14);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = !has ? "var(--text-3)" : grade(v) === "good" ? "var(--accent)" : grade(v) === "warn" ? "var(--warn)" : "var(--danger)";
  return (
    <div style={{ position: "relative", width: size, height: size, flex: "none" }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--raised)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: "stroke-dashoffset .8s ease" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center" }}>
        <div>
          <div className="mono" style={{ fontSize: size * 0.28, fontWeight: 600, lineHeight: 1, letterSpacing: "-0.04em" }}>{has ? v : "—"}</div>
          {label && size >= 96 && <div className="label" style={{ marginTop: 4, fontSize: 10 }}>{has ? gradeLabel(v) : "No scan"}</div>}
        </div>
      </div>
    </div>
  );
}

// ---------- toasts ----------

interface Toast { id: number; text: string; tone?: "bad"; path?: string }
const ToastCtx = createContext<(text: string, tone?: "bad") => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const n = useRef(0);
  const push = useCallback((text: string, tone?: "bad", path?: string) => {
    const id = ++n.current;
    setItems((x) => [...x, { id, text, tone, path }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), path ? 9000 : 4200);
  }, []);
  // files the app saved: say where, with a way to open the folder
  useEffect(() => {
    const on = (e: Event) => {
      const p = (e as CustomEvent<string>).detail;
      if (p) push("Saved to " + p, undefined, p);
    };
    window.addEventListener("af:saved", on);
    return () => window.removeEventListener("af:saved", on);
  }, [push]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.tone ?? ""}`}>
            <span style={{ wordBreak: "break-all" }}>{t.text}</span>
            {t.path && <button className="btn ghost sm" style={{ marginLeft: 10 }} onClick={() => void import("../lib/downloads").then((d) => d.showInFolder(t.path!))}>Show in folder</button>}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

// ---------- data hook ----------

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fnRef.current());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void reload(); }, deps);
  return { data, setData, error, loading, reload };
}

export function ErrorNote({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="callout bad">
      <Icon name="alert" />
      <div style={{ flex: 1 }}>{text}</div>
      {onRetry && <button className="btn sm" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function PageLoader() {
  return <div className="empty"><Spinner /></div>;
}

// ---------- v2 helpers ----------

export function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="kpi">
      <div className="label">{label}</div>
      <div className="v">{value}</div>
      {sub !== undefined && <div className="s">{sub}</div>}
    </div>
  );
}

export function Progress({ value, active }: { value?: number; active?: boolean }) {
  const indeterminate = active && (value === undefined || value <= 0);
  return (
    <div className={`progress-strip ${indeterminate ? "indeterminate" : ""}`}>
      <i style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%` }} />
    </div>
  );
}

export function Pager({ total, limit, offset, onChange }: { total: number; limit: number; offset: number; onChange: (o: number) => void }) {
  if (total <= limit) return total > 0 ? <div className="pager">{total.toLocaleString()} rows</div> : null;
  return (
    <div className="pager">
      <span>{(offset + 1).toLocaleString()}–{Math.min(total, offset + limit).toLocaleString()} of {total.toLocaleString()}</span>
      <button className="btn sm" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>Prev</button>
      <button className="btn sm" disabled={offset + limit >= total} onClick={() => onChange(offset + limit)}>Next</button>
    </div>
  );
}

/** Tri-state check mark: true / false / unknown. */
export function Tri({ v, yes = "Yes", no = "No", unknown = "—" }: { v: boolean | null | undefined; yes?: string; no?: string; unknown?: string }) {
  if (v === true) return <Pill tone="good" dot>{yes}</Pill>;
  if (v === false) return <Pill tone="bad" dot>{no}</Pill>;
  return <span className="faint">{unknown}</span>;
}

/** Poll fn every `ms` while `active` is true. */
export function usePoll(active: boolean, fn: () => void | Promise<void>, ms = 3000) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void ref.current(), ms);
    return () => clearInterval(t);
  }, [active, ms]);
}

export function errText(e: unknown, fallback = "Something went wrong.") {
  return e instanceof Error ? e.message : fallback;
}

/** Run an async action with busy state + toast on error. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async <T,>(key: string, fn: () => Promise<T>, ok?: string | ((r: T) => string)) => {
    setBusy(key);
    try {
      const r = await fn();
      if (ok) toast(typeof ok === "function" ? ok(r) : ok);
      return r;
    } catch (e) {
      toast(errText(e), "bad");
      return undefined;
    } finally {
      setBusy(null);
    }
  }, [toast]);
  return { busy, run };
}

export function Select({ value, onChange, options, className = "", style }: {
  value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; className?: string; style?: CSSProperties;
}) {
  return (
    <select className={`input ${className}`} style={style} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
