import type { Brand, ScanResults } from "./types";
import { PLATFORM_LABEL } from "./format";

export interface Insight {
  tone: "good" | "warn" | "bad";
  title: string;
  detail: string;
  impact: number; // higher = more important
}

// Plain-language recommendations derived from a scan.
export function insights(brand: Brand, r: ScanResults | undefined): Insight[] {
  if (!r) return [];
  const out: Insight[] = [];

  const f = r.footprint;
  if (f) {
    const missing = f.socialsMissing ?? [];
    if (missing.length) {
      out.push({
        tone: missing.length > 3 ? "bad" : "warn",
        title: `Claim ${missing.length} missing social profile${missing.length > 1 ? "s" : ""}`,
        detail: `No ${missing.map((m) => PLATFORM_LABEL[m] ?? m).join(", ")} profile was found for the brand. Create them with consistent name, address and phone, and link back to ${brand.website || "the website"}.`,
        impact: 8 + missing.length,
      });
    }
    if (f.ownedRank === 0 && brand.website) {
      out.push({ tone: "bad", title: "Website doesn't rank for its own brand name", detail: "The brand's website isn't on the first results page for a branded search. Add the brand name to the homepage title, add Organization schema and build branded links.", impact: 14 });
    } else if (f.ownedRank > 1) {
      out.push({ tone: "warn", title: `Website ranks #${f.ownedRank} for its own name`, detail: "A brand should own position one for its name. Strengthen homepage branding and internal links.", impact: 9 });
    }
    if (f.web2Count < 3) {
      out.push({ tone: "warn", title: "Few branded Web 2.0 properties", detail: `Only ${f.web2Count} branded Web 2.0 propert${f.web2Count === 1 ? "y" : "ies"} found. Branded properties on owned and trusted domains help the brand own its search results and feed AI answers.`, impact: 6 });
    }
    if (f.citationCount < 5) {
      out.push({ tone: "warn", title: "Thin citation coverage", detail: `${f.citationCount} directory citations appear on the brand search. Build consistent citations on major directories.`, impact: 7 });
    }
  }

  const m = r.maps;
  if (m) {
    if (!m.found) {
      out.push({ tone: "bad", title: "No Maps listing found", detail: `A search for "${m.query}" didn't return the brand. Verify the Google Business Profile and make sure the name matches.`, impact: 15 });
    } else {
      if (m.rank > 3) out.push({ tone: "warn", title: `Maps listing ranks #${m.rank}`, detail: "Outside the top 3 for its own brand search. Review categories, reviews and on-page location signals.", impact: 10 });
      const nap = m.napMatch;
      const off = (["name", "address", "phone", "website"] as const).filter((k) => !nap[k]);
      if (off.length) out.push({ tone: "warn", title: "Listing details don't match", detail: `The Maps listing's ${off.join(", ")} differ from the brand record. Inconsistent NAP weakens trust signals.`, impact: 8 });
      if (m.listing && m.listing.reviews < 25) out.push({ tone: "warn", title: "Low review count", detail: `${m.listing.reviews} reviews. Competitors in the area average more — set up a steady review request routine.`, impact: 6 });
    }
  }

  const a = r.ai;
  if (a) {
    if (a.mentionRate === 0) {
      out.push({ tone: "bad", title: "Not mentioned in AI answers", detail: "None of the AI Overview, AI Mode or Gemini answers checked mention the brand. Earn mentions on sources those answers cite: reviews, directories, local press and branded properties.", impact: 13 });
    } else if (a.mentionRate < 50) {
      out.push({ tone: "warn", title: `Mentioned in ${a.mentionRate}% of AI answers`, detail: "AI visibility is partial. Look at which sources the answers cite and get listed or featured there.", impact: 9 });
    } else {
      out.push({ tone: "good", title: `Mentioned in ${a.mentionRate}% of AI answers`, detail: "AI search surfaces already know this brand.", impact: 2 });
    }
    if (a.citationRate === 0 && brand.website) {
      out.push({ tone: "warn", title: "Website isn't cited by AI answers", detail: "Add clear, factual service and FAQ content so AI answers can cite the site directly.", impact: 7 });
    }
  }

  const b = r.backlinks;
  if (b) {
    if (b.referringDomains < 20) out.push({ tone: "warn", title: `${b.referringDomains} referring domains`, detail: "A thin link profile limits authority. Prioritize local, relevant and branded links.", impact: 8 });
    if (b.spamScore > 30) out.push({ tone: "bad", title: `High link spam score (${b.spamScore})`, detail: "Review low-quality links and disavow what you can't remove.", impact: 9 });
  }

  const ix = r.index;
  if (ix && ix.checked > 0 && ix.rate < 80) {
    const n = ix.checked - ix.indexed;
    out.push({ tone: ix.rate < 50 ? "bad" : "warn", title: `${n} URL${n > 1 ? "s" : ""} not indexed`, detail: "Profiles and backlinks that aren't indexed pass no value. Re-share them, link to them internally, and submit them for indexing.", impact: 10 });
  }

  return out.sort((x, y) => y.impact - x.impact);
}
