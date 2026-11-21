import {
  buildSearchUrl as buildLinkedInSearchUrl,
  htmlFetch as linkedinFetch,
  normalizeLinkedInId,
  parseJobCards as parseLinkedInCards,
  parseJobDetail as parseLinkedInDetail,
  type Fetcher as LinkedInFetcher,
} from "../../../.opencode/skills/linkedin-search/cli/src/helpers";
import {
  buildSearchUrl as buildIndeedSearchUrl,
  canonicalJobUrl as indeedCanonicalUrl,
  extractIndeedId,
  htmlFetch as indeedFetch,
  isAllowedIndeedHost,
  normalizeBaseUrl as normalizeIndeedBaseUrl,
  parseJobCards as parseIndeedCards,
  parseJobDetail as parseIndeedDetail,
  type Fetcher as IndeedFetcher,
} from "../../../.opencode/skills/indeed-search/cli/src/helpers";

export type PortalSearchRequest = {
  query?: string;
  location: string;
  jobage?: number;
  jobage_minutes?: number;
  remote?: "remote" | "hybrid" | "onsite";
  page?: number;
  limit?: number;
  include_details?: boolean;
};

export type PortalJob = {
  source: string;
  id: string;
  title: string;
  company: string | null;
  company_url: string | null;
  location: string | null;
  date: string | null;
  url: string;
  description: string | null;
  salary: string | null;
  work_mode: "remote" | "hybrid" | "onsite" | null;
  employment_type: string | null;
  tags: string[];
  apply_url: string | null;
  raw_url: string | null;
  source_record_id: string;
  source_snapshot_id?: string;
};

export type SourceOutcome = {
  source: string;
  status: "success" | "success_empty" | "failed" | "blocked" | "requires_user_action" | "deferred_quota" | "canceled";
  count: number;
  code: string | null;
  from_cache: boolean;
  fetched_at: string | null;
  next_allowed_at: string | null;
};

export type PortalDeps = {
  fetcher?: (input: string, init?: RequestInit) => Promise<Response>;
  sleeper?: (milliseconds: number) => Promise<void>;
  clock?: () => string;
  signal?: AbortSignal;
  baseUrl?: string;
};

export type PortalSearchResult = { jobs: PortalJob[]; outcome: SourceOutcome; request_url: string };
export type PortalDetailResult = { job: PortalJob; outcome: SourceOutcome };

export type PortalAdapter = {
  id: "linkedin" | "indeed";
  capabilities: { search: true; detail: true; location: true; jobage: boolean; jobage_minutes: boolean; remote: true };
  search(request: PortalSearchRequest, deps?: PortalDeps): Promise<PortalSearchResult>;
  detail(input: string, deps?: PortalDeps): Promise<PortalDetailResult>;
};

function validateRequest(request: PortalSearchRequest, supportsMinutes: boolean): void {
  if (!request.location?.trim()) throw new Error("BAD_ARG:location is required")
  if (request.jobage !== undefined && request.jobage_minutes !== undefined) throw new Error("BAD_ARG:jobage and jobage_minutes are mutually exclusive")
  if (request.jobage !== undefined && (!Number.isInteger(request.jobage) || request.jobage < 1)) throw new Error("BAD_ARG:jobage must be at least 1")
  if (request.jobage_minutes !== undefined && (!supportsMinutes || !Number.isInteger(request.jobage_minutes) || request.jobage_minutes < 1)) throw new Error("BAD_ARG:jobage_minutes must be at least 1")
  if (request.page !== undefined && (!Number.isInteger(request.page) || request.page < 1)) throw new Error("BAD_ARG:page must be at least 1")
  if (request.limit !== undefined && (!Number.isInteger(request.limit) || request.limit < 0)) throw new Error("BAD_ARG:limit must be non-negative")
  if (request.remote !== undefined && !["remote", "hybrid", "onsite"].includes(request.remote)) throw new Error("BAD_ARG:remote must be remote, hybrid, or onsite")
}

function outcome(source: string, count: number, deps: PortalDeps): SourceOutcome {
  return { source, status: count ? "success" : "success_empty", count, code: null, from_cache: false, fetched_at: deps.clock?.() ?? new Date().toISOString(), next_allowed_at: null }
}

