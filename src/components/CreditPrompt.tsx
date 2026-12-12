import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, setQuoteHandler } from "../lib/api";
import { openExternal } from "../lib/secure";
import type { CreditQuote } from "../lib/types";
import { Modal, Spinner } from "./ui";
import { Icon } from "./Icon";

export const money = (cents: number) => `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;

const REASON: Record<string, string> = {
  credits: "Paid from your AuthorityForge credit.",
  over_allowance: "This goes past what your plan includes this month, so it's paid from your credit.",
};

type Pending = { q: CreditQuote; msg: string; resolve: (accept: number | null) => void };

/**
 * Shows the price of a paid run before it starts (any request the server answers with a price).
 * The user runs it, tops up first, or cancels; the request then goes ahead or stops.
 */
export function CreditPromptProvider({ children }: { children: ReactNode }) {
  const [p, setP] = useState<Pending | null>(null);
  const queue = useRef<Pending[]>([]);
  useEffect(() => {
    setQuoteHandler((q, msg) => new Promise<number | null>((resolve) => {
      const item = { q, msg, resolve };
      setP((cur) => {
        if (cur) { queue.current.push(item); return cur; }
        return item;
      });
    }));
    return () => setQuoteHandler(null);
  }, []);
  const done = useCallback((accept: number | null) => {
    setP((cur) => {
      cur?.resolve(accept);
      return queue.current.shift() ?? null;
    });
  }, []);
  return (
    <>
      {children}
      {p && <CreditPrompt key={`${p.q.action}-${p.q.cents}`} quote={p.q} onDone={done} />}
    </>
  );
}

function CreditPrompt({ quote, onDone }: { quote: CreditQuote; onDone: (accept: number | null) => void }) {
  const [balance, setBalance] = useState(quote.balance);
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [custom, setCustom] = useState("");
  const short = Math.max(0, quote.maxCents - balance);
  const enough = balance >= quote.maxCents;

  // after opening checkout, watch for the top-up to land
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => { api.credit().then((c) => setBalance(c.balance)).catch(() => {}); }, 4000);
    return () => clearInterval(t);
  }, [waiting]);
  useEffect(() => { if (waiting && enough) setWaiting(false); }, [waiting, enough]);

  const topup = async (dollars: number) => {
    setErr("");
    setBusy(dollars);
    try {
      const r = await api.topup(dollars);
      await openExternal(r.url);
      setWaiting(true);
    } catch (e) {
      setErr((e as Error).message || "Couldn't start the top-up.");
    } finally {
      setBusy(null);
    }
  };
  const amounts = quote.topupAmounts.filter((a) => a * 100 >= short).slice(0, 4);
  const suggested = amounts.length ? amounts : [Math.max(quote.minTopup, Math.ceil(short / 100))];

  return (
    <Modal title="Before this runs" onClose={() => onDone(null)}
      footer={<>
        <button className="btn ghost" onClick={() => onDone(null)}>Cancel</button>
        <button className="btn primary" disabled={!enough} onClick={() => onDone(quote.maxCents)}>
          <Icon name="check" size={14} />Run it{quote.cents > 0 ? ` (about ${money(quote.cents)})` : ""}
        </button>
      </>}>
      <div className="stack">
        <div className="credit-price">
          <div className="hint">{quote.label}{quote.units > 1 ? ` · ${fmtUnits(quote.units)} ${quote.unit}${quote.units === 1 ? "" : "s"}` : ""}</div>
          <div className="credit-amount">about {money(quote.cents)}</div>
          <div className="hint">You're charged for what it actually uses, never more than <b>{money(quote.maxCents)}</b>. {REASON[quote.reason] ?? ""}</div>
        </div>
        <div className="row between" style={{ padding: "10px 12px", borderRadius: 10, background: "var(--raised)" }}>
          <span>Your credit</span>
          <b style={{ color: enough ? "var(--accent-ink)" : "var(--warn)" }}>{money(balance)}</b>
        </div>
        {!enough && (
          <div className="stack" style={{ gap: 8 }}>
            <div className="callout warn"><Icon name="alert" />Add at least {money(short)} to run this.</div>
            {quote.canTopup ? (
              <>
                <div className="row wrap" style={{ gap: 6 }}>
                  {suggested.map((a) => (
                    <button key={a} className="btn" disabled={busy !== null} onClick={() => void topup(a)}>{busy === a ? <Spinner /> : <Icon name="plus" size={13} />}Add ${a}</button>
                  ))}
                  <input className="input" style={{ width: 110 }} inputMode="numeric" placeholder={`$${quote.minTopup}+`} value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, ""))} />
                  <button className="btn ghost" disabled={busy !== null || Number(custom) < quote.minTopup} onClick={() => void topup(Number(custom))}>Add</button>
                </div>
                {waiting && <div className="hint"><Spinner /> Finish paying in your browser — this updates by itself.</div>}
              </>
            ) : <div className="hint">Online top-ups aren't set up yet. Ask us to add credit to your account.</div>}
            {err && <div className="hint" style={{ color: "var(--danger)" }}>{err}</div>}
          </div>
        )}
      </div>
    </Modal>
  );
}

function fmtUnits(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
