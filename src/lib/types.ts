// Mirrors services/gateway/internal/model. No vendor names anywhere.

export type Role = "admin" | "user";
export type Plan = "starter" | "growth" | "agency";
export type UserStatus = "active" | "suspended";
export type Module = "footprint" | "maps" | "ai" | "backlinks" | "index";
export type ScanStatus = "queued" | "running" | "done" | "failed";

export const MODULES: { id: Module; label: string; hint: string }[] = [
  { id: "footprint", label: "Brand footprint", hint: "Socials, Web 2.0s, citations on the brand search" },
  { id: "maps", label: "Maps presence", hint: "Listing rank, reviews and NAP consistency" },
  { id: "ai", label: "AI visibility", hint: "AI Overviews, AI Mode and Gemini answers" },
  { id: "backlinks", label: "Backlinks", hint: "Referring domains, authority and top links" },
  { id: "index", label: "Index check", hint: "Are profiles and backlinks indexed in Google" },
];

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  plan: Plan;
  status: UserStatus;
  paid: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface PlanPrice {
  plan: Plan;
  label: string;
  monthlyCents: number;
  brandLimit: number;
  scansPerMonth: number;
}

export interface Brand {
  id: string;
  ownerId: string;
  name: string;
  website: string;
  phone: string;
  address: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  category: string;
  keywords: string[];
  profiles: Record<string, string>;
  placeId?: string;
  latestScore?: number;
  lastScanAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type BrandDraft = Omit<Brand, "id" | "ownerId" | "createdAt" | "updatedAt" | "latestScore" | "lastScanAt">;

export interface BusinessMatch {
  title: string;
  category: string;
  address: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  phone: string;
  url: string;
  domain: string;
  rating: number;
  reviews: number;
  placeId: string;
}

export interface FoundProperty {
  kind: "social" | "web2" | "citation" | "owned" | "press" | "other";
  platform: string;
  url: string;
  title: string;
  position: number;
}

export interface FootprintResult {
  query: string;
  totalResults: number;
  ownedRank: number;
  properties: FoundProperty[];
  socialsFound: string[] | null;
  socialsMissing: string[] | null;
  web2Count: number;
  citationCount: number;
  brandSerpOwned: number;
}

export interface MapsListing {
  position: number;
  name: string;
  address: string;
  phone: string;
  website: string;
  rating: number;
  reviews: number;
  category: string;
  placeId: string;
  isBrand: boolean;
}

export interface MapsResult {
  query: string;
  found: boolean;
  rank: number;
  listing?: MapsListing;
  napMatch: { name: boolean; address: boolean; phone: boolean; website: boolean };
  competitors: MapsListing[];
}

export interface AISurfaceResult {
  surface: "ai_overview" | "ai_mode" | "gemini";
  prompt: string;
  mentioned: boolean;
  cited: boolean;
  excerpt: string;
  citations: string[];
  error?: string;
}

export interface AIResult {
  checks: AISurfaceResult[];
  mentionRate: number;
  citationRate: number;
  llmMentions: number;
}

export interface BacklinksResult {
  domain: string;
  backlinks: number;
  referringDomains: number;
  domainRank: number;
  spamScore: number;
  top: { from: string; to: string; anchor: string; dofollow: boolean; firstSeen: string }[];
}

export interface IndexResult {
  checked: number;
  indexed: number;
  rate: number;
  urls: { url: string; kind: string; indexed: boolean; error?: string }[];
}

export interface ScoreBreakdown {
  footprint: number;
  maps: number;
  ai: number;
  backlinks: number;
  index: number;
  total: number;
}

export interface ScanResults {
  footprint?: FootprintResult;
  maps?: MapsResult;
  ai?: AIResult;
  backlinks?: BacklinksResult;
  index?: IndexResult;
  breakdown?: ScoreBreakdown;
  errors?: Partial<Record<Module, string>>;
}

export interface Scan {
  id: string;
  brandId: string;
  ownerId: string;
  status: ScanStatus;
  modules: Module[];
  progress: number;
  score?: number;
  results?: ScanResults;
  error?: string;
  createdAt: string;
  finishedAt?: string;
  brandName?: string;
}

export interface Dashboard {
  brandCount: number;
  averageScore: number;
  scansThisMonth: number;
  plan: PlanPrice;
  canScan: boolean;
  recentScans: Scan[];
  brands: Brand[];
}
