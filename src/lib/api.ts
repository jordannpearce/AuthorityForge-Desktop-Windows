import type { CallReport, RecLink, ImportableNumber, UsageKind, UsageStatus, AdminCredits, CreditQuote, CreditRun, CreditSettings, ContentPlan, ContentPlanSummary, MonthPlanRequest, PlanKind, PhotoFolder, GitHubStatus, GitHubRepo, SiteModel, SiteFamily, SiteBrief, WebSite, SiteMessage, PushResult, Pricing, AdminApis, ApiRouting, UserApis, SiteDetails, AdminBilling, DraftShare, ReportSection, LocalKind, LocalScan, LocalScanLite, LocalTrack, BillingInfo, BillingSettings, QueryIn, Suggestion, TrackSchedule,
  AgencyClient, AgencyService, OrderContact, Deliverable, EmailSender, MentionScan, ServiceItem, ServiceOrder,
  IdeasResult, MediaItem, PlanRequest, Post, PostTarget, PublishConnection, StudioLimits,
  BrandGoogle, SearchPerf, SiteAnalytics, BrandPhone, PhoneCall, TextThread, TextMessage, TrackingNumber, LedgerEntry, PhoneRatesPublic, AdminPhone, PhoneRates, AvailableNumber, CallAnalysis, CallFlow, FlowNode, PhoneAudio, OwnSignalWire,
  AdminBrand, AppConfig, BrandGsc, Compare, Draft, GoogleConnection, GscInspection, WriteRequest, Audit, BacklinkCheck, Backlink, Brand, BrandBundle, BrandDraft, Business, CheckResult, City,
  CrawlPage, CrawlRun, Dashboard, Footprint, IndexBatch, IndexSubmit, KeyProvider, KeyStatus, LinksResponse, Me, Order,
  Plan, Preflight, Property, QueueLink, RankCheck, RefDomain, Scan, SerpCrawl, Share, User, Visibility, SiteTemplate } from "./types";
import { appVersion, secureStore } from "./secure";

/** This app's version, sent with every request so admins can see who is on which version. */
let appVer: string | null = null;
const appVerReady = appVersion().then((v) => { appVer = v; }, () => { appVer = ""; });

const DEFAULT_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "https://api.authorityforge.org";
const URL_KEY = "af.apiUrl";

export function apiUrl(): string {
  try {
    return localStorage.getItem(URL_KEY) || DEFAULT_URL;
  } catch {
    return DEFAULT_URL;
  }
}

export function setApiUrl(url: string | null) {
  if (url && url.trim()) localStorage.setItem(URL_KEY, url.trim().replace(/\/+$/, ""));
  else localStorage.removeItem(URL_KEY);
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public quote?: CreditQuote) {
    super(message);
  }
}

/** Shows a run's price; resolves with the most the user agreed to pay (cents), or null to cancel. */
type QuoteHandler = (q: CreditQuote, message: string) => Promise<number | null>;
let onQuote: QuoteHandler | null = null;
export function setQuoteHandler(fn: QuoteHandler | null) {
  onQuote = fn;
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export async function loadToken(): Promise<string | null> {
  token = await secureStore.get();
  return token;
}

export async function setToken(t: string | null) {
  token = t;
  if (t) await secureStore.set(t);
  else await secureStore.clear();
}

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function raw(method: string, path: string, body?: unknown, extra?: Record<string, string>): Promise<Response> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (appVer === null) await appVerReady;
  if (appVer && token) headers["X-App-Version"] = appVer;
  let res: Response;
  try {
    res = await fetch(apiUrl() + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "Can't reach AuthorityForge. Check your internet connection.");
  }
  if (!res.ok) {
    const text = await res.text();
    let msg = `Request failed (${res.status}).`;
    let quote: CreditQuote | undefined;
    try {
      const j = JSON.parse(text) as { error?: string; quote?: CreditQuote };
      msg = j.error ?? msg;
      quote = j.quote;
    } catch {
      /* non-JSON error */
    }
    if (res.status === 401 && path !== "/v1/auth/login") onUnauthorized?.();
    throw new ApiError(res.status, msg, quote);
  }
  return res;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await raw(method, path, body);
  } catch (e) {
    // a paid run: show the price, and run it once the user agrees (topping up first if needed)
    if (!(e instanceof ApiError) || e.status !== 402 || !e.quote || !onQuote) throw e;
    const accept = await onQuote(e.quote, e.message);
    if (accept === null) throw new ApiError(0, "Cancelled.");
    res = await raw(method, path, body, { "X-AF-Credit-Accept": String(accept) });
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** Fetch an authenticated file and hand it to the browser/WebView download flow. */
export async function download(path: string, fallbackName: string) {
  const res = await raw("GET", path);
  const disp = res.headers.get("Content-Disposition") ?? "";
  const name = /filename="?([^";]+)"?/i.exec(disp)?.[1] ?? fallbackName;
  await saveFile(await res.blob(), name);
}

/** Saves a file the app made: in the Windows app straight to the download folder (or where the
 * user picks, when they chose "ask"), elsewhere through the browser. */
export async function saveFile(blob: Blob, name: string): Promise<string | null> {
  const { saveDownload } = await import("./downloads");
  return saveDownload(blob, name);
}

const mediaCache = new Map<number, Promise<string>>();
/** Generated / uploaded media as an object URL (needs the auth header). */
export function mediaUrl(id: number): Promise<string> {
  let p = mediaCache.get(id);
  if (!p) {
    p = raw("GET", `/v1/media/${id}`).then((r) => r.blob()).then((b) => URL.createObjectURL(b));
    p.catch(() => mediaCache.delete(id));
    mediaCache.set(id, p);
  }
  return p;
}

