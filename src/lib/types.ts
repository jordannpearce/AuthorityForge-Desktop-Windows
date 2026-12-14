// Shapes returned by the AuthorityForge API.

export type Cap =
  | "manage_brands" | "run_checks" | "run_scans" | "run_visibility" | "edit_queries"
  | "index_checks" | "order_services" | "share_reports" | "own_keys" | "create_content" | "publish_content" | "resell_services";

export type Caps = Partial<Record<Cap, boolean>>;

export interface User {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user" | "staff";
  plan: string;
  status: "active" | "suspended" | "pending";
  paid: boolean;
  paid_until?: string | null;
  notes?: string;
  created_at?: string;
  last_login_at?: string | null;
  brands?: number;
  checks_today?: number;
  agency_id?: string | null;
  /** Call tracking & SMS add-on switched on by an admin. */
  calltracking?: boolean;
  own_signalwire?: boolean;
  /** Admin-set number of brands this customer may have (null = their plan's brands included). */
  brand_limit?: number | null;
  /** Web Designer + GitHub add-on switched on by an admin. */
  webdesigner?: boolean;
  /** How this customer pays for runs ("" = their plan's setting). */
  billing_mode?: string;
  /** May connect their own API accounts (null = their plan decides). */
  own_keys?: boolean | null;
  /** Desktop app version last seen ("" = an older app that doesn't report it). */
  app_version?: string;
  app_seen_at?: string | null;
}

export interface Plan {
  key: string;
  name: string;
  price: number | null;
  period: string;
  tagline: string;
  features: string[];
  cta: string;
  featured: boolean;
  public: boolean;
  sort: number;
  max_brands: number;
  caps: Caps;
}

export interface Me {
  user: User;
  plan: Plan;
  caps: Caps;
  brands: number;
  token?: string;
}

export interface Engine { id: string; label: string; ready: boolean }

export interface AppConfig {
  businessSearch: boolean;
  webSearch: boolean;
  backlinks: boolean;
  citations: boolean;
  indexer: boolean;
  browser: boolean;
  residential: boolean;
  rankings: boolean;
  email: boolean;
  content: boolean;
  searchConsole: boolean;
  contentEngines: { claude: boolean; gemini: boolean; openai?: boolean; meta?: boolean };
  writers: { claude: boolean; gemini: boolean; openai?: boolean; meta?: boolean };
  /** The writing models the admin lets this user pick (first = default). */
  writerModels?: PublicModel[];
  authority?: Record<string, boolean>;
  local?: { grid: boolean; search: boolean };
  writeKinds: Record<string, string>;
  contentFlags: { Key: string; Label: string; Statement: string; Good: boolean }[];
  engines: Engine[];
  crawlMaxPages: number;
  citationPackages: Record<string, string>;
  propertyKinds: Record<string, string>;
  linkSources: Record<string, string>;
  pageProblems: Record<string, [string, string, string]>;
  ownKeys: Record<string, boolean>;
  /** Business details can be read off a website (brand form "Fill from website"). */
  siteDetails?: boolean;
  studio?: StudioConfig;
  /** Add-ons an admin switches on per customer. */
  addons?: { calltracking?: boolean; webdesigner?: boolean };
}

export interface StudioLimits { clips: number; clipsLimit: number; images: number; imagesLimit: number }
export interface StudioConfig {
  videoEngines: { omni: boolean; veo: boolean; eden?: boolean; motion?: boolean };
  videoModels?: PublicModel[];
  imageModels?: PublicModel[];
  images: boolean;
  /** Reel keyframes set by the admin: a still is made per scene, then animated. */
  keyframes?: "off" | "first" | "every";
  joinScenes: boolean;
  google: boolean;
  meta: boolean;
  publicMedia: boolean;
  kinds: Record<string, string>;
  ctas: string[];
  limits: StudioLimits;
}

export interface Brand {
  /** Admin's per-brand Calls & SMS switch (null = follow the customer). */
  calltracking?: boolean | null;
  id: number;
  user_id: string;
  name: string;
  website: string;
  phone: string;
  street: string;
  city: string;
  state_iso: string;
  postal_code: string;
  country_iso: string;
  category: string;
  description: string;
  hide_address: boolean;
  place_id: string;
  cid: string;
  latitude: number | null;
  longitude: number | null;
  rating: number | null;
  reviews: number | null;
  service_cities: string[];
  proxy_location: string;
  gsc_connection?: string;
  gsc_property?: string;
  gsc_error?: string;
  listings_location_id?: string;
  created_at: string;
  last_score?: number | null;
  last_checked?: string | null;
  owner_email?: string;
  owner_name?: string;
  owner_plan?: string;
  mine?: boolean;
}

export type BrandDraft = Partial<Omit<Brand, "id" | "user_id" | "created_at">> & { owner_email?: string };

export interface Business {
  name: string; website: string; domain: string; phone: string; address: string; street: string;
  city: string; state_iso: string; postal_code: string; country_iso: string; category: string;
  place_id: string; cid: string; latitude: number | null; longitude: number | null; rating: number | null; reviews: number | null;
}

export interface City { name: string; state: string; label: string }

export interface Pillar { key: string; label: string; blurb: string; score: number }
export interface Signal { pillar: string; id: string; label: string; weight: number; pass: boolean | null; detail: string; fix: string }
export interface CheckResult {
  brand: string; site: string; reached: boolean; score: number; grade: string;
  pillars: Pillar[]; signals: Signal[]; knowledgeGraph: Record<string, string> | null; sameAs: string[]; checkedAt: string;
}
export interface Audit { id: number; score: number; result: CheckResult; created_at: string }

