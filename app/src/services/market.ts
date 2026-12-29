import { AppError, identifier, object, text } from "../contracts";
import { eligible, type Profile } from "../domain/profile";
import type { MarketDateFields, MarketJobText, Store } from "../storage/database";
import { marketDate, marketFirstSeenDate, marketPublicationDate } from "./market-dates";
import { extractMarketSkills, findMarketSkill, marketCategories, type MarketCategory, type MarketSkill, type SkillMention } from "./market-skills";
import type { MarketSearch, MarketRun } from "./market-collection";
import { Workspace } from "./workspace";

type MarketFilters = { month: string; search_id: string | null; category: MarketCategory; missing: boolean; top: number };
type MarketJob = {
  id: string; jobIds: string[]; month: string;
  dateBasis: "published" | "first_seen";
};
type SourcedMention = SkillMention & Pick<MarketJobText, "source" | "language">;
type Ranked = MarketSkill & { rank: number; demand_rank: number; count: number };
type MarketRow = MarketSkill & { rank: number | null; demand_rank: number | null; count: number; percent: number; previous_rank: number | null; previous_demand_rank: number | null; in_profile: boolean };
type MonthData = { jobs: MarketJob[]; mentions: Map<string, { job: MarketJobText; mention: SourcedMention }[]>; ranked: Ranked[] };
const emptyMonth: MonthData = { jobs: [], mentions: new Map(), ranked: [] };

function optionalFilter(value: unknown, field: string): string {
  if (value === undefined || value === "") return "";
  return text(value, field, false, 100).trim();
}

function parseMarketFilters(value: unknown, current: string): MarketFilters {
  const input = object(value);
  const month = optionalFilter(input.month, "month") || current;
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) || month > current) {
    throw new AppError("INVALID_MARKET_MONTH", "Elige un mes válido, igual o anterior al mes actual (AAAA-MM).");
  }
  const category = (optionalFilter(input.category, "category").toLowerCase() || "technical") as MarketCategory;
  if (!marketCategories.includes(category)) throw new AppError("INVALID_MARKET_CATEGORY", "Categoría de habilidades no reconocida.");
  const search = optionalFilter(input.search_id, "search_id");
  const missing = optionalFilter(input.missing, "missing");
  if (missing && !["0", "1"].includes(missing)) throw new AppError("INVALID_MARKET_PROFILE_FILTER", "El filtro de brechas debe ser 0 o 1.");
  const top = optionalFilter(input.top, "top") || "10";
  if (!/^\d{1,3}$/.test(top) || Number(top) < 1 || Number(top) > 100) throw new AppError("INVALID_MARKET_TOP", "El top debe estar entre 1 y 100.");
  return { month, category, search_id: search && search !== "all" ? identifier(search) : null, missing: missing === "1", top: Number(top) };
}

function shiftMonth(month: string, change: number): string {
  const cursor = new Date(`${month}-01T00:00:00.000Z`);
  cursor.setUTCMonth(cursor.getUTCMonth() + change);
  return cursor.toISOString().slice(0, 7);
}

function lowest<T extends string>(values: (T | null)[]): T | undefined {
  return values.filter((value): value is T => value !== null).sort((a, b) => a.localeCompare(b))[0];
}

function marketJobs(db: Store) {
  const jobs = db.marketJobLinks();
  const ids = new Map(jobs.map(job => [job.id, job]));
  const groups = new Map<string, string[]>();
  const canonicalIds = new Map<string, string>();
  for (const job of jobs) {
    let primary = job;
    const visited = new Set([primary.id]);
    while (primary.canonical_id && ids.has(primary.canonical_id) && !visited.has(primary.canonical_id)) {
      primary = ids.get(primary.canonical_id)!;
      visited.add(primary.id);
    }
    canonicalIds.set(job.id, primary.id);
    if (!groups.has(primary.id)) groups.set(primary.id, []);
    groups.get(primary.id)!.push(job.id);
  }
  return { groups, canonicalIds };
}

function dateMarketJob(id: string, jobIds: string[], records: MarketDateFields[]): MarketJob | null {
  const publicationDate = (record: MarketDateFields) => marketPublicationDate(record, record.legacy_posted_at);
  const firstSeen = lowest(records.map(record => marketFirstSeenDate(record, record.legacy_first_seen)));
  // A date on the current canonical observation wins over conflicting duplicate/source dates.
  const job = records.find(record => record.id === id);
  const current = records.find(record => record.id === job?.observation_id) ?? job;
  const publication = (current ? publicationDate(current) : null) ?? lowest(records.map(publicationDate));
  if (!publication && !firstSeen) return null;
  return { id, jobIds, month: (publication ?? firstSeen!).slice(0, 7), dateBasis: publication ? "published" : "first_seen" };
}