function linkedinJob(card: ReturnType<typeof parseLinkedInCards>[number] | ReturnType<typeof parseLinkedInDetail>, detail?: ReturnType<typeof parseLinkedInDetail>): PortalJob {
  const value = detail ?? card
  return { source: "linkedin", id: value.id, title: value.title, company: value.company ?? null, company_url: value.companyUrl ?? null, location: value.location ?? null,
    date: value.date ?? null, url: value.url, description: detail?.description ?? null, salary: null, work_mode: null, employment_type: detail?.employmentType ?? null,
    tags: [detail?.jobFunction, detail?.industries].filter((v): v is string => Boolean(v)), apply_url: detail?.applyUrl ?? null, raw_url: null, source_record_id: value.id }
}

function indeedJob(card: ReturnType<typeof parseIndeedCards>[number] | ReturnType<typeof parseIndeedDetail>): PortalJob {
  return { source: "indeed", id: card.id, title: card.title, company: card.company ?? null, company_url: card.companyUrl ?? null, location: card.location ?? null,
    date: card.date ?? null, url: card.url, description: card.description ?? null, salary: card.salary ?? null, work_mode: (card.workMode as PortalJob["work_mode"]) ?? null,
    employment_type: card.employmentType ?? null, tags: card.tags ?? [], apply_url: card.applyUrl ?? null, raw_url: card.rawUrl ?? null, source_record_id: card.id }
}

export const linkedinAdapter: PortalAdapter = {
  id: "linkedin",
  capabilities: { search: true, detail: true, location: true, jobage: true, jobage_minutes: true, remote: true },
  async search(request, deps = {}) {
    validateRequest(request, true)
    const requestUrl = buildLinkedInSearchUrl(request)
    const html = await linkedinFetch(requestUrl, { fetcher: deps.fetcher as LinkedInFetcher | undefined, sleeper: deps.sleeper, signal: deps.signal } as never)
    const cards = parseLinkedInCards(html).slice(0, request.limit ?? 10)
    return { jobs: cards.map((card) => linkedinJob(card)), outcome: outcome("linkedin", cards.length, deps), request_url: requestUrl }
  },
  async detail(input, deps = {}) {
    const id = normalizeLinkedInId(input)
    if (!id) throw new Error("BAD_ID:invalid LinkedIn job id or URL")
    const url = `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${id}`
    const html = await linkedinFetch(url, { fetcher: deps.fetcher as LinkedInFetcher | undefined, sleeper: deps.sleeper, signal: deps.signal } as never)
    if (!html) throw new Error("NOT_FOUND:LinkedIn job not found")
    const parsed = parseLinkedInDetail(html, id)
    return { job: linkedinJob(parsed, parsed), outcome: outcome("linkedin", 1, deps) }
  },
};

export const indeedAdapter: PortalAdapter = {
  id: "indeed",
  capabilities: { search: true, detail: true, location: true, jobage: true, jobage_minutes: false, remote: true },
  async search(request, deps = {}) {
    validateRequest(request, false)
    const baseUrl = normalizeIndeedBaseUrl(deps.baseUrl)
    const requestUrl = buildIndeedSearchUrl(request, baseUrl)
    const html = await indeedFetch(requestUrl, { fetcher: deps.fetcher as IndeedFetcher | undefined, sleeper: deps.sleeper } as never)
    const cards = parseIndeedCards(html, baseUrl).slice(0, request.limit ?? 10)
    return { jobs: cards.map(indeedJob), outcome: outcome("indeed", cards.length, deps), request_url: requestUrl }
  },
  async detail(input, deps = {}) {
    const baseUrl = normalizeIndeedBaseUrl(deps.baseUrl)
    const id = extractIndeedId(input)
    if (!id) throw new Error("BAD_ID:invalid Indeed job key or URL")
    if (/^https?:/i.test(input) && !isAllowedIndeedHost(input, baseUrl)) throw new Error("BAD_ID:Indeed detail URL host mismatch")
    const html = await indeedFetch(indeedCanonicalUrl(id, baseUrl), { fetcher: deps.fetcher as IndeedFetcher | undefined, sleeper: deps.sleeper } as never)
    if (!html) throw new Error("NOT_FOUND:Indeed job not found")
    return { job: indeedJob(parseIndeedDetail(html, id, baseUrl)), outcome: outcome("indeed", 1, deps) }
  },
};

export const portalAdapters: Record<PortalAdapter["id"], PortalAdapter> = { linkedin: linkedinAdapter, indeed: indeedAdapter };