export interface LinkRef { id: number; url: string; live: boolean | null; indexed: boolean | null; index_status: string }
export interface Directory { name: string; url: string; status: string; accurate: boolean | null; listingUrl: string; link: LinkRef | null }
export interface Scan {
  id: number; status: string; found: number | null; total: number | null; created_at: string; updated_at: string;
  result: { status: string; found: number; total: number; accurate: number | null; directories: Directory[] } | null;
}
export interface Order {
  id: number; brand_id: number; package: string; status: string; notes: string; error: string; description: string;
  site_count: number | null; live_count: number | null; created_at: string; submitted_at: string | null;
  brand_name?: string; website?: string; user_email?: string; sub_category_id?: number | null;
}
export interface Property {
  id: number; brand_id: number; kind: string; status: string; url: string; notes: string; created_at: string;
  brand_name?: string; website?: string; user_email?: string;
}
export interface ListingSite { site: string; site_url: string; status: string; live: boolean; action_required: boolean; url: string; updated_at: string }

export interface PlatformStatus { id: string; name: string; kind: string; status: string; url: string }
export interface FootprintItem { url: string; platform: string; kind: string; status: string; via: string; title?: string; rank?: number }
export interface KnowledgePanel { title: string; subtitle: string; description: string; url: string; profiles: string[] }
export interface Footprint {
  platforms: PlatformStatus[]; items: FootprintItem[]; knowledgePanel: KnowledgePanel | null; error?: string; checkedAt: string;
  summary: { socials: number; web2: number; directories: number; microsites: number; mentions: number; googleResults: number; ownedTop10: number; knowledgePanel: boolean; serpChecked: boolean };
}

export interface BacklinkSummary {
  target: string; rank: number | null; backlinks: number; referringDomains: number; referringMainDomains: number;
  referringIps: number; referringSubnets: number; dofollowDomains: number | null; nofollowDomains: number;
  brokenBacklinks: number; brokenPages: number; spamScore: number | null; firstSeen: string;
  tlds: Record<string, number>; platforms: Record<string, number>; linkTypes: Record<string, number>;
  linkAttributes: Record<string, number>; countries: Record<string, number>;
  anchors: { anchor: string; backlinks: number; referringDomains: number }[];
  storedLinks: number; storedDomains: number; truncated: boolean; checkedAt: string;
}
export interface BacklinkCheck { id: number; status: string; progress: number; summary: BacklinkSummary | null; error: string; created_at: string; finished_at: string | null }
export interface Backlink {
  url_from: string; domain_from: string; url_to: string; anchor: string; dofollow: boolean; rank: number | null; domain_rank: number | null;
  page_title: string; item_type: string; first_seen: string; last_seen: string; is_lost: boolean; is_broken: boolean;
}
export interface RefDomain { domain: string; rank: number | null; backlinks: number; dofollow: number; first_seen: string }

export interface CrawlIssue { type: string; label: string; severity: "high" | "medium" | "low"; count: number; urls: string[]; fix: string }
export interface CrawlRun {
  id: number; status: string; phase: string; progress: number; index_checked: number; error: string; created_at: string; finished_at: string | null;
  summary: Record<string, number | boolean> | null; issues?: CrawlIssue[] | null;
  content_status?: string; content_progress?: number; content_total?: number; content_error?: string;
  content_summary?: ContentSummary | null;
}
export interface ContentSummary {
  pages: number; failed: number; score?: number; lowPages?: number;
  averages?: Record<"quality" | "helpfulness" | "trust" | "local" | "readability", number>;
  intents?: Record<string, number>; pageTypes?: Record<string, number>; flags?: Record<string, number>;
  semantic?: boolean; activity?: Activity; semanticTotals?: Record<string, number>;
}
export interface Semantic {
  entities: { name: string; clear: number }[];
  claims: { text: string; supported: number }[];
  experience: { text: string; detail: number; firstHand: number; applicable: number; specific: number }[];
  links: { kind: "existing" | "proposed"; to: string; toTitle: string; anchor: string; context: string; helpful: number; addsInfo: number; onTopic: number; assessed: boolean; note?: string; recommend: "keep" | "review" | "add" | "skip" }[];
}
export interface Activity { requests: number; questions: number; bytes: number; cacheHits: number; ms: number }
export interface PageContent {
  score: number; quality: number; helpfulness: number; trust: number; local: number; readability: number;
  intent: string; pageType: string; flags: Record<string, number>; confidence: number; words: number; error?: string;
  semantic?: Semantic | null;
}
export interface CrawlPage {
  id: number; url: string; final_url: string; status: number; error: string; redirected: boolean; ms: number; bytes: number; depth: number;
  title: string; description: string; h1: number; h1_text: string; h2: number; canonical: string; noindex: boolean; words: number;
  images: number; images_no_alt: number; internal_links: number; external_links: number; inlinks: number; schema_types: string[];
  lang: string; og: boolean; viewport: boolean; https: boolean; score: number; problems: string[]; indexed: boolean | null;
  content: PageContent | null; content_score: number | null;
  index_source?: string; index_detail?: GscInspection | null; index_match?: string;
}
export interface GscInspection {
  verdict: string; coverageState: string; robotsTxtState?: string; indexingState?: string; pageFetchState?: string;
  lastCrawlTime?: string; googleCanonical?: string; userCanonical?: string; crawledAs?: string; sitemap?: string[]; referringUrls?: string[]; link?: string;
}
export interface GoogleConnection { id: number; email: string; created_at: string; last_error: string; owner: string }
export interface BrandGsc {
  connection: string; property: string; error: string; usedToday: number; dailyCap: number;
  sites?: { siteUrl: string; permissionLevel: string }[]; suggested?: string; sitesError?: string;
}