function marketMentions(id: string, jobIds: string[], texts: Map<string, MarketJobText>): SourcedMention[] {
  const skills = new Map<string, SourcedMention>();
  for (const jobId of [id, ...jobIds.filter(jobId => jobId !== id)]) {
    const job = texts.get(jobId);
    if (!job) continue;
    for (const mention of extractMarketSkills(job.title, job.description)) {
      if (!skills.has(mention.skill)) skills.set(mention.skill, { ...mention, source: job.source, language: job.language });
    }
  }
  return [...skills.values()];
}

function profileSkills(db: Store) {
  const latest = db.list<Profile>("profile").at(-1);
  const keys = new Set<string>();
  if (!latest?.approved) return { keys, available: false };
  const profile = new Workspace(db).profile(latest.id);
  let usable = false;
  for (const language of ["es", "en"] as const) {
    for (const claim of eligible(profile, language).usable) {
      usable = true;
      for (const mention of extractMarketSkills("", claim.variants[language]!)) keys.add(mention.skill);
    }
  }
  return { keys, available: usable };
}

function monthData(db: Store, jobs: MarketJob[], category: MarketCategory): MonthData {
  const mentions: MonthData["mentions"] = new Map();
  const texts = new Map(db.marketJobTexts(jobs.flatMap(group => group.jobIds)).map(job => [job.id, job]));
  for (const group of jobs) {
    const job = texts.get(group.id)!;
    for (const mention of marketMentions(group.id, group.jobIds, texts)) {
      if (mention.category !== category) continue;
      if (!mentions.has(mention.skill)) mentions.set(mention.skill, []);
      mentions.get(mention.skill)!.push({ job, mention });
    }
  }
  const byFrequency = [...mentions.entries()].sort(([aSkill, a], [bSkill, b]) => b.length - a.length || aSkill.localeCompare(bSkill));
  let demandRank = 0;
  const ranked = byFrequency.map(([skill, jobs], index) => {
    const rank = index + 1;
    // El orden del top se mantiene estable; el puesto por demanda es compartido en empates.
    if (jobs.length !== byFrequency[index - 1]?.[1].length) demandRank = rank;
    return { skill, label: jobs[0]!.mention.label, category, count: jobs.length, rank, demand_rank: demandRank };
  });
  return { jobs, mentions, ranked };
}

function marketContext(db: Store, value: unknown) {
  const current = new Date().toISOString().slice(0, 7);
  const filters = parseMarketFilters(value, current);
  const { groups, canonicalIds } = marketJobs(db);
  const searches = db.list<MarketSearch>("market_search");
  const selected = filters.search_id ? searches.filter(search => search.id === filters.search_id) : searches;
  if (filters.search_id && !selected.length) throw new AppError("MARKET_SEARCH_NOT_FOUND", "No se encontró la búsqueda de mercado.", 404);

  const selectedIds = new Set(selected.map(search => search.id));
  const currentIds = new Set(selected.filter(search => search.enabled || filters.search_id).map(search => search.id));
  const attributed = new Set<string>(), currentAttributed = new Set<string>();
  for (const link of db.marketMemberships()) {
    const jobId = canonicalIds.get(link.job_id);
    if (!jobId || !selectedIds.has(link.search_id)) continue;
    attributed.add(jobId);
    if (currentIds.has(link.search_id)) currentAttributed.add(jobId);
  }

  const datesByGroup = new Map<string, MarketDateFields[]>();
  for (const row of db.marketJobDates([...attributed].flatMap(id => groups.get(id)!))) {
    const id = canonicalIds.get(row.job_id)!;
    if (!datesByGroup.has(id)) datesByGroup.set(id, []);
    datesByGroup.get(id)!.push(row);
  }
  const months = new Map<string, MarketJob[]>();
  for (const jobId of attributed) {
    const job = dateMarketJob(jobId, groups.get(jobId)!, datesByGroup.get(jobId) ?? []);
    if (!job || job.month > current || (job.month === current && !currentAttributed.has(jobId))) continue;
    if (!months.has(job.month)) months.set(job.month, []);
    months.get(job.month)!.push(job);
  }
  const runs = db.list<MarketRun>("market_run").filter(run => !filters.search_id || run.search_ids.includes(filters.search_id));
  const startMonth = (lowest(runs.map(run => marketDate(run.started_at)))
    ?? lowest(selected.map(search => marketDate(search.created_at))))?.slice(0, 7) ?? current;
  const initialWindow = shiftMonth(startMonth, -3);
  const earliest = [...months.keys(), filters.month, initialWindow].sort((a, b) => a.localeCompare(b))[0]!;
  const history: string[] = [];
  for (let month = earliest; month <= current; month = shiftMonth(month, 1)) history.push(month);
  return { filters, months, history, current, startMonth, initialWindow };
}

