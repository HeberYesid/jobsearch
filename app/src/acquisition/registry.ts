export type SourceMode =
  | "public_api"
  | "rss"
  | "partner_api"
  | "public_page"
  | "alert_import"
  | "manual_import";

export type SourceState = "admitted" | "conditional" | "manual_only" | "blocked";
export type SourceFormat = "json" | "rss" | "atom" | "xml" | "text";

export type SourceDefinition = {
  id: string;
  name: string;
  mode: SourceMode;
  state: SourceState;
  enabled: boolean;
  endpoint: string | null;
  format: SourceFormat;
  domains: readonly string[];
  policy_url: string;
  reviewed_at: string;
  attribution: string;
  policy_version: number;
  version: number;
  publication_lag_hours: number | null;
  official_daily_guidance: number | null;
  chosen_daily_attempts: number;
  cooldown_ms: number;
  cache_ms: number;
  max_payload_bytes: number;
  max_xml_depth: number;
  fields: readonly string[];
  capabilities?: { search: boolean; detail: boolean; location: boolean; jobage: boolean; jobage_minutes: boolean; remote: boolean };
  endpoint_family?: "feed" | "public_page" | "manual" | "partner";
  request_budget?: { daily_attempts: number; cooldown_ms: number; max_results: number };
  reason?: string;
};

const base = {
  policy_version: 1,
  version: 1,
  publication_lag_hours: null,
  official_daily_guidance: null,
  chosen_daily_attempts: 4,
  cooldown_ms: 21_600_000,
  cache_ms: 21_600_000,
  max_payload_bytes: 8_000_000,
  max_xml_depth: 32,
  fields: ["title", "company", "url", "apply_url", "text", "location", "posted_at", "expires_at", "location_restrictions", "timezone_restrictions", "source_record_id", "source_snapshot_id", "attribution"],
} as const;

// Ashby's public posting API documents a board-scoped, read-only GET. These
// ceilings are local choices; the public contract does not publish a quota.
export const ashbyBoardPolicy = {
  ...base, id: "ashby", name: "Ashby", mode: "public_api", state: "admitted", enabled: true,
  endpoint: "https://api.ashbyhq.com/posting-api/job-board/", format: "json", domains: ["api.ashbyhq.com"],
  policy_url: "https://developers.ashbyhq.com/docs/public-job-posting-api", reviewed_at: "2026-12-01", attribution: "Ashby",
  chosen_daily_attempts: 480, cooldown_ms: 5_000, cache_ms: 3_600_000,
  board_daily_attempts: 24, board_cooldown_ms: 3_600_000,
} as const satisfies SourceDefinition & { board_daily_attempts: number; board_cooldown_ms: number };

export function companyBoard<I extends string>(id: I, company: string, provider: "Ashby" | "Greenhouse" | "Lever", slug: string, eu = false) {
  const api = {
    Ashby: [ashbyBoardPolicy.endpoint + slug, ashbyBoardPolicy.policy_url],
    Greenhouse: [`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`, "https://docs.greenhouse.io/job-board.html"],
    Lever: [`https://api.${eu ? "eu." : ""}lever.co/v0/postings/${slug}?mode=json`, "https://github.com/lever/postings-api"],
  } as const;
  const [endpoint, policy_url] = api[provider];
  return { ...base, id, company, provider, slug, name: `${company} · ${provider}`, mode: "public_api", state: "admitted",
    enabled: true, format: "json", endpoint, domains: [new URL(endpoint).hostname], attribution: `${company} (${provider})`,
    policy_url, reviewed_at: "2026-12-04" } as const;
}