export interface ComparePage {
  rank: number; url: string; domain: string; title: string; target: boolean; own: boolean; words: number; headings: number;
  schema: string[] | null; scores: Record<string, number> | null; flags: Record<string, number> | null; intent: string;
  covers: Record<string, number> | null; composite: number; error?: string; semantic?: Semantic | null;
  /** Google hid this result's page address; only the site is known. */
  hidden?: boolean;
}
export interface ContentGap { topic: string; competitors: number; target: number; pages: number }
export interface CompareMetric { key: string; label: string; target: number; average: number; top10: number; best: number; percentile: number; unit: string }
export interface CompareSummary {
  keyword: string; location: string; searched: number; targetUrl: string; targetRank: number; competitors: number;
  metrics: CompareMetric[]; flags: { key: string; label: string; target: number; competitors: number }[];
  missingSchema: { type: string; share: number }[]; dominantIntent: string; targetIntent: string; recommendations: string[];
  semantic?: boolean; activity?: Activity; termsError?: string; targetSemantic?: Semantic;
  terms?: { term: string; competitors: number; offering: number; audience: number; verdict: "use" | "review" | "skip" }[];
  questionIntents?: { question: string; intent: string; confidence: number }[];
}
export interface Compare {
  id: number; keyword: string; geo: string; target_url: string; depth: number; status: string; phase: string; progress: number; total: number;
  summary: CompareSummary | null; pages: ComparePage[] | null; gaps: ContentGap[] | null; error: string; created_at: string; finished_at: string | null;
  competitors?: number | null; target_score?: number | null; average_score?: number | null;
  authority?: AuthorityReport | null; step?: string;
}

export interface NLEntity { name: string; type: string; salience: number; mentions: number; metadata?: Record<string, string>; sentiment?: { score: number; magnitude: number } }
export interface AuthorityReport {
  connected: Record<string, boolean>; errors?: Record<string, string> | null; query: string; fanOuts: string[] | null; competitors: number; score: number;
  entities: NLEntity[] | null; entityGaps: { name: string; type: string; wiki?: string; competitorPct: number; top10Pct?: number; ranks?: number[]; avgSalience: number; targetSalience: number }[] | null;
  categories: { name: string; confidence: number }[] | null; competitorCategories: { name: string; pct: number }[] | null;
  phrases: { text: string; score: number }[] | null; phraseGaps: { phrase: string; competitorPct: number; top10Pct?: number; ranks?: number[] }[] | null;
  sentiment?: { score: number; magnitude: number }; sentimentAvg?: number; entitySentiment?: NLEntity[] | null;
  targeted?: Record<string, number> | null; negatives?: { text: string; type: string; sentiment: string }[] | null;
  syntax?: { sentences: number; words: number; avgSentence: number; longSentences: string[]; longCount: number; passive: string[]; passiveCount: number; pos: Record<string, number>; readingEase: number; competitorAvgSentence?: number } | null;
  edits: { sentence: string; error: string; replacement: string; type: string; general?: string }[]; editCounts?: Record<string, number> | null;
  bert?: number; bertAvg?: number; bertTop10?: number; bestPassages?: { text: string; score: number }[] | null; weakPassages?: { text: string; score: number }[] | null;
  muvera?: number; muveraAvg?: number; muveraTop10?: number; queryCoverage?: { query: string; target: number; competitors: number; best?: string }[] | null;
  alignment?: number; alignmentAvg?: number;
  pages: { url: string; rank: number; target: boolean; own: boolean; bert?: number; muvera?: number; alignment?: number; sentiment?: number; entities?: string[]; gaps?: string[]; gapCount?: number; readVia?: string }[] | null;
  summary?: string; actions: { title: string; detail: string; priority: "high" | "medium" | "low" }[];
  placements?: AuthEdit[] | null;
  targetUrl?: string; targetTitle?: string; targetMeta?: string; targetBlocks?: { tag: string; text: string }[] | null;
  covered?: { name: string; type: string; competitorPct: number; salience: number }[] | null;
  coverage?: { competitors: number; entities: number; phrases: number };
}
/** One suggested change to the target page, tied to a block of it. */
export interface AuthEdit {
  id?: string; item: string; kind: string; where: string; after: string; action: "add" | "replace" | "remove" | "strengthen" | "new-section";
  block?: number; find?: string; text: string; why: string; priority?: "high" | "medium" | "low";
}

export interface SerpCrawlResult { rank: number; url: string; title: string; kind: string; platform: string; domain: string }
export interface SerpCrawlQuery {
  query: string; total: number; results: SerpCrawlResult[]; ownedTop10: number; ownedTop100: number; firstOwned: number;
  peopleAlsoAsk: string[] | null; related: string[] | null; knowledgePanel: boolean; error?: string;
}
export interface SerpCrawl {
  id: number; status: string; queries: string[]; summary: { queries: number; brandedResults: number; brandedTop10: number; linksAdded: number } | null;
  results: SerpCrawlQuery[] | null; error: string; created_at: string; finished_at: string | null;
}