const percent = (count: number, total: number) => total ? Number((count * 100 / total).toFixed(1)) : 0;

function coverage(data: MonthData) {
  const published = data.jobs.filter(item => item.dateBasis === "published").length;
  const withSkills = new Set([...data.mentions.values()].flatMap(evidence => evidence.map(item => item.job.id))).size;
  return { total: data.jobs.length, published, first_seen: data.jobs.length - published, with_skills: withSkills, without_skills: data.jobs.length - withSkills };
}

export function marketReport(db: Store, value: unknown = {}) {
  const { filters, months, history, current, startMonth, initialWindow } = marketContext(db, value);
  const previousMonth = shiftMonth(filters.month, -1);
  const selected = monthData(db, months.get(filters.month) ?? [], filters.category);
  const previous = monthData(db, months.get(previousMonth) ?? [], filters.category);
  const profile = profileSkills(db);
  const selectedBySkill = new Map(selected.ranked.map(row => [row.skill, row]));
  const previousBySkill = new Map(previous.ranked.map(row => [row.skill, row]));
  const total = selected.jobs.length;
  function row(skill: MarketSkill): MarketRow {
    const current = selectedBySkill.get(skill.skill), last = previousBySkill.get(skill.skill);
    const count = current?.count ?? 0;
    return { skill: skill.skill, label: skill.label, category: skill.category, rank: current?.rank ?? null, demand_rank: current?.demand_rank ?? null, count,
      percent: percent(count, total), previous_rank: last?.rank ?? null, previous_demand_rank: last?.demand_rank ?? null, in_profile: profile.keys.has(skill.skill) };
  }
  const visible = (item: MarketRow) => !filters.missing || !item.in_profile;
  const rows = selected.ranked.slice(0, filters.top).map(row).filter(visible);
  const comparable = total > 0 && previous.jobs.length > 0;
  const exits = comparable ? previous.ranked.slice(0, filters.top).map(row).filter(item => (item.rank ?? Infinity) > filters.top).filter(visible) : [];
  return { month: filters.month, category: filters.category, search_id: filters.search_id, total, previous_total: previous.jobs.length,
    previous_month: previousMonth, partial: filters.month === current || (filters.month >= initialWindow && filters.month <= startMonth),
    months: history.toReversed(), rows, exits, entries: comparable ? rows.filter(item => (item.previous_rank ?? Infinity) > filters.top) : [],
    comparable, coverage: coverage(selected), previous_coverage: coverage(previous), profile_available: profile.available };
}

export function marketEvidence(db: Store, value: unknown, requestedSkill: string) {
  const skill = findMarketSkill(text(requestedSkill, "skill", false, 100));
  if (!skill) throw new AppError("MARKET_SKILL_NOT_FOUND", "No se encontró esa habilidad en el catálogo de mercado.", 404);
  const { filters, months, history } = marketContext(db, value);
  if (object(value).category && filters.category !== skill.category) {
    throw new AppError("INVALID_MARKET_CATEGORY", "La habilidad no pertenece a la categoría seleccionada.");
  }
  let selected = emptyMonth;
  const timeline = history.map(month => {
    const data = monthData(db, months.get(month) ?? [], skill.category);
    if (month === filters.month) selected = data;
    const rank = data.ranked.find(row => row.skill === skill.skill);
    const total = data.jobs.length, count = rank?.count ?? 0;
    return { month, count, total, percent: total ? percent(count, total) : null, rank: rank?.rank ?? null, demand_rank: rank?.demand_rank ?? null };
  });
  const jobs = (selected.mentions.get(skill.skill) ?? []).map(({ job, mention }) => ({ id: job.id, title: job.title, company: job.company,
    phrase: mention.phrase, excerpt: mention.excerpt, field: mention.field, source: mention.source, language: mention.language }));
  return { ...skill, history: timeline, jobs };
}

export function marketJobSkills(db: Store, jobId: string) {
  const { groups, canonicalIds } = marketJobs(db);
  const id = canonicalIds.get(identifier(jobId));
  if (!id) throw new AppError("JOB_NOT_FOUND", "No se encontró la oferta.", 404);
  const jobIds = groups.get(id)!;
  const dated = dateMarketJob(id, jobIds, db.marketJobDates(jobIds));
  const texts = new Map(db.marketJobTexts(jobIds).map(job => [job.id, job]));
  return { month: dated?.month ?? null, date_basis: dated?.dateBasis ?? null,
    items: marketMentions(id, jobIds, texts).sort((a, b) => marketCategories.indexOf(a.category) - marketCategories.indexOf(b.category) || a.label.localeCompare(b.label, "es")) };
}