export const sources = {
  kiwi: companyBoard("kiwi", "Kiwi", "Ashby", "kiwi"),
  latamcent: companyBoard("latamcent", "LatamCent", "Ashby", "latamcent"),
  katapult: companyBoard("katapult", "Katapult Labs", "Ashby", "katapult-labs"),
  encora: companyBoard("encora", "Encora", "Greenhouse", "encora10"),
  aspenview: companyBoard("aspenview", "AspenView", "Greenhouse", "aspenviewtech"),
  jeeves: companyBoard("jeeves", "Jeeves", "Lever", "tryjeeves"),
  caseware: companyBoard("caseware", "Caseware", "Lever", "caseware"),
  remotive: { ...base, id: "remotive", name: "Remotive", mode: "public_api", state: "admitted", enabled: true, endpoint: "https://remotive.com/api/remote-jobs", format: "json", domains: ["remotive.com"], policy_url: "https://github.com/remotive-com/remote-jobs-api", reviewed_at: "2026-11-10", attribution: "Remotive", publication_lag_hours: 24, official_daily_guidance: 4 },
  remoteok: { ...base, id: "remoteok", name: "Remote OK", mode: "public_api", state: "admitted", enabled: true, endpoint: "https://remoteok.com/api", format: "json", domains: ["remoteok.com"], policy_url: "https://remoteok.com/faq", reviewed_at: "2026-11-10", attribution: "Remote OK" },
  himalayas: { ...base, id: "himalayas", name: "Himalayas", mode: "public_api", state: "admitted", enabled: true, endpoint: "https://himalayas.app/jobs/api/search?country=CO&q=engineer&sort=recent", format: "json", domains: ["himalayas.app"], policy_url: "https://himalayas.app/api", reviewed_at: "2026-12-04", attribution: "Himalayas", version: 2 },
  weworkremotely: { ...base, id: "weworkremotely", name: "We Work Remotely", mode: "rss", state: "admitted", enabled: true, endpoint: "https://weworkremotely.com/remote-jobs.rss", format: "rss", domains: ["weworkremotely.com"], policy_url: "https://weworkremotely.com/remote-job-rss-feed", version: 2, reviewed_at: "2026-12-04", attribution: "We Work Remotely" },
  workingnomads: { ...base, id: "workingnomads", name: "Working Nomads", mode: "public_api", state: "conditional", enabled: false, endpoint: "https://www.workingnomads.com/api/exposed_jobs/", format: "json", domains: ["workingnomads.com", "www.workingnomads.com"], policy_url: "https://www.workingnomads.com/faq", reviewed_at: "2026-11-10", attribution: "Working Nomads", reason: "Public feed observed; terms review pending" },
  hackernews: { ...base, id: "hackernews", name: "Hacker News · Who is hiring?", mode: "public_api", state: "admitted", enabled: true, endpoint: "https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=8", format: "json", domains: ["hn.algolia.com"], policy_url: "https://hn.algolia.com/api", reviewed_at: "2026-12-04", attribution: "Hacker News · Who is hiring?", version: 2 },
  linkedin: { ...base, id: "linkedin", name: "LinkedIn", mode: "public_page", state: "conditional", enabled: false, endpoint: "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search", format: "text", domains: ["linkedin.com", "www.linkedin.com"], policy_url: "https://www.linkedin.com/help/linkedin/answer/a1341387/prohibition-of-scraping-software", reviewed_at: "2026-11-11", attribution: "LinkedIn", endpoint_family: "public_page", capabilities: { search: true, detail: true, location: true, jobage: true, jobage_minutes: true, remote: true }, request_budget: { daily_attempts: 2, cooldown_ms: 21_600_000, max_results: 20 }, reason: "Experimental public-page adapter; explicit personal-use opt-in required" },
  getonboard: { ...base, id: "getonboard", name: "Get on Board", mode: "public_api", state: "admitted", enabled: true, endpoint: "https://www.getonbrd.com/jobs/feed.xml", format: "xml", domains: ["www.getonbrd.com"], policy_url: "https://www.getonbrd.com/api-doc", reviewed_at: "2026-12-04", attribution: "Get on Board", version: 2 },
  indeed: { ...base, id: "indeed", name: "Indeed", mode: "public_page", state: "conditional", enabled: false, endpoint: "https://www.indeed.com/jobs", format: "text", domains: ["indeed.com", "www.indeed.com"], policy_url: "https://docs.indeed.com/mcp", reviewed_at: "2026-11-11", attribution: "Indeed", endpoint_family: "public_page", capabilities: { search: true, detail: true, location: true, jobage: true, jobage_minutes: false, remote: true }, request_budget: { daily_attempts: 2, cooldown_ms: 21_600_000, max_results: 20 }, reason: "Experimental public-page adapter; explicit personal-use opt-in required" },
  torre: { ...base, id: "torre", name: "Torre", mode: "partner_api", state: "conditional", enabled: false, endpoint: null, format: "text", domains: ["torre.ai"], policy_url: "https://torre.ai/apiforprofessionals", reviewed_at: "2026-11-10", attribution: "Torre", reason: "Private professional API access not granted" },
  wellfound: { ...base, id: "wellfound", name: "Wellfound", mode: "partner_api", state: "conditional", enabled: false, endpoint: null, format: "text", domains: ["wellfound.com"], policy_url: "https://wellfound.com/terms", reviewed_at: "2026-11-10", attribution: "Wellfound", reason: "Partner API approval required; automated pages remain disallowed" },
  elempleo: { ...base, id: "elempleo", name: "Elempleo", mode: "manual_import", state: "manual_only", enabled: false, endpoint: null, format: "text", domains: ["elempleo.com"], policy_url: "https://www.elempleo.com/", reviewed_at: "2026-11-10", attribution: "Elempleo" },
  magneto: { ...base, id: "magneto", name: "Magneto", mode: "manual_import", state: "manual_only", enabled: false, endpoint: null, format: "text", domains: ["magneto365.com", "magneto.com.co"], policy_url: "https://www.magneto365.com/", reviewed_at: "2026-11-10", attribution: "Magneto" },
  computrabajo: { ...base, id: "computrabajo", name: "Computrabajo", mode: "manual_import", state: "manual_only", enabled: false, endpoint: null, format: "text", domains: ["computrabajo.com"], policy_url: "https://www.computrabajo.com/", reviewed_at: "2026-11-10", attribution: "Computrabajo" },
  yc_startup: { ...base, id: "yc_startup", name: "Y Combinator · Startups en HN Jobs", mode: "public_api", state: "admitted", enabled: true, endpoint: "https://hn.algolia.com/api/v1/search_by_date?tags=job&hitsPerPage=60", format: "json", domains: ["hn.algolia.com"], policy_url: "https://news.ycombinator.com/jobs", reviewed_at: "2026-12-04", attribution: "Y Combinator · Startups en HN Jobs", version: 2 },
} as const satisfies Record<string, SourceDefinition>;

export type SourceId = keyof typeof sources;
export const automaticFeedIds = Object.values(sources).filter(source => source.enabled && source.state === "admitted" && ["public_api", "rss"].includes(source.mode)).map(source => source.id);
export const disabledSources = Object.values(sources).filter(source => !source.enabled).map(source => { const item = source as SourceDefinition; return { id: item.id, enabled: false, reason: item.reason ?? `Source state: ${item.state}` }; });
