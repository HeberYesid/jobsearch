export const marketCategories = {
  technical: "Técnicas",
  language: "Idiomas",
  interpersonal: "Interpersonales",
} as const;

export type MarketCategory = keyof typeof marketCategories;

export const marketSeniorities = {
  junior: "Junior",
  internship: "Prácticas",
  mid: "Intermedio",
  senior: "Senior",
} as const;

export const marketModes = {
  onsite: "Presencial",
  hybrid: "Híbrida",
  remote: "Remota",
} as const;

const marketSources: Record<string, string> = {
  kiwi: "Kiwi", latamcent: "LatamCent", katapult: "Katapult Labs", encora: "Encora", aspenview: "AspenView",
  jeeves: "Jeeves", caseware: "Caseware", himalayas: "Himalayas", hackernews: "Hacker News", yc_startup: "Y Combinator",
  getonboard: "Get on Board",
  remotive: "Remotive",
  remoteok: "Remote OK",
  weworkremotely: "We Work Remotely",
  manual: "Captura manual",
};

export const marketSource = (id: string) => marketSources[id] ?? id;

export type MarketFilters = {
  month?: string;
  searchId: string;
  category: MarketCategory;
  missing: boolean;
};

export type MarketRow = {
  skill: string;
  label: string;
  rank: number | null;
  demand_rank: number | null;
  count: number;
  percent: number;
  previous_rank: number | null;
  previous_demand_rank: number | null;
  in_profile: boolean;
};

export type MarketRanking = {
  month: string;
  category: MarketCategory;
  total: number;
  previous_total: number | null;
  partial: boolean;
  profile_available: boolean;
  months: string[];
  rows: MarketRow[];
  exits: MarketRow[];
  coverage?: { published: number; first_seen: number };
};

export type MarketEvidence = {
  skill: string;
  label: string;
  history: { month: string; count: number; total: number; percent: number | null; rank: number | null; demand_rank: number | null }[];
  jobs: (MarketMention & { id: string; title: string; company: string | null })[];
};

type MarketMention = { phrase: string; excerpt?: string; field?: "title" | "description"; source?: string; attribution?: string; language?: string };
export type JobSkill = MarketMention & { skill: string; label: string; category: MarketCategory };
type JobSkills = { items: JobSkill[]; month: string | null; date_basis: "published" | "first_seen" | null };

export type MarketLocation = { mode: keyof typeof marketModes; region: string; allow_broader: boolean };

export type MarketSearchDraft = {
  id?: string;
  name: string;
  keywords: string[];
  seniorities: (keyof typeof marketSeniorities)[];
  locations: MarketLocation[];
  sources: string[];
  enabled: boolean;
};

export type MarketSearch = MarketSearchDraft & {
  id: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  previous_search_id: string | null;
  include_existing: boolean;
};

export type MarketSettings = {
  searches: MarketSearch[];
  changes: { at: string; description: string; before?: Partial<MarketSearchDraft & EditableMarketSettings> | null; after?: Partial<MarketSearchDraft & EditableMarketSettings> | null }[];
  allowed_sources: string[];
  network_enabled: boolean;
  daily_enabled: boolean;
  next_due_at?: string | null;
  last_run: MarketRun | null;
};

export type EditableMarketSettings = { searches: MarketSearchDraft[]; daily_enabled: boolean; network_enabled: boolean };

export type MarketRun = {
  started_at: string;
  finished_at: string | null;
  status: "running" | "success" | "partial" | "scarce" | "failed" | "interrupted";
  trigger: "manual" | "daily";
  sources: { source: string; status: string; count: number; from_cache: boolean; next_allowed_at?: string | null }[];
  warnings: string[];
};

function filterParams(filters: MarketFilters) {
  const query = new URLSearchParams({ search_id: filters.searchId, category: filters.category });
  if (filters.month) query.set("month", filters.month);
  if (filters.missing) query.set("missing", "1");
  return query;
}

export function createMarketApi(request: <T>(path: string, body?: unknown) => Promise<T>) {
  return {
    ranking: (filters: MarketFilters) => request<MarketRanking>(`market?${filterParams(filters)}`),
    evidence(filters: MarketFilters, skill: string) {
      const query = filterParams(filters);
      query.set("skill", skill);
      return request<MarketEvidence>(`market/evidence?${query}`);
    },
    jobSkills: (id: string) => request<JobSkills>(`market/jobs/${encodeURIComponent(id)}/skills`),
    settings: () => request<MarketSettings>("market/settings"),
    saveSettings: (settings: EditableMarketSettings) => request<MarketSettings>("market/settings", settings),
    refresh: (network = false) => request<MarketRun>("market/refresh", { opt_in: network }),
  };
}

export type MarketApi = ReturnType<typeof createMarketApi>;