export interface RankQuery { id: number; kind: "serp" | "ai"; text: string; geo: string; created_at: string; grp?: string; source?: string; volume?: number | null; paused?: boolean }
export interface PrevCheck { query_id: number; engine: string; rank: number | null; found: boolean | null; mentioned: boolean | null; cited: boolean | null; finished_at: string | null }
export interface TrackSchedule { every: "off" | "daily" | "weekly"; kind: "all" | "serp" | "ai"; engines: string[]; hour: number }
export interface Suggestion { text: string; volume?: number; platform?: string; models?: string[]; from?: string[]; you?: boolean; brands?: string[]; extra?: string }
export interface QueryIn { text: string; geo?: string; group?: string; source?: string; volume?: number | null }
export interface RankCheck {
  id: number; query_id: number | null; kind: "serp" | "ai"; query: string; engine: string; geo: string; status: string;
  found: boolean | null; rank: number | null; page_num: number | null; result_url: string; result_title: string;
  http_status: number | null; landing_url: string; serp_shot: number | null; page_shot: number | null;
  mentioned: boolean | null; cited: boolean | null; position: number | null; excerpt: string; citations: string[] | null;
  top: string[] | null; geo_used: string; geo_fallback: boolean | null; scanned: number | null;
  aio_present: boolean | null; aio_mentioned: boolean | null; aio_cited: boolean | null; aio_position: number | null; aio_url: string;
  aio_citations: string[] | null; aio_excerpt: string; aio_shot: number | null;
  maps_present: boolean | null; maps_rank: number | null; maps_names: string[] | null; maps_shot: number | null;
  error: string; created_at: string; finished_at: string | null;
  ai_model?: string; fanout?: string[] | null; sources?: AISource[] | null; searched?: AISource[] | null;
}
export interface AISource { title: string; url: string; snippet?: string; ours?: boolean }
export interface Visibility {
  queries: RankQuery[]; latest: RankCheck[]; pending: number; serviceCities: string[]; proxyLocation: string;
  limits: { serp: number; ai: number }; usage: { today: number; cap: number }; proxyGeo: string;
  previous?: PrevCheck[] | null; schedule?: TrackSchedule | null; lastTrackedAt?: string | null; trackNote?: string | null;
}

export interface BrandLink {
  id: number; url: string; source: string; label: string; http_status: number | null; live: boolean | null; checked_at: string | null;
  index_status: string; submitted_at: string | null; first_seen: string; last_seen: string; indexed: boolean | null; index_checked_at: string | null;
  index_source?: string; index_detail?: GscInspection | null; index_match?: string;
}
export interface LinkGroupStat { key: string; label: string; total: number; live: number; dead: number; indexed: number; submitted: number }
export interface LinksResponse { links: BrandLink[]; groups: LinkGroupStat[]; total: number }

export interface Share { id: number; token: string; url: string; expires_at: string | null; revoked_at: string | null; views: number; last_viewed_at?: string | null; created_at: string }

export interface BrandBundle {
  brand: Brand;
  /** Add-ons on for this brand (the brand's own switch, else the customer's). */
  addons?: { calltracking?: boolean; webdesigner?: boolean };
  audits: Audit[];
  scan: Scan | null;
  orders: Order[];
  listings: ListingSite[];
  properties: Property[];
  footprint: Footprint | null;
  backlinks: BacklinkCheck | null;
  crawl: CrawlRun | null;
}

export interface Activity { kind: string; brand_id: number; brand: string; detail: string; at: string }
export interface Dashboard {
  brands: Brand[]; activity: Activity[]; averageScore: number; checksToday: number; dailyCap: number; me: Me;
}

export interface KeyProvider { id: string; name: string; about?: string; use: string; getKey?: string; fields: string[]; optional: string[] }
export interface KeyStatus { provider: string; connected: boolean; hint: string; enabled: boolean; testedOk: boolean | null; testedAt: string | null }

export interface IndexBatch { id: number; campaign: string; url_count: number; status: string; created_at: string; brand_name?: string | null; user_email?: string | null }
export interface IndexSubmit { batch: IndexBatch; sent: boolean; error?: string }
export interface Preflight {
  configured: boolean; subCategoryId: number; category: string; description: string; missing: string[];
  planSites: number; sites: number; existing: boolean;
}
export interface AdminBrand {
  id: number; name: string; website: string; city: string; state_iso: string; owner_email: string; owner_name?: string; user_id?: string;
  links: number; indexed: number; queued: number; last_score: number | null; created_at: string;
  /** Brand's own Calls & SMS switch (null = follow the customer) and the customer's. */
  calltracking?: boolean | null; owner_calltracking?: boolean;
}
export interface QueueLink { id: number; url: string; source: string; label: string; live: boolean | null; indexed: boolean | null; index_status: string; brand_id: number; brand_name: string; submitted_at: string | null }

export interface Draft {
  id: number; kind: string; title: string; keyword: string; location: string; target_url: string; compare_id: number | null;
  writer: string; model: string; output?: string; preview?: string; chars?: number; created_at: string; updated_at: string;
  review_status?: ReviewStatus; review_note?: string; reviewed_at?: string | null;
  meta?: { tone: string; words: number; ms: number; inputTokens: number; outputTokens: number; usedResearch: boolean; usedPage: boolean; original?: string; originalTitle?: string; originalMeta?: string; recommend?: { text: string; kind: string }[] } | null;
}
export interface WriteRequest {
  kind: string; writer?: string; compareId?: number; keyword?: string; location?: string; target?: string; instructions?: string; tone?: string; words?: number;
}

// ---------- content studio ----------