/** Upload a photo or video file to a brand's media library. */
export async function uploadMedia(brandId: number, file: File, folder = ""): Promise<{ id: number; kind: string; mime: string; size: number }> {
  return uploadFile(`/v1/brands/${brandId}/media?name=${encodeURIComponent(file.name)}${folder ? `&folder=${encodeURIComponent(folder)}` : ""}`, file);
}

/** Upload a recording (MP3 or WAV) for a brand's call flows. */
export async function uploadPhoneAudio(brandId: number, file: File): Promise<{ id: number; name: string; mime: string; size: number }> {
  const type = file.type || (/\.wav$/i.test(file.name) ? "audio/wav" : "audio/mpeg");
  return uploadFile(`/v1/brands/${brandId}/phone/audio?name=${encodeURIComponent(file.name.replace(/\.[^.]+$/, ""))}`, file, type);
}

async function uploadFile<T>(path: string, file: File, type?: string): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": type || file.type || "application/octet-stream" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${apiUrl()}${path}`, { method: "POST", headers, body: file });
  } catch {
    throw new ApiError(0, "The upload didn't reach AuthorityForge. Check your connection.");
  }
  const text = await res.text();
  if (!res.ok) {
    let msg = `Upload failed (${res.status}).`;
    try { msg = (JSON.parse(text) as { error?: string }).error ?? msg; } catch { /* ignore */ }
    if (res.status === 401) onUnauthorized?.();
    throw new ApiError(res.status, msg);
  }
  return JSON.parse(text);
}

const shotCache = new Map<number, Promise<string>>();
/** Screenshot as an object URL (shots need the auth header). */
export function shotUrl(id: number): Promise<string> {
  let p = shotCache.get(id);
  if (!p) {
    p = raw("GET", `/v1/shots/${id}`).then((r) => r.blob()).then((b) => URL.createObjectURL(b));
    p.catch(() => shotCache.delete(id));
    shotCache.set(id, p);
  }
  return p;
}

const q = (params: Record<string, string | number | boolean | undefined | null>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : "";
};

type Paged<T> = { total: number; items: T[] };
const B = (id: number) => `/v1/brands/${id}`;

