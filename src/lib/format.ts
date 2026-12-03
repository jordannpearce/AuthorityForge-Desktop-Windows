export const fmtInt = (n: number | undefined | null) => (n ?? 0).toLocaleString("en-US");

export function fmtMoney(cents: number) {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0 });
}

export function fmtDate(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function timeAgo(iso?: string) {
  if (!iso) return "never";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(iso);
}

export function host(url: string) {
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function shortUrl(url: string, max = 60) {
  const s = url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

export function initials(name: string, email: string) {
  const src = name.trim() || email;
  const parts = src.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "AF";
}

export type Grade = "good" | "warn" | "bad";
export function grade(score: number): Grade {
  if (score >= 70) return "good";
  if (score >= 40) return "warn";
  return "bad";
}

export function gradeLabel(score: number) {
  if (score >= 85) return "Dominant";
  if (score >= 70) return "Strong";
  if (score >= 55) return "Established";
  if (score >= 40) return "Developing";
  if (score >= 20) return "Weak";
  return "Unproven";
}

export function fmtPrice(p: number | null | undefined, period = "mo") {
  if (p === null || p === undefined) return "Custom";
  return `$${p.toLocaleString("en-US")}/${period}`;
}

export function pct(n: number, d: number) {
  return d > 0 ? Math.round((n / d) * 100) : 0;
}

export const KIND_LABEL: Record<string, string> = {
  owned: "Your site", website: "Your site", social: "Social", video: "Video", web2: "Web 2.0", directory: "Directory",
  microsite: "Microsite", mention: "Mention", other: "Other",
};

export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