export interface Scene { prompt: string; narration: string; onScreen: string; seconds?: number }
export interface PostScript { style: string; scenes: Scene[] | null; imagePrompt?: string; motion?: unknown }
export interface PostSettings {
  engine: string; aspect: string; resolution: string; seconds: number; overlay: boolean; privacy: string; keepDesign?: boolean;
  videoModel?: string; imageModel?: string; photos?: number[] | null;
  topic: string; cta: string; ctaUrl: string; eventTitle: string; eventStart: string; eventEnd: string;
  coupon: string; terms: string; offerLink: string;
  noLogo?: boolean; noEndCard?: boolean; noPhotos?: boolean;
}
export interface PostTarget { conn: number; type: string; id: string; name: string; page?: string }
export interface TargetResult { status: "published" | "failed"; url?: string; remoteId?: string; error?: string; note?: string; at: string }
export interface Post {
  id: number;
  brand_id: number;
  kind: "reel" | "gbp" | "photo";
  title: string;
  caption: string;
  hashtags: string;
  script: PostScript | null;
  settings: PostSettings | null;
  media_id: number | null;
  image_id: number | null;
  status: "draft" | "generating" | "ready" | "scheduled" | "publishing" | "published" | "partial" | "failed";
  progress: string;
  error: string;
  targets: PostTarget[] | null;
  results: Record<string, TargetResult> | null;
  writer: string;
  scheduled_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}
export interface PublishTarget { type: "youtube" | "facebook" | "instagram"; id: string; name: string; detail?: string; page?: string }
export interface PublishConnection {
  id: number; platform: "google" | "meta"; name: string; targets: PublishTarget[] | null; last_error: string;
  created_at: string; refreshed_at: string; owner: string;
}
export interface MediaItem { id: number; kind: "image" | "video"; mime: string; size: number; meta: Record<string, unknown> | null; created_at: string; folder?: string; label?: string }
export interface PhotoFolder { key: string; label: string; hint: string }
export interface PlanRequest {
  kind: "reel" | "gbp" | "photo"; topic: string; keyword?: string; location?: string; writer?: string; scenes?: number; seconds?: number;
  engine?: string; style?: string; tone?: string; offer?: string; postType?: string; cta?: string; ctaUrl?: string; image?: boolean;
  videoModel?: string; imageModel?: string; noPhotos?: boolean;
}

// ---------- mentions, order center, email sending ----------

export interface Mention { url: string; title: string; snippet: string; platform: string; kind: string; localMatch: boolean; byPhone?: boolean }
export interface MentionScan {
  items: Mention[];
  summary: { total: number; socialPosts: number; socialProfiles: number; communities: number; forums: number; reviews: number; web: number; platforms: Record<string, number>; checked: boolean };
  queries: string[];
  failed: number;
  checkedAt: string;
}
export interface ServiceField { key: string; label: string; type: "text" | "textarea" | "url" | "select" | "number"; options?: string[]; required?: boolean; hint?: string }
export interface ServiceItem {
  id: number; key: string; category: string; name: string; description: string; price: string; turnaround: string; fields: ServiceField[];
  fulfillment?: string; active?: boolean; sort?: number;
}
export interface Deliverable { url: string; label: string }
export interface ServiceOrder {
  id: number; service_id: number | null; service_name: string; category: string; price: string; quantity: number; inputs: Record<string, string>;
  notes: string; status: "requested" | "in_progress" | "delivered" | "cancelled"; deliverables: Deliverable[] | null; admin_notes: string;
  linked_kind: string; linked_id: number | null; created_at: string; updated_at: string;
  brand_name?: string; brand_website?: string; brand_phone?: string; user_email?: string; brand_id?: number;
  contact?: OrderContact; agency_id?: string | null; agency_email?: string; client_price?: string; cost?: string;
}
export interface OrderContact { name: string; email: string; phone: string; company?: string; role?: string; bestTime?: string }
export interface AgencyService { id: number; category: string; name: string; description: string; turnaround: string; cost: string; price: string; hidden: boolean }
export interface AgencyClient { id: string; email: string; name: string; plan: string; status: string; created_at: string; brands: number; orders: number }
export interface EmailSender { connected: boolean; from: string; replyTo: string; hint: string; testedOk: boolean | null; testedAt: string | null; platform: boolean }

export interface TopicIdea { text: string; kind: "paa" | "related" | "faq" | "top"; query: string; volume?: number }
export interface IdeasResult { ideas: TopicIdea[]; queries: string[]; location: string; failed: number }

export interface BillingInfo {
  enabled: boolean; status: string; renews: string | null; cancelAtEnd: boolean; paidUntil: string | null;
  plan: string; canManage: boolean; price: number | null; period: string; planName: string; testMode: boolean; member?: boolean;
  /** Brands against what the subscription includes; extras are billed per brand per month. */
  brands?: { brands: number; included: number; extra: number; price: number; subscribed: boolean };
}
export interface BillingSettings { productId: string; plan: string; lapsedPlan: string; trialDays: number; holdNew: boolean; downloadUrl: string; memberProductId: string; memberPrice: number; price?: number; signupText?: string; memberText?: string;
  extraBrandAddonId?: string; extraBrandPrice?: number }
export interface AdminSubscription {
  id: string; status: string; product_id: string; email: string; next_billing_date: string | null; cancel_at_period_end: boolean; last_event: string;
  updated_at: string; created_at: string; user_id: string | null; user_name: string; user_plan: string; brands?: number; extra_brands?: number;
}
export interface AdminBilling {
  settings: BillingSettings; subscriptions: AdminSubscription[]; connected: boolean; webhookConnected: boolean; testMode: boolean;
  webhookUrl: string; checkoutUrl: string; emailReady: boolean; learningCenterConnected: boolean;
}