export const api = {
  // account
  pricing: () => request<Pricing>("GET", "/v1/pricing"),
  // Web Designer + GitHub
  github: () => request<GitHubStatus>("GET", "/v1/github"),
  githubConnect: () => request<{ url: string }>("GET", "/v1/github/connect"),
  githubToken: (token: string) => request<GitHubStatus>("PUT", "/v1/github", { token }),
  githubDisconnect: () => request<GitHubStatus>("DELETE", "/v1/github"),
  githubRepos: (user?: string) => request<{ repos: GitHubRepo[] }>("GET", `/v1/github/repos${user ? q({ user }) : ""}`),
  githubCreateRepo: (name: string, description: string, priv: boolean) => request<{ repo: GitHubRepo }>("POST", "/v1/github/repos", { name, description, private: priv }),
  siteModels: () => request<{ models: SiteModel[]; families?: SiteFamily[] }>("GET", "/v1/sites/models"),
  siteTemplates: () => request<{ templates: SiteTemplate[] }>("GET", "/v1/sites/templates"),
  sites: (brandId: number) => request<{ sites: WebSite[] }>("GET", `/v1/brands/${brandId}/sites`),
  createSite: (brandId: number, body: { name: string; model: string; brief: SiteBrief }) => request<{ site: WebSite }>("POST", `/v1/brands/${brandId}/sites`, body),
  site: (id: number) => request<{ site: WebSite; messages: SiteMessage[] }>("GET", `/v1/sites/${id}`),
  renameSite: (id: number, name: string) => request<{ ok: boolean }>("PATCH", `/v1/sites/${id}`, { name }),
  deleteSite: (id: number) => request<{ ok: boolean }>("DELETE", `/v1/sites/${id}`),
  chatSite: (id: number, message: string, model: string, page: string) => request<{ ok: boolean }>("POST", `/v1/sites/${id}/chat`, { message, model, page }),
  undoSite: (id: number) => request<{ ok: boolean }>("POST", `/v1/sites/${id}/undo`),
  pauseSite: (id: number) => request<{ ok: boolean }>("POST", `/v1/sites/${id}/pause`),
  stopSite: (id: number) => request<{ ok: boolean }>("POST", `/v1/sites/${id}/stop`),
  resumeSite: (id: number, model = "") => request<{ ok: boolean }>("POST", `/v1/sites/${id}/resume`, { model }),
  saveSiteFile: (id: number, path: string, content: string) => request<{ ok: boolean }>("PUT", `/v1/sites/${id}/files`, { path, content }),
  pushSite: (id: number, body: { repo?: string; create?: string; private?: boolean; branch?: string; message?: string; pages?: boolean }) => request<PushResult>("POST", `/v1/sites/${id}/push`, body),
  login: (email: string, password: string) => request<Me & { token: string }>("POST", "/v1/auth/login", { email, password }),
  me: () => request<Me>("GET", "/v1/me"),
  changePassword: (current: string, next: string) => request<{ ok: boolean; token: string }>("POST", "/v1/me/password", { current, next }),
  config: () => request<AppConfig>("GET", "/v1/config"),
  plans: () => request<Plan[]>("GET", "/v1/plans"),
  dashboard: () => request<Dashboard>("GET", "/v1/dashboard"),
  businessSearch: (text: string) => request<{ results: Business[] }>("GET", `/v1/business-search${q({ q: text })}`),
  cities: (text: string, state?: string) => request<{ cities: City[] }>("GET", `/v1/cities${q({ q: text, state })}`),

  // own API keys
  keys: () => request<{ allowed: boolean; providers?: KeyProvider[]; keys?: KeyStatus[]; blocked?: Record<string, boolean>; unavailable?: Record<string, boolean>; support?: string }>("GET", "/v1/me/keys"),
  saveKey: (provider: string, fields: Record<string, string>) => request<{ keys: KeyStatus[] }>("PUT", `/v1/me/keys/${provider}`, fields),
  toggleKey: (provider: string, enabled: boolean) => request<unknown>("PATCH", `/v1/me/keys/${provider}`, { enabled }),
  deleteKey: (provider: string) => request<unknown>("DELETE", `/v1/me/keys/${provider}`),
  testKey: (provider: string) => request<{ ok: boolean; message: string }>("POST", `/v1/me/keys/${provider}/test`),

  // mentions
  mentions: (id: number) => request<{ scan: MentionScan | null; createdAt: string | null; kinds: Record<string, string> }>("GET", `${B(id)}/mentions`),
  scanMentions: (id: number) => request<{ scan: MentionScan; createdAt: string; kinds: Record<string, string> }>("POST", `${B(id)}/mentions`),

  // order center
  services: () => request<{ services: ServiceItem[]; categories: Record<string, string>; seller?: { name: string; email: string } }>("GET", "/v1/services"),
  orders: (id: number) => request<{ orders: ServiceOrder[] }>("GET", `${B(id)}/orders`),
  placeOrder: (id: number, body: { serviceId: number; inputs: Record<string, string>; notes: string; quantity?: number; contact: OrderContact }) => request<{ order: ServiceOrder }>("POST", `${B(id)}/orders`, body),
  cancelOrder: (id: number, oid: number) => request<unknown>("POST", `${B(id)}/orders/${oid}/cancel`),
  adminServices: () => request<{ services: ServiceItem[]; categories: Record<string, string>; packages: Record<string, { Label: string }>; propertyKinds: Record<string, string> }>("GET", "/v1/admin/services"),
  adminCreateService: (body: Partial<ServiceItem>) => request<ServiceItem>("POST", "/v1/admin/services", body),
  adminUpdateService: (sid: number, body: Partial<ServiceItem>) => request<ServiceItem>("PATCH", `/v1/admin/services/${sid}`, body),
  adminDeleteService: (sid: number) => request<unknown>("DELETE", `/v1/admin/services/${sid}`),
  adminServiceOrders: (status?: string) => request<{ orders: ServiceOrder[]; statuses: string[] }>("GET", `/v1/admin/service-orders${q({ status })}`),
  adminUpdateServiceOrder: (oid: number, body: { status?: string; adminNotes?: string; deliverables?: Deliverable[] }) => request<{ order: ServiceOrder }>("PATCH", `/v1/admin/service-orders/${oid}`, body),

  agencyServices: () => request<{ services: AgencyService[]; categories: Record<string, string> }>("GET", "/v1/agency/services"),
  agencySetPrice: (sid: number, price: string, hidden: boolean) => request<unknown>("PUT", `/v1/agency/services/${sid}`, { price, hidden }),
  agencyOrders: (status?: string) => request<{ orders: ServiceOrder[]; statuses: string[] }>("GET", `/v1/agency/orders${q({ status })}`),
  agencyUpdateOrder: (oid: number, body: { status?: string; adminNotes?: string; deliverables?: Deliverable[] }) => request<{ order: ServiceOrder }>("PATCH", `/v1/agency/orders/${oid}`, body),
  agencyClients: () => request<{ clients: AgencyClient[] }>("GET", "/v1/agency/clients"),

  // email sending
  emailSender: () => request<EmailSender>("GET", "/v1/me/email-sender"),
  saveEmailSender: (body: { apiKey: string; from: string; replyTo: string }) => request<EmailSender>("PUT", "/v1/me/email-sender", body),
  deleteEmailSender: () => request<EmailSender>("DELETE", "/v1/me/email-sender"),
  testEmailSender: () => request<EmailSender>("POST", "/v1/me/email-sender/test"),

  // content studio
  posts: (id: number) => request<{ posts: Post[]; limits: StudioLimits }>("GET", `${B(id)}/posts`),
  post: (id: number, pid: number) => request<Post>("GET", `${B(id)}/posts/${pid}`),
  postIdeas: (id: number, keywords: string[], location: string) => request<IdeasResult>("POST", `${B(id)}/posts/ideas`, { keywords, location }),
  planPost: (id: number, body: PlanRequest) => request<Post>("POST", `${B(id)}/posts/plan`, body),
  createPost: (id: number, kind: "reel" | "gbp" | "photo") => request<Post>("POST", `${B(id)}/posts`, { kind }),
  updatePost: (id: number, pid: number, body: Partial<Pick<Post, "title" | "caption" | "hashtags" | "script" | "settings">> & { mediaId?: number | null; imageId?: number | null }) =>
    request<Post>("PATCH", `${B(id)}/posts/${pid}`, body),
  deletePost: (id: number, pid: number) => request<unknown>("DELETE", `${B(id)}/posts/${pid}`),
  generatePost: (id: number, pid: number, engine?: string) => request<Post>("POST", `${B(id)}/posts/${pid}/generate`, { engine }),
  publishPost: (id: number, pid: number, targets: PostTarget[], at?: string) => request<Post>("POST", `${B(id)}/posts/${pid}/publish`, { targets, at }),
  unschedulePost: (id: number, pid: number) => request<Post>("POST", `${B(id)}/posts/${pid}/unschedule`),
  contentPlans: (id: number) => request<{ plans: ContentPlanSummary[] }>("GET", `${B(id)}/plans`),
  createContentPlan: (id: number, body: MonthPlanRequest) => request<ContentPlan>("POST", `${B(id)}/plans`, body),
  contentPlan: (id: number, pid: number) => request<ContentPlan>("GET", `${B(id)}/plans/${pid}`),
  deleteContentPlan: (id: number, pid: number) => request<{ ok: boolean }>("DELETE", `${B(id)}/plans/${pid}`),
  approveContentPlan: (id: number, pid: number, body: { items?: number[]; targets: Partial<Record<PlanKind, PostTarget[]>> }) => request<ContentPlan>("POST", `${B(id)}/plans/${pid}/approve`, body),
  updatePlanItem: (id: number, pid: number, iid: number, body: { plannedFor?: string; skip?: boolean }) => request<ContentPlan>("PATCH", `${B(id)}/plans/${pid}/items/${iid}`, body),
  rewritePlanItem: (id: number, pid: number, iid: number, topic = "") => request<ContentPlan>("POST", `${B(id)}/plans/${pid}/items/${iid}/rewrite`, { topic }),
  media: (id: number) => request<MediaItem[]>("GET", `${B(id)}/media`),
  deleteMedia: (id: number, mid: number) => request<unknown>("DELETE", `${B(id)}/media/${mid}`),
  brandPhotos: (id: number) => request<{ folders: PhotoFolder[]; photos: MediaItem[] }>("GET", `${B(id)}/media?folders=1`),
  updateMedia: (id: number, mid: number, body: { folder?: string; label?: string }) => request<{ ok: boolean }>("PATCH", `${B(id)}/media/${mid}`, body),
  publishConnections: () => request<{ connections: PublishConnection[]; google: boolean; meta: boolean }>("GET", "/v1/publish/connections"),
  publishConnect: (platform: "google" | "meta") => request<{ url: string }>("GET", `/v1/publish/connect/${platform}`),
  refreshConnection: (cid: number) => request<PublishConnection>("POST", `/v1/publish/connections/${cid}/refresh`),
  deleteConnection: (cid: number) => request<unknown>("DELETE", `/v1/publish/connections/${cid}`),

  // Google Search Console
  googleConnect: (brandId?: number) => request<{ url: string }>("GET", `/v1/google/connect${q({ brand: brandId })}`),
  googleConnections: () => request<{ connections: GoogleConnection[]; oauth: boolean; serviceAccount: string }>("GET", "/v1/google/connections"),
  deleteGoogleConnection: (cid: number) => request<unknown>("DELETE", `/v1/google/connections/${cid}`),
  brandGsc: (id: number, connection?: string) => request<BrandGsc>("GET", `${B(id)}/gsc${q({ connection })}`),
  saveBrandGsc: (id: number, connection: string, property: string) =>
    request<{ ok: boolean; test?: { url: string; indexed: boolean; inspection: GscInspection } }>("PUT", `${B(id)}/gsc`, { connection, property }),

  // brands
  brands: (all = false) => request<{ brands: Brand[] }>("GET", `/v1/brands${all ? "?all=1" : ""}`),
  brand: (id: number) => request<BrandBundle>("GET", B(id)),
  createBrand: (b: BrandDraft) => request<{ brand: Brand }>("POST", "/v1/brands", b),
  updateBrand: (id: number, b: BrandDraft) => request<{ brand: Brand }>("PATCH", B(id), b),
  deleteBrand: (id: number) => request<{ ok: boolean }>("DELETE", B(id)),

  runCheck: (id: number) => request<{ audit: Audit; result: CheckResult }>("POST", `${B(id)}/check`),

  startScan: (id: number) => request<{ scan: Scan }>("POST", `${B(id)}/scan`),
  scan: (id: number) => request<{ scan: Scan | null }>("GET", `${B(id)}/scan`),
  pullLinks: (id: number) => request<{ added: number; citations: number }>("POST", `${B(id)}/scan/pull-links`),
  orderCitations: (id: number, body: { package: string; subCategoryId?: number; description?: string; notes?: string }) =>
    request<{ order: Order; note: string }>("POST", `${B(id)}/citations`, body),
  syncCitations: (id: number) => request<{ sync: { total: number; live: number; pending: number } }>("POST", `${B(id)}/citations/sync`),
  listingCategories: (text: string) => request<{ categories: { id: number; name: string; label?: string }[] }>("GET", `/v1/listing-categories${q({ q: text })}`),
  requestProperty: (id: number, kind: string, notes: string) => request<{ property: Property }>("POST", `${B(id)}/properties`, { kind, notes }),

  footprint: (id: number) => request<{ footprint: Footprint }>("POST", `${B(id)}/footprint`),

  startBacklinks: (id: number) => request<{ check: BacklinkCheck }>("POST", `${B(id)}/backlinks`),
  backlinks: (id: number) => request<{ check: BacklinkCheck | null }>("GET", `${B(id)}/backlinks`),
  backlinkRows: (id: number, p: { q?: string; type?: string; sort?: string; limit?: number; offset?: number }) =>
    request<Paged<Backlink>>("GET", `${B(id)}/backlinks/links${q(p)}`),
  referringDomains: (id: number, p: { q?: string; limit?: number; offset?: number }) =>
    request<Paged<RefDomain>>("GET", `${B(id)}/backlinks/domains${q(p)}`),

  startCrawl: (id: number, body: { maxPages?: number; indexCheck?: boolean }) => request<{ crawl: CrawlRun }>("POST", `${B(id)}/crawl`, body),
  crawl: (id: number) => request<{ crawl: CrawlRun | null }>("GET", `${B(id)}/crawl`),
  crawlPages: (id: number, p: { q?: string; problem?: string; indexed?: string; status?: string; sort?: string; cflag?: string; ptype?: string; intent?: string; limit?: number; offset?: number }) =>
    request<Paged<CrawlPage>>("GET", `${B(id)}/crawl/pages${q(p)}`),
  crawlIndexSubmit: (id: number) => request<IndexSubmit>("POST", `${B(id)}/crawl/index-submit`, {}),

  startContentAudit: (id: number, semantic: boolean, engine?: string, maxPages?: number) => request<{ crawl: CrawlRun }>("POST", `${B(id)}/crawl/content`, { maxPages, semantic, engine }),
  write: (id: number, body: WriteRequest) => request<{ draft: Draft }>("POST", `${B(id)}/content/write`, body),
  drafts: (id: number) => request<{ drafts: Draft[]; kinds: Record<string, string> }>("GET", `${B(id)}/content/drafts`),
  createImages: (id: number, body: { prompt: string; aspect: string; count: number; model?: string; folder?: string }) => request<{ images: MediaItem[] }>("POST", `${B(id)}/studio/images`, body),
  siteDetails: (url: string) => request<{ details: SiteDetails }>("POST", "/v1/site-details", { url }),
  optimizeCompare: (id: number, cid: number, skip: string[]) => request<{ draft: Draft }>("POST", `${B(id)}/content/compare/${cid}/optimize`, { skip }),
  draft: (id: number, did: number) => request<{ draft: Draft }>("GET", `${B(id)}/content/drafts/${did}`),
  saveDraft: (id: number, did: number, body: { title?: string; output?: string }) => request<{ draft: Draft }>("PATCH", `${B(id)}/content/drafts/${did}`, body),
  deleteDraft: (id: number, did: number) => request<unknown>("DELETE", `${B(id)}/content/drafts/${did}`),
  draftShares: (id: number, did: number) => request<{ shares: DraftShare[] }>("GET", `${B(id)}/content/drafts/${did}/shares`),
  createDraftShare: (id: number, did: number, body: { doc: unknown; days: number }) => request<{ share: DraftShare }>("POST", `${B(id)}/content/drafts/${did}/shares`, body),
  updateDraftShare: (id: number, did: number, sid: number, body: { doc: unknown }) => request<{ share: DraftShare }>("PUT", `${B(id)}/content/drafts/${did}/shares/${sid}`, body),
  reviewDraft: (id: number, did: number, status: "draft" | "ready") => request<{ draft: Draft }>("POST", `${B(id)}/content/drafts/${did}/review`, { status }),
  sendDraftShare: (id: number, did: number, sid: number, body: { to: string[]; message: string }) => request<{ sent: number }>("POST", `${B(id)}/content/drafts/${did}/shares/${sid}/send`, body),
  revokeDraftShare: (id: number, did: number, sid: number) => request<{ ok: boolean }>("DELETE", `${B(id)}/content/drafts/${did}/shares/${sid}`),
  reportSections: (id: number) => request<{ sections: ReportSection[]; source: "brand" | "default" }>("GET", `${B(id)}/report/sections`),
  saveReportSections: (id: number, body: { sections?: Record<string, boolean>; reset?: boolean }) =>
    request<{ sections: ReportSection[]; source: "brand" | "default" }>("PUT", `${B(id)}/report/sections`, body),
  saveReportDefaults: (sections: Record<string, boolean>) => request<{ sections: ReportSection[] }>("PUT", "/v1/admin/report-sections", { sections }),
  local: (id: number) => request<{ center: { lat: number; lng: number; source: string } | null; tracks: LocalTrack[]; ready: { grid: boolean; search: boolean; aio: boolean; aimode: boolean }; settings?: { aiSource: string; mapsSource?: string; customerMapsScans?: number }; mapsSources?: { primary: boolean; google: boolean }; mapsQuota?: { limit: number; used: number; unlimited: boolean } }>("GET", `${B(id)}/local`),
  localScan: (id: number, sid: number) => request<{ scan: LocalScan }>("GET", `${B(id)}/local/scans/${sid}`),
  localTrackScans: (id: number, tid: number) => request<{ scans: LocalScanLite[] }>("GET", `${B(id)}/local/tracks/${tid}/scans`),
  addLocalTracks: (id: number, body: { kind: LocalKind; texts: string[]; size: number; spacingKm: number; lat?: number; lng?: number; schedule: string; run: boolean }) =>
    request<{ tracks: LocalTrack[]; queued: number }>("POST", `${B(id)}/local/tracks`, body),
  updateLocalTrack: (id: number, tid: number, body: { size?: number; spacingKm?: number; lat?: number; lng?: number; resetCenter?: boolean; schedule?: string; active?: boolean; text?: string }) =>
    request<{ track: LocalTrack }>("PATCH", `${B(id)}/local/tracks/${tid}`, body),
  deleteLocalTrack: (id: number, tid: number) => request<{ ok: boolean }>("DELETE", `${B(id)}/local/tracks/${tid}`),
  runLocal: (id: number, body: { trackIds?: number[]; kind?: LocalKind }) => request<{ queued: number }>("POST", `${B(id)}/local/run`, body),
  deleteLocalScan: (id: number, sid: number) => request<{ ok: boolean }>("DELETE", `${B(id)}/local/scans/${sid}`),
  localSettings: (aiSource: string) => request<{ settings: { aiSource: string } }>("PUT", "/v1/admin/local-settings", { aiSource }),
  localMapsSource: (mapsSource: string) => request<{ settings: { aiSource: string; mapsSource: string } }>("PUT", "/v1/admin/local-settings", { mapsSource }),
  localCustomerScans: (n: number) => request<{ settings: { customerMapsScans?: number } }>("PUT", "/v1/admin/local-settings", { customerMapsScans: n }),
  compares: (id: number) => request<{ compares: Compare[] }>("GET", `${B(id)}/content/compare`),
  compare: (id: number, cid: number) => request<{ compare: Compare }>("GET", `${B(id)}/content/compare/${cid}`),
  startCompare: (id: number, body: { keyword: string; location?: string; target?: string; depth?: number; semantic?: boolean; authority?: boolean; engine?: string }) =>
    request<{ compare: Compare }>("POST", `${B(id)}/content/compare`, body),

  startSerpCrawl: (id: number, queries: string[]) => request<{ crawl: SerpCrawl }>("POST", `${B(id)}/serp-crawl`, { queries }),
  serpCrawl: (id: number) => request<{ crawl: SerpCrawl | null }>("GET", `${B(id)}/serp-crawl`),

  visibility: (id: number) => request<Visibility>("GET", `${B(id)}/visibility`),
  saveQueries: (id: number, body: { serp: string[]; ai: string[]; serviceCities?: string[]; proxyLocation?: string }) =>
    request<Visibility>("PUT", `${B(id)}/visibility/queries`, body),
  runVisibility: (id: number, body: { kind?: string; engines?: string[]; queryIds?: number[]; location?: string }) =>
    request<{ queued: number; skipped?: number }>("POST", `${B(id)}/visibility/run`, body),
  addQueries: (id: number, kind: "serp" | "ai", items: QueryIn[]) => request<Visibility>("POST", `${B(id)}/visibility/queries/add`, { kind, items }),
  bulkQueries: (id: number, ids: number[], action: "delete" | "pause" | "resume" | "group", group?: string) =>
    request<Visibility>("POST", `${B(id)}/visibility/queries/bulk`, { ids, action, group }),
  suggest: (id: number, type: "prompts" | "keywords" | "fanout", seeds?: string[], refresh?: boolean) =>
    request<{ items: Suggestion[] }>("GET", `${B(id)}/visibility/suggest?type=${type}${seeds?.length ? `&seeds=${encodeURIComponent(seeds.join(","))}` : ""}${refresh ? "&refresh=1" : ""}`),
  saveSchedule: (id: number, s: TrackSchedule) => request<Visibility>("PUT", `${B(id)}/visibility/schedule`, s),
  history: (id: number, qid: number) => request<{ checks: RankCheck[] }>("GET", `${B(id)}/visibility/history/${qid}`),

  links: (id: number, group?: string) => request<LinksResponse>("GET", `${B(id)}/links${q({ group })}`),
  syncLinks: (id: number, force = false) => request<LinksResponse & { collected: number; checked: number }>("POST", `${B(id)}/links/sync${force ? "?force=1" : ""}`),
  addLinks: (id: number, urls: string[], label: string) => request<{ added: number }>("POST", `${B(id)}/links`, { urls, label }),
  indexCheckLinks: (id: number, ids: number[], force = false) => request<{ checked: number; indexed: number; skipped: number }>("POST", `${B(id)}/links/index-check`, { ids, force }),
  deleteLink: (id: number, linkId: number) => request<unknown>("DELETE", `${B(id)}/links/${linkId}`),

  shares: (id: number) => request<{ shares: Share[] }>("GET", `${B(id)}/report/shares`),
  createShare: (id: number, days: number) => request<{ share: Share }>("POST", `${B(id)}/report/shares`, { days }),
  revokeShare: (id: number, sid: number) => request<unknown>("DELETE", `${B(id)}/report/shares/${sid}`),
  emailReport: (id: number, body: { to: string[]; message: string; link: boolean; days: number }) =>
    request<{ sent: number; link: string }>("POST", `${B(id)}/report/email`, body),

  // brand social accounts
  // Search Console & Analytics
  brandGoogle: (id: number, accounts = false) => request<BrandGoogle>("GET", `${B(id)}/google${accounts ? "?accounts=1" : ""}`),
  brandGoogleConnect: (id: number, kind: "gsc" | "ga") => request<{ url: string }>("GET", `${B(id)}/google/connect/${kind}`),
  googleUse: (id: number, kind: "gsc" | "ga", accountId: string) => request<{ ok: boolean }>("PUT", `${B(id)}/google/${kind}`, { accountId }),
  googleDisconnect: (id: number, kind: "gsc" | "ga") => request<{ ok: boolean }>("DELETE", `${B(id)}/google/${kind}`),
  searchPerf: (id: number, days: number) => request<SearchPerf>("GET", `${B(id)}/google/search?days=${days}`),
  siteAnalytics: (id: number, days: number) => request<SiteAnalytics>("GET", `${B(id)}/google/analytics?days=${days}`),
  // call tracking & SMS
  phone: (id: number) => request<BrandPhone>("GET", `${B(id)}/phone`),
  phoneAvailable: (id: number, areaCode: string, contains = "") => request<{ numbers: AvailableNumber[] }>("GET", `${B(id)}/phone/available?areaCode=${encodeURIComponent(areaCode)}&contains=${encodeURIComponent(contains)}`),
  importableNumbers: (id: number) => request<{ numbers: ImportableNumber[] }>("GET", `${B(id)}/phone/import`),
  importNumbers: (id: number, body: { ids: string[]; forwardTo: string; label?: string; recording: boolean; transcription: boolean; sms: boolean }) =>
    request<{ numbers: TrackingNumber[] }>("POST", `${B(id)}/phone/import`, body),
  buyNumber: (id: number, body: { phone?: string; areaCode?: string; label: string; forwardTo: string; recording: boolean; transcription: boolean; sms: boolean }) =>
    request<TrackingNumber>("POST", `${B(id)}/phone/numbers`, body),
  placeCall: (id: number, body: { numberId: number; to: string }) => request<PhoneCall>("POST", `${B(id)}/phone/calls`, body),
  phonePlanCheckout: () => request<{ url: string }>("POST", "/v1/me/phone-plan"),
  mySignalWire: () => request<OwnSignalWire>("GET", "/v1/me/signalwire"),
  saveMySignalWire: (body: { project: string; token: string; space: string }) => request<OwnSignalWire>("PUT", "/v1/me/signalwire", body),
  deleteMySignalWire: () => request<OwnSignalWire>("DELETE", "/v1/me/signalwire"),
  updateNumber: (id: number, nid: number, body: { label?: string; forwardTo?: string; recording?: boolean; transcription?: boolean; sms?: boolean; callerId?: "caller" | "tracking" }) =>
    request<TrackingNumber>("PATCH", `${B(id)}/phone/numbers/${nid}`, body),
  releaseNumber: (id: number, nid: number) => request<{ ok: boolean }>("DELETE", `${B(id)}/phone/numbers/${nid}`),
  calls: (id: number, number?: number) => request<{ calls: PhoneCall[] }>("GET", `${B(id)}/phone/calls${number ? `?number=${number}` : ""}`),
  callRecording: (id: number, cid: number) => request<{ url: string }>("GET", `${B(id)}/phone/calls/${cid}/recording`),
  callRecordings: (id: number, cid: number) => request<{ recordings: RecLink[] }>("GET", `${B(id)}/phone/calls/${cid}/recordings`),
  callReport: (id: number, body: { from: string; to: string; tz: string; numberId?: number; transcripts: boolean; recordings: boolean; emails?: string[]; send?: boolean }) =>
    request<CallReport & { sent?: boolean }>("POST", `${B(id)}/phone/report`, body),
  callTranscript: (id: number, cid: number) => request<{ text: string }>("GET", `${B(id)}/phone/calls/${cid}/transcript`),
  brandUsage: (id: number) => request<{ usage: Record<UsageKind, UsageStatus>; balance: number }>("GET", `${B(id)}/usage`),
  analyzeCall: (id: number, cid: number) => request<CallAnalysis>("POST", `${B(id)}/phone/calls/${cid}/analyze`),
  retryIntake: (id: number, cid: number) => request<{ ok: boolean }>("POST", `${B(id)}/phone/calls/${cid}/intake-retry`),
  saveFlow: (id: number, nid: number, flow: CallFlow) => request<{ flow: CallFlow }>("PUT", `${B(id)}/phone/numbers/${nid}/flow`, flow),
  flowScript: (id: number, body: { numberId: number; writer: string; target: "flow" | "intake"; brief: string; voice: string }) =>
    request<{ target: string; result: CallFlow | FlowNode }>("POST", `${B(id)}/phone/flow-script`, body),
  phoneAudio: (id: number) => request<{ audio: PhoneAudio[] }>("GET", `${B(id)}/phone/audio`),
  deletePhoneAudio: (id: number, mid: number) => request<{ ok: boolean }>("DELETE", `${B(id)}/phone/audio/${mid}`),
  textThreads: (id: number) => request<{ threads: TextThread[] }>("GET", `${B(id)}/phone/texts`),
  textThread: (id: number, number: number, peer: string) => request<{ messages: TextMessage[] }>("GET", `${B(id)}/phone/texts?number=${number}&peer=${encodeURIComponent(peer)}`),
  sendText: (id: number, body: { numberId: number; to: string; text: string }) => request<TextMessage>("POST", `${B(id)}/phone/texts`, body),
  creditRuns: () => request<{ runs: CreditRun[]; mode: string; enabled: boolean }>("GET", "/v1/me/credit/runs"),
  quote: (brandId: number, action: string, units: number) => request<CreditQuote>("POST", `/v1/brands/${brandId}/quote`, { action, units }),
  credit: () => request<{ balance: number; ledger: LedgerEntry[]; rates: PhoneRatesPublic; on: boolean }>("GET", "/v1/me/credit"),
  topup: (dollars: number) => request<{ url: string }>("POST", "/v1/me/credit/topup", { dollars }),
  // admin
  billing: () => request<BillingInfo>("GET", "/v1/me/billing"),
  billingCheckout: () => request<{ url: string }>("POST", "/v1/me/billing/checkout"),
  billingPortal: () => request<{ url: string }>("POST", "/v1/me/billing/portal"),
  admin: {
    phone: () => request<AdminPhone>("GET", "/v1/admin/phone"),
    savePhone: (r: Partial<PhoneRates>) => request<PhoneRates>("PUT", "/v1/admin/phone", r),
    phonePlanFree: (uid: string, free: boolean) => request<{ free: boolean }>("PUT", `/v1/admin/users/${uid}/phone-plan`, { free }),
    userKeys: () => request<{ providers: KeyProvider[]; allowed: Record<string, boolean> }>("GET", "/v1/admin/user-keys"),
    saveUserKeys: (allowed: Record<string, boolean>) => request<{ providers: KeyProvider[]; allowed: Record<string, boolean> }>("PUT", "/v1/admin/user-keys", { allowed }),
    credits: (days = 30) => request<AdminCredits>("GET", `/v1/admin/credits?days=${days}`),
    usageLimits: () => request<{ limits: Record<UsageKind, { free: number; price: number }> }>("GET", "/v1/admin/usage-limits"),
    saveUsageLimits: (l: Record<UsageKind, { free: number; price: number }>) => request<{ limits: Record<UsageKind, { free: number; price: number }> }>("PUT", "/v1/admin/usage-limits", l),
    saveCredits: (st: CreditSettings) => request<{ settings: CreditSettings }>("PUT", "/v1/admin/credits", st),
    setBillingMode: (uid: string, mode: string) => request<{ mode: string; effective: string }>("PUT", `/v1/admin/users/${uid}/billing-mode`, { mode }),
    userCredit: (uid: string) => request<{ balance: number; ledger: LedgerEntry[] }>("GET", `/v1/admin/users/${uid}/credit`),
    userGitHub: (id: string) => request<{ github: GitHubStatus; webdesigner: boolean }>("GET", `/v1/admin/users/${id}/github`),
    userCreateRepo: (id: string, name: string, description: string, priv: boolean) => request<{ repo: GitHubRepo }>("POST", `/v1/admin/users/${id}/github/repos`, { name, description, private: priv }),
    brandAddons: (bid: number, calltracking: boolean | null) => request<{ calltracking: boolean | null }>("PUT", `/v1/admin/brands/${bid}/addons`, { calltracking }),
    adjustCredit: (uid: string, cents: number, note: string) => request<{ balance: number }>("POST", `/v1/admin/users/${uid}/credit`, { cents, note }),
    billing: () => request<AdminBilling>("GET", "/v1/admin/billing"),
    saveBilling: (b: Partial<BillingSettings>) => request<AdminBilling>("PUT", "/v1/admin/billing", b),
    syncSubscription: (id: string) => request<AdminBilling>("POST", `/v1/admin/billing/sync/${encodeURIComponent(id)}`),
    overview: () => request<{ stats: Record<string, number>; orders: Order[]; properties: Property[] }>("GET", "/v1/admin/overview"),
    updateOrder: (id: number, body: { status?: string; notes?: string }) => request<{ order: Order }>("PATCH", `/v1/admin/orders/${id}`, body),
    preflight: (id: number) => request<{ preflight: Preflight }>("GET", `/v1/admin/orders/${id}/preflight`),
    submitOrder: (id: number, body: { subCategoryId?: number; description?: string }) => request<{ order: Order }>("POST", `/v1/admin/orders/${id}/submit`, body),
    updateProperty: (id: number, body: { status?: string; url?: string; notes?: string }) => request<{ property: Property }>("PATCH", `/v1/admin/properties/${id}`, body),
    users: () => request<{ users: User[]; plans: string[]; agencies: { id: string; email: string; name: string }[] }>("GET", "/v1/admin/users"),
    createUser: (body: Partial<User> & { password?: string; paidUntil?: string }) => request<{ user: User; tempPassword?: string }>("POST", "/v1/admin/users", body),
    updateUser: (id: string, body: Record<string, unknown>) => request<{ user: User; tempPassword?: string }>("PATCH", `/v1/admin/users/${id}`, body),
    deleteUser: (id: string) => request<unknown>("DELETE", `/v1/admin/users/${id}`),
    apis: () => request<AdminApis>("GET", "/v1/admin/apis"),
    saveApis: (body: { defaults?: Record<string, boolean>; routing?: ApiRouting; refreshCatalog?: boolean }) => request<AdminApis>("PUT", "/v1/admin/apis", body),
    userApis: (uid: string) => request<UserApis>("GET", `/v1/admin/users/${uid}/apis`),
    saveUserApis: (uid: string, overrides: Record<string, boolean>) => request<UserApis>("PUT", `/v1/admin/users/${uid}/apis`, { overrides }),
    plans: () => request<{ plans: Plan[]; caps: { Key: string; Label: string }[] }>("GET", "/v1/admin/plans"),
    updatePlan: (key: string, body: Partial<Plan>) => request<{ plan: Plan }>("PUT", `/v1/admin/plans/${key}`, body),
    brands: () => request<{ brands: AdminBrand[] }>("GET", "/v1/admin/brands"),
    brandLinks: (id: number, group?: string) => request<LinksResponse>("GET", `/v1/admin/brands/${id}/links${q({ group })}`),
    pullCitations: (id: number) => request<{ added: number }>("POST", `/v1/admin/brands/${id}/pull-citations`),
    indexCheck: (id: number, ids: number[], force = false) => request<{ checked: number; indexed: number }>("POST", `/v1/admin/brands/${id}/index-check`, { ids, force }),
    indexBrand: (id: number, body: { ids: number[]; campaign?: string; dripfeed?: number }) => request<IndexSubmit>("POST", `/v1/admin/brands/${id}/index`, body),
    indexUrls: (body: { text: string; campaign?: string; dripfeed?: number }) => request<IndexSubmit & { count: number }>("POST", "/v1/admin/index/urls", body),
    checkUrls: (text: string) => request<{ results: { url: string; indexed: boolean | null; match: string }[] }>("POST", "/v1/admin/index/check-urls", { text }),
    batches: () => request<{ batches: IndexBatch[] }>("GET", "/v1/admin/index/batches"),
    queue: (status = "queued") => request<{ links: QueueLink[] }>("GET", `/v1/admin/index-queue${q({ status })}`),
    queueMark: (ids: number[], status: string) => request<{ updated: number }>("POST", "/v1/admin/index-queue/mark", { ids, status }),
    queueSend: (body: { ids: number[]; campaign?: string; dripfeed?: number }) => request<IndexSubmit>("POST", "/v1/admin/index-queue/send", body),
  },
};