// ---------- local (Google Maps grid) ----------

export interface LocalTop { rank: number; name: string; placeId?: string; ours?: boolean }
export interface LocalAI { present: boolean; mentioned: boolean; cited: boolean; position?: number; sources: string[]; named: string[]; excerpt?: string }
export interface LocalPoint { row: number; col: number; lat: number; lng: number; rank: number | null; top: LocalTop[]; error?: string; done: boolean; ai?: LocalAI }
export interface LocalPlace {
  rank: number; name: string; placeId: string; cid: string; domain: string; url: string; phone: string; address: string;
  category: string; categories: string[]; rating: number | null; reviews: number | null; lat: number | null; lng: number | null; claimed: boolean | null; photos: number | null;
  ours: boolean; appearances: number; top3: number; avgRank: number | null; bestRank: number; share: number;
}
export interface LocalInsight { tone: "good" | "warn" | "bad"; title: string; detail: string }
export interface LocalSummary {
  points: number; checked: number; found: number; top3: number; top10: number; avgRank: number | null; arp: number; share: number;
  centerRank: number | null; ours: LocalPlace | null; competitors: LocalPlace[]; topCategories: { name: string; count: number }[]; insights: LocalInsight[]; weakest?: string;
}
export interface LocalBlock { present: boolean; mentioned?: boolean; cited?: boolean; position?: number; url?: string; citations?: string[]; excerpt?: string; names?: string[] }
export interface LocalSearchPage { aio: LocalBlock; mapPack: LocalBlock; organicRank: number | null; organicUrl?: string; topOrganic: string[]; peopleAlsoAsk: string[]; error?: string; checked: boolean }
export type LocalKind = "maps" | "aio" | "aimode";
export interface LocalAISummary {
  kind: string; points: number; checked: number; present: number; mentioned: number; cited: number; presentPct: number; mentionPct: number; citedPct: number;
  center: LocalAI | null; sources: { host: string; count: number; ours?: boolean }[]; named: { name: string; count: number }[]; insights: LocalInsight[]; weakest?: string;
}
export interface LocalScanLite {
  id: number; created_at: string; status: "queued" | "running" | "done" | "failed"; progress: number; total: number; grid_size: number; error: string;
  score: number | null; arp: number | null; cited: number | null; present: number | null; found: number | null; top3: number | null;
  keyword?: string; kind?: LocalKind; spacing_km?: number; center_lat?: number; center_lng?: number; finished_at?: string | null;
}
export interface LocalTrack {
  id: number; kind: LocalKind; text: string; grid_size: number; spacing_km: number; center_lat: number | null; center_lng: number | null;
  schedule: "off" | "daily" | "weekly"; active: boolean; last_run_at: string | null; created_at: string; runs: number; history: LocalScanLite[];
}
export interface LocalScan {
  id: number; keyword: string; kind?: LocalKind; track_id?: number; grid_size: number; spacing_km: number; center_lat: number; center_lng: number; zoom?: number;
  status: "queued" | "running" | "done" | "failed"; progress: number; total: number; error: string; created_at: string; finished_at: string | null;
  points?: LocalPoint[]; summary?: (LocalSummary & LocalAISummary) | null; search?: LocalSearchPage | null;
  arp?: number | null; share?: number | null; found?: number | null; top3?: number | null;
}

export interface ReportSection { id: string; title: string; about: string; on: boolean }
export interface DraftShare { id: number; token: string; url: string; expires_at: string | null; revoked_at: string | null; views: number; last_viewed_at: string | null; created_at: string; updated_at: string; sent_to: string; sent_at: string | null;
  decision: { decision: "approved" | "changes"; name: string; email: string; comment: string; created_at: string; outdated: boolean } | null }
export type ReviewStatus = "draft" | "ready" | "sent" | "approved" | "changes";

/** Admin: which APIs users can use and how features are routed. */
export interface ApiDef { id: string; label: string; group: string; what: string }
export interface ApiRouting {
  entities: "auto" | "direct" | "eden"; topics: "auto" | "direct" | "eden"; writer: "auto" | "direct" | "eden"; grammar: "auto" | "direct" | "eden";
  siteModels?: SiteModel[];
  claude?: "auto" | "direct" | "eden"; muse?: "auto" | "direct" | "eden"; embeddings?: "auto" | "direct" | "eden"; phrases?: "auto" | "direct" | "eden"; claudeModel?: string; embedModel?: string;
  imageEngine: "auto" | "gemini" | "eden"; videoEngine: "auto" | "omni" | "veo" | "eden";
  chatModel: string; imageModel: string; videoModel: string; keyframes: "off" | "first" | "every";
  /** Models users may pick per kind, any engine; first = default. Empty = each engine's default. */
  models?: Partial<Record<ModelKind, ModelOpt[]>> | null;
}
export type ModelKind = "chat" | "image" | "video";
export interface ModelOpt { id?: string; engine: string; model: string; label: string }
/** A model as users get it: an id to send back and the admin's label. */
export interface PublicModel { id: string; engine: string; label: string }
export interface AdminApis { apis: ApiDef[]; defaults: Record<string, boolean>; configured: Record<string, boolean>; routing: ApiRouting;
  models: Record<ModelKind, string[]> & { claude?: string[]; embed?: string[] }; direct: Record<string, string[]>; engines: Record<ModelKind, string[]>;
  /** Every model each engine offers now, by kind then engine. */
  catalog?: Record<ModelKind, Record<string, { model: string; label?: string }[] | null>> }
export interface UserApis { overrides: Record<string, boolean>; effective: Record<string, boolean>; admin: boolean }
/** A business's details read off its website. */
export interface SiteDetails {
  name: string; phone: string; email: string; street: string; city: string; state: string; postalCode: string; country: string;
  category: string; description: string; services: string[] | null; serviceArea: string[] | null; hours: string; socials: string[] | null;
}

// ---------- call tracking & SMS ----------
export interface PhoneRatesPublic { planMonthly: number; includedNumbers: number; numberMonthly: number; outboundMinute: number; smsOut: number; smsIn: number;
  topupAmounts: number[]; minTopup: number; lowBalance: number; topups: boolean; planForSale: boolean }
export interface PhoneRates extends Omit<PhoneRatesPublic, "topups" | "planForSale"> {
  offerAll: boolean; planProductId: string; topupProductId: string; forwardCallerId: "caller" | "business"; greeting: string }
export interface PhonePlan { active: boolean; free: boolean; status: string; renews?: string; cancels?: boolean; own?: boolean }
export interface OwnSignalWire { allowed: boolean; connected: boolean; project: string; space: string; hint: string; testedAt?: string }
export interface TrackingNumber {
  id: number; brand_id: number; phone: string; label: string; forward_to: string; recording: boolean; transcription: boolean;
  sms_enabled: boolean; sms_status: string; paused: boolean; pause_reason?: string; included?: boolean; paid_until: string | null; created_at: string; calls_30d?: number; texts_30d?: number;
  flow?: CallFlow | null; caller_id?: "" | "caller" | "tracking"; provider?: string; imported?: boolean;
}
export interface FlowAudio { mode: "tts" | "file"; text: string; voice: string; mediaId: number }
export interface FlowOption { digit: string; label: string; next: string }
export interface FlowQuestion { field: string; prompt: FlowAudio; seconds: number }
export interface FlowHours { tz: string; days: number[]; open: string; close: string }
export type FlowNodeType = "say" | "menu" | "hours" | "forward" | "voicemail" | "intake" | "hangup";
export interface FlowNode {
  id: string; type: FlowNodeType; name: string; prompt: FlowAudio; next: string;
  options?: FlowOption[]; noInput?: string; retries?: number;
  hours?: FlowHours; closed?: string;
  to?: string[]; timeout?: number; noAnswer?: string;
  questions?: FlowQuestion[]; closing: FlowAudio; instructions?: string; notifySms?: string[]; notifyEmail?: string[];
}
export interface CallFlow { on: boolean; start: string; nodes: FlowNode[] }
export interface FlowVoice { id: string; label: string; lang: string }
export interface PhoneAudio { id: number; mime: string; size: number; name: string; created_at: string }
export interface CallAnalysis {
  mood: string; moodScore: number; intensity: number; moodNote: string; keywords: string[]; topics: string[]; relevant: boolean; relevance: number;
  reason: string; callType: string; service: string; urgent: boolean; analyzedAt: string;
}
export interface CallIntake {
  kind?: "intake" | "voicemail"; status?: string; answers?: { field: string; answer: string }[]; summary?: string; urgent?: boolean; sent?: string[]; error?: string; done?: boolean; asked?: number;
}
export interface BrandPhone { configured: boolean; numbers: TrackingNumber[]; balance: number; rates: PhoneRatesPublic; unread: number; ownerIsYou: boolean; brandPhone: string;
  plan: PhonePlan; includedUsed: number; voices: FlowVoice[]; defaultCallerId: "caller" | "tracking"; analysis: boolean; ownSignalWire?: OwnSignalWire }
export interface AvailableNumber { phone: string; display: string; locality: string; region: string; sms: boolean }
export interface PhoneCall {
  id: number; number_id: number | null; direction: "inbound" | "outbound"; from_number: string; to_number: string; started_at: string; duration_s: number;
  end_reason: string; voicemail: boolean; recording: boolean; transcription: boolean; snippet: string; has_transcript: boolean; charged_cents: number;
  label: string | null; tracking_phone: string | null;
  analysis?: Partial<CallAnalysis> | null; intake?: CallIntake | null; flow_path?: string[] | null; answer_recs?: number;
}
export interface RecLink { label: string; url: string }
export interface CallReport { subject: string; html: string; csv: string; calls: number; filename: string }
export interface TextThread { number_id: number; peer: string; body: string; direction: string; created_at: string; tracking_phone: string; label: string; unread: number }
export interface TextMessage { id: number; direction: "inbound" | "outbound"; body: string; media: string[]; status: string; created_at: string }
export interface LedgerEntry { id: number; cents: number; kind: string; note: string; created_at: string; brand: string | null }
export interface AdminPhone {
  configured: boolean; rates: PhoneRates;
  users: { id: string; email: string; name: string; calltracking: boolean; phone_plan_free: boolean; own_signalwire?: boolean; balance: number; numbers: number; paused: number }[];
  numbers: { id: number; phone: string; label: string; forward_to: string; paused: boolean; pause_reason: string; included: boolean; provider: string; sms_status: string; paid_until: string; brand_id: number; brand: string; email: string }[];
  month: { numbers: number; calls: number; sms: number; topups: number };
}

// ---------- Google Search Console & Analytics (per brand) ----------
export interface BrandGoogle {
  enabled: boolean;
  gsc: { connected: boolean; site: string; direct: boolean }; ga: { connected: boolean; property: string };
  accounts: { id: string; type: "gsc" | "ga"; name: string; platform?: string }[];
}
export interface GscRow { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number }
export interface SearchPerf { from: string; to: string; days: number; site: string; total: GscRow; previous: GscRow; trend: GscRow[]; queries: GscRow[]; pages: GscRow[] }
export interface GaReport { dimensions: string[] | null; metrics: string[] | null; rows: Record<string, string | number>[] }
export interface SiteAnalytics { days: number; property: string; total?: GaReport; previous?: GaReport; trend?: GaReport; pages?: GaReport; sources?: GaReport; realtime?: number }

/** What the sign-in screen shows (no sign-in needed). */
export interface Pricing { price: number; period: string; memberPrice: number; member: boolean; includedBrands: number; extraBrandPrice: number; signupText?: string; memberText?: string }

// ---------- Web Designer + GitHub ----------
export interface GitHubStatus { oauth: boolean; connected: boolean; login?: string; name?: string; kind?: "oauth" | "token"; since?: string }
export interface GitHubRepo { full_name: string; name: string; private: boolean; html_url: string; default_branch: string; description?: string; pushed_at?: string }
export interface SiteModel { model: string; label: string }
export interface SiteFamily { key: string; label: string; default: string; models: SiteModel[] }
export interface SiteBrief { kind: "multi" | "single"; pages?: string[]; style?: string; notes?: string; colors?: string; prompt?: string; refs?: string[]; template?: string }
export interface SiteTemplate { key: string; name: string; about: string; preview: string; pages: string[] }
export interface WebSite {
  id: number; brand_id: number; name: string; kind: "multi" | "single"; model: string; brief: SiteBrief;
  status: "working" | "ready" | "failed" | "paused"; error: string; progress: string; pending?: string[];
  repo: string; branch: string; pages_url: string; pushed_at: string | null; pushed_commit: string;
  created_at: string; updated_at: string; file_list: { path: string; size: number }[];
  files?: Record<string, string>; versions?: number;
}
export interface SiteMessage { id: number; role: "user" | "assistant" | "error" | "system"; text: string; created_at: string }
export interface PushResult { repo: string; repoUrl: string; branch: string; commit: string; url: string; pagesUrl?: string; pagesError?: string }

// ---------- month content plans ----------
export type PlanKind = "photo" | "gbp" | "reel" | "blog";
export interface PlanMix { photo: number; gbp: number; reel: number; blog: number }
export interface MonthPlanRequest {
  start: string; days: number; mix: PlanMix; time: string; tzOffset: number;
  writer?: string; focus?: string; offer?: string; engine?: string; videoModel?: string; imageModel?: string;
}
export interface PlanItem {
  id: number; kind: PlanKind; planned_for: string; topic: string; keyword: string; angle: string;
  status: "planned" | "writing" | "written" | "failed" | "skipped" | "approved" | "making" | "scheduled"; error: string;
  post_id: number | null; draft_id: number | null; targets: PostTarget[] | null;
  post_title: string | null; caption: string | null; post_status: Post["status"] | null; media_id: number | null; scheduled_at: string | null; post_error: string | null;
  draft_title: string | null; draft_preview: string | null;
}
export interface ContentPlan {
  id: number; brand_id: number; start_date: string; days: number; status: "writing" | "ready" | "failed"; progress: string; error: string;
  created_at: string; request: MonthPlanRequest; items: PlanItem[]; approved?: number;
}
export interface ContentPlanSummary { id: number; start_date: string; days: number; status: ContentPlan["status"]; progress: string; error: string; created_at: string; items: number; scheduled: number }

// ---------- credits ----------
export interface CreditQuote {
  action: string; label: string; units: number; unit: string; cents: number; maxCents: number; balance: number; enough: boolean;
  chargeable: boolean; reason: "credits" | "over_allowance" | "included" | "own_keys" | "admin" | "free" | "off"; measured: boolean;
  topupAmounts: number[]; minTopup: number; canTopup: boolean;
}
export interface CreditRun { id: number; action: string; units: number; quote_cents: number; hold_cents: number; charged_cents: number; status: "open" | "done" | "failed"; reason: string; note: string; created_at: string; finished_at: string | null; brand: string | null }
export interface CreditRates { tokens: Record<string, [number, number]>; perCall: Record<string, number>; videoSecond: Record<string, number>; omniVideo: number; geminiImage: number; defaultToken: [number, number] }
export interface CreditSettings {
  enabled: boolean; markup: number; buffer: number; minCents: number; learn: boolean;
  actions: Record<string, { markup?: number; seed?: number }>; planModes: Record<string, string>; rates: Partial<CreditRates>;
  vendorMarkup?: Record<string, number>;
}
export interface CreditActionRow { key: string; label: string; unit: string; group: string; seed: number; perUnit: number; measured: boolean; markup: number; price: number }
export interface AdminCredits {
  settings: CreditSettings; plans: { key: string; name: string }[]; defaultRates: CreditRates;
  report: { days: number; actions: CreditActionRow[];
    byAction: { action: string; runs: number; units: number; cost: number; charged: number; paid_runs: number; paid_cost: number }[];
    byVendor: { vendor: string; calls: number; cost: number; own_calls: number }[] };
}

export type UsageKind = "maps" | "audit" | "compare";
export interface UsageStatus { free: number; used: number; price: number; unlimited: boolean }

export interface ImportableNumber { id: string; phone: string; display: string; name: string; sms: boolean; inUse?: string; elsewhere?: boolean }
