import { AppError, array, choice, hash, id, identifier, object, safeUrl, text } from "../contracts";
import { automaticFeedIds as feedSources, sources, type SourceId } from "../acquisition/registry";
import type { SourceSnapshot } from "../acquisition/http";
import { canonicalUrl, type Job, type Observation } from "../domain/jobs";
import type { RecordValue } from "../storage/database";
import { marketDescription, marketPublicationDate } from "./market-dates";
import type { SearchCoordinator, SourceRun } from "./search";
import type { Workspace } from "./workspace";

const seniorityLevels = ["junior", "internship", "mid", "senior"] as const;
const workModes = ["onsite", "hybrid", "remote"] as const;
const remoteFeeds = new Set<string>(["remoteok", "remotive", "weworkremotely", "himalayas"]);
const backendKeywords = ["backend", "back end"];
const webKeywords = ["fullstack", "full stack", "frontend", "front end", "desarrollador web", "desarrolladora web", "programador web", "programadora web", "web developer", "web development", "web engineer"];
const internshipKeywords = ["software", "backend", "frontend", "fullstack", "programación", "desarrollo web", "desarrollador", "desarrolladora", "developer", "ingeniería de sistemas", "ingeniería informática", "computer science"];
const settingsId = "market-settings";
const day = 86_400_000;

export type MarketLocation = { mode: typeof workModes[number]; region: string; allow_broader: boolean };
export type MarketSearch = RecordValue & {
  name: string; keywords: string[]; seniorities: (typeof seniorityLevels[number])[]; locations: MarketLocation[]; sources: SourceId[]; enabled: boolean;
  created_at: string; updated_at: string; archived_at: string | null; previous_search_id: string | null; include_existing: boolean;
};
type MarketPlan = RecordValue & { network_enabled: boolean; daily_enabled: boolean; next_due_at: string | null };
type MarketCheckpoint = RecordValue & { criteria_hash: string; through: string };
export type MarketChange = RecordValue & { search_id: string | null; at: string; description: string; before: unknown; after: unknown };
export type MarketRun = RecordValue & {
  trigger: "manual" | "daily"; status: "running" | "success" | "partial" | "scarce" | "failed" | "interrupted";
  started_at: string; finished_at: string | null; from: string; to: string;
  network_enabled: boolean; search_ids: string[]; sources: SourceRun[];
  groups: { search_id: string; count: number; in_window_count: number; older_count: number; unknown_date_count: number }[];
  warnings: string[]; capture_failures: number;
};
type MarketJob = {
  title: string; text: string; location?: string | null; location_restrictions?: string[];
  work_mode?: string; employment_type?: string;
};

const normalized = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const internship = /\b(?:intern|internship|practicantes?|practicas|practica (?:profesional|universitaria|laboral|empresarial)|pasant(?:e|ia|ias)|aprendiz|apprentice|apprenticeship|trainee)\b/;
const junior = /\b(?:junior|jr|entry level|new grad|recent graduate|recien graduad[oa]|associate (?:software |backend |frontend )?(?:developer|engineer)|(?:developer|engineer|desarrollador|ingeniero) i)\b/;
const middle = /\b(?:semi senior|semisenior|mid(?: level)?|intermediate|intermedio|developer ii|engineer ii)\b/;
const senior = /\b(?:senior|sr|staff|principal|lead|manager|gerente|director|arquitecto)\b/;
const localColombia = /\b(?:colombia|cucuta|bogota|medellin|cali|barranquilla|cartagena|bucaramanga|pereira|manizales|armenia|ibague|neiva|pasto|villavicencio|tunja|monteria|sincelejo|valledupar|santa marta|norte de santander|soacha|envigado|rionegro|floridablanca|giron|dosquebradas|popayan|riohacha|quibdo|yopal|leticia|arauca|san andres|florencia|mocoa)\b/;
const worldwide = /\b(?:worldwide|global|anywhere|world wide|todo el mundo)\b/;
const coversColombia = /\b(?:latam|lat am|latin america|america latina|latinoamerica|south america|sudamerica|suramerica|americas)\b/;
const remoteMode = /\b(?:remote|remot[oa]|teletrabajo|work from home)\b/;
const clearlyRemote = /\b(?:fully remote|100 remote|100 remot[oa]|totalmente remot[oa]|modalidad remot[oa]|remote first|position is remote|work from home)\b/;
const hybridMode = /\b(?:hibrid[oa]|hybrid)\b/;
const onsiteMode = /\b(?:on site|onsite|presencial|in office)\b/;
const excludesColombia = /\b(?:no|except|excluding|exclude|excludes|excepto|excluye|salvo|excluding candidates in|not available in) colombia\b/;
const relocationRequired = /\b(?:relocation required|must (?:be willing to )?relocate|reubicacion obligatoria|requiere reubicacion)\b/;

function rawMetadata(value: unknown): Partial<MarketJob> {
  if (typeof value === "string") {
    const region = value.match(/<(?:job:)?region\b[^>]*>([^<]+)<\/(?:job:)?region>/i)?.[1];
    return region ? { location: region } : {};
  }
  if (!value || typeof value !== "object") return {};
  const row = value as Record<string, unknown>;
  const metadata: Partial<MarketJob> = {};
  if (typeof row.location === "string" && row.location.trim()) metadata.location = row.location;
  if (typeof row.work_mode === "string") metadata.work_mode = row.work_mode;
  if (typeof row.employment_type === "string") metadata.employment_type = row.employment_type;
  else if (typeof row.job_type === "string") metadata.employment_type = row.job_type;
  if (Array.isArray(row.location_restrictions)) metadata.location_restrictions = row.location_restrictions.filter((value): value is string => typeof value === "string");
  return metadata;
}

function matches(job: MarketJob, search: MarketSearch, keywords: string[], feed: string): boolean {
  const title = normalized(job.title);
  if (!keywords.some(keyword => ` ${title} `.includes(` ${keyword} `))) return false;
  const role = `${title} ${normalized(job.employment_type ?? "")}`;
  const level = middle.test(title) ? "mid" : senior.test(title) ? "senior" : internship.test(role) ? "internship" : junior.test(role) ? "junior" : null;
  if (search.seniorities.length && (!level || !search.seniorities.includes(level))) return false;
  if (!search.locations.length) return true;

  const description = normalized(job.text), location = normalized(job.location ?? "");
  const mode = normalized(job.work_mode ?? ""), locationAndTitle = `${location} ${title}`;
  const modeLine = job.text.match(/^[ \t]*(?:work mode|modalidad|work arrangement)\s*:([^\r\n]+)/im)?.[1]?.trim() ?? "";
  const explicitMode = mode || normalized(modeLine) || locationAndTitle;
  const locationLine = normalized(job.text.match(/^[ \t]*(?:location|ubicaci[oó]n|where|lugar de trabajo|pa[ií]s)\s*:([^\r\n]+)/im)?.[1] ?? "");
  const eligibleText = description.match(/\b(?:based in|located in|location|ubicacion|desde|candidatos de|candidatos en|residentes en|remote(?: (?:from|in))?|remot[oa](?: (?:desde|en))?) (?:colombia|cucuta|latam|latinoamerica|latin america|worldwide)\b/)?.[0] ?? "";
  const place = location || locationLine || `${title} ${eligibleText}`;
  const restrictions = normalized((job.location_restrictions ?? []).join(" "));
  const jobMode = hybridMode.test(explicitMode) ? "hybrid" : onsiteMode.test(explicitMode) ? "onsite" :
    remoteFeeds.has(feed) || remoteMode.test(explicitMode) || (!mode && (remoteMode.test(`${locationLine} ${eligibleText}`) || clearlyRemote.test(description))) ? "remote" : "onsite";
  if (jobMode === "remote" && relocationRequired.test(description)) return false;
  return search.locations.some(target => {
    if (target.mode !== jobMode) return false;
    const region = normalized(target.region), eligible = jobMode === "remote" && restrictions ? restrictions : place;
    const broad = jobMode === "remote" && target.allow_broader;
    if (region !== "colombia") return ` ${eligible} `.includes(` ${region} `) || (broad && worldwide.test(eligible));
    if (excludesColombia.test(`${restrictions} ${place} ${description}`)) return false;
    return localColombia.test(eligible) || (broad && (coversColombia.test(eligible) || worldwide.test(eligible)));
  });
}

function booleanField(value: unknown, previous: boolean, field: string): boolean {
  if (value === undefined) return previous;
  if (typeof value !== "boolean") throw new AppError("INVALID_FIELD", `Revisa el campo ${field}.`);
  return value;
}

function threeMonthsBefore(time: number): string {
  const date = new Date(time), originalDay = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - 3);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(originalDay, lastDay));
  return date.toISOString();
}

// Preserve the UTF-16 ordering used by existing criteria hashes across locales.
function compareKeys(a: string, b: string) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export class MarketCollection {
  private active?: Promise<MarketRun>;
  private controller?: AbortController;
  private trigger?: MarketRun["trigger"];
  private timer?: ReturnType<typeof setInterval>;
  private stopping = false;
  private readonly clock: () => number;

  constructor(private readonly w: Workspace, private readonly search: SearchCoordinator, options: { clock?: () => number } = {}) {
    this.clock = options.clock ?? Date.now;
    const startedAt = this.now();
    this.w.store.atomic(() => {
      if (!this.w.store.get("market_settings", settingsId)) {
        this.w.store.insert("market_settings", { id: settingsId, network_enabled: false, daily_enabled: false, next_due_at: null });
        const defaults: [string, string, MarketSearch["seniorities"], string[]][] = [
          ["market-backend-junior", "Backend junior", ["junior"], backendKeywords],
          ["market-web-junior", "Fullstack/Web junior", ["junior"], webKeywords],
          ["market-development-internship", "Prácticas de desarrollo", ["internship"], internshipKeywords],
        ];
        for (const [id, name, seniorities, keywords] of defaults) {
          const locations: MarketLocation[] = [
            { mode: "onsite", region: "Cúcuta", allow_broader: false }, { mode: "hybrid", region: "Cúcuta", allow_broader: false },
            { mode: "remote", region: "Colombia", allow_broader: seniorities.includes("junior") },
          ];
          const search = this.w.store.insert<MarketSearch>("market_search", { id, name, keywords, seniorities, locations, sources: feedSources,
            enabled: true, created_at: startedAt, updated_at: startedAt, archived_at: null, previous_search_id: null, include_existing: true });
          this.recordChange(id, `Búsqueda inicial: ${name}`, null, search, startedAt);
        }
        this.reindex(this.searches(), threeMonthsBefore(this.clock()), startedAt);
      }
      for (const previous of this.runs()) {
        if (previous.status === "running") this.w.store.update("market_run", { ...previous, status: "interrupted", finished_at: startedAt,
          warnings: [...previous.warnings, "La ejecución se interrumpió antes de completarse."] });
      }
    });
  }

  get isBusy() { return this.active !== undefined; }
  private now() { return new Date(this.clock()).toISOString(); }
  private plan() { return this.w.store.get<MarketPlan>("market_settings", settingsId)!; }
  searches() { return this.w.store.list<MarketSearch>("market_search"); }
  runs() { return this.w.store.list<MarketRun>("market_run"); }
  memberships() { return this.w.store.marketMemberships(); }
  settings() {
    const { network_enabled, daily_enabled, next_due_at } = this.plan();
    return { network_enabled, daily_enabled, next_due_at, searches: this.searches(), allowed_sources: feedSources,
      changes: this.w.store.list<MarketChange>("market_change").toReversed(), last_run: this.runs().at(-1) ?? null };
  }

  save(value: unknown) {
    const input = object(value), previousPlan = this.plan(), at = this.now();
    const network_enabled = booleanField(input.network_enabled, previousPlan.network_enabled, "network_enabled");
    const daily_enabled = booleanField(input.daily_enabled, previousPlan.daily_enabled, "daily_enabled");
    const next_due_at = daily_enabled ? previousPlan.next_due_at ?? at : null;
    const edited = input.searches === undefined ? [] : array(input.searches, 100).map(value => this.parseSearch(value, at));
    if (new Set(edited.map(({ search, previous }) => previous?.id ?? search.id)).size !== edited.length) throw new AppError("DUPLICATE_MARKET_SEARCH");

    this.w.store.atomic(() => {
      for (const { search, previous } of edited) {
        if (previous?.id === search.id && previous.name === search.name && previous.enabled === search.enabled) continue;
        if (previous?.id === search.id) this.w.store.update("market_search", search);
        else {
          if (previous) this.w.store.update("market_search", { ...previous, enabled: false, archived_at: at, updated_at: at });
          this.w.store.insert("market_search", search);
        }
        const action = previous ? previous.id === search.id ? "Búsqueda editada" : "Nueva versión de búsqueda" : "Búsqueda creada";
        this.recordChange(search.id, `${action}: ${search.name}`, previous, search, at);
      }
      if (network_enabled !== previousPlan.network_enabled || daily_enabled !== previousPlan.daily_enabled) {
        const next = { ...previousPlan, network_enabled, daily_enabled, next_due_at };
        this.w.store.update("market_settings", next);
        this.recordChange(null, "Configuración de recolección actualizada", previousPlan, next, at);
      }
    });
    if ((previousPlan.network_enabled && !network_enabled) || (this.trigger === "daily" && !daily_enabled)) this.controller?.abort();
    return this.settings();
  }

  private parseSearch(value: unknown, at: string) {
    const input = object(value), searchId = input.id === undefined ? id() : identifier(input.id);
    const previous = this.w.store.get<MarketSearch>("market_search", searchId);
    if (input.id !== undefined && !previous) throw new AppError("MARKET_SEARCH_NOT_FOUND", "No se encontró la búsqueda.", 404);
    if (previous?.archived_at) throw new AppError("MARKET_SEARCH_ARCHIVED", "La versión archivada es de solo lectura.", 409);
    const name = text(input.name ?? previous?.name, "name", false, 200).trim();
    const keywords = array(input.keywords ?? previous?.keywords, 30).map(value => text(value, "keyword", false, 200).trim());
    if (!keywords.length || keywords.some(keyword => !normalized(keyword))) throw new AppError("INVALID_SEARCH_CRITERIA", "Incluye al menos una palabra clave válida.");
    const seniorities = array(input.seniorities ?? previous?.seniorities ?? [], seniorityLevels.length).map(value => choice(value, seniorityLevels));
    const locations = array(input.locations ?? previous?.locations ?? [], 30).map(value => {
      const entry = object(value), region = text(entry.region, "region", false, 200).trim(), mode = choice(entry.mode, workModes);
      if (!normalized(region)) throw new AppError("INVALID_SEARCH_CRITERIA", "Incluye una ubicación válida.");
      return { mode, region, allow_broader: booleanField(entry.allow_broader, false, "allow_broader") };
    });
    const selected = array(input.sources ?? previous?.sources ?? feedSources, feedSources.length).map(source => choice(source, feedSources));
    const search: MarketSearch = { id: searchId, name, keywords: [...new Set(keywords)], seniorities: [...new Set(seniorities)], locations, sources: [...new Set(selected)],
      enabled: booleanField(input.enabled, previous?.enabled ?? true, "enabled"), created_at: previous?.created_at ?? at, updated_at: at,
      include_existing: previous?.include_existing ?? false, archived_at: null, previous_search_id: previous?.previous_search_id ?? null };
    if (previous && this.criteriaHash(previous) !== this.criteriaHash(search)) {
      Object.assign(search, { id: id(), previous_search_id: previous.id, created_at: at, include_existing: false });
    }
    return { search, previous };
  }
  private criteriaHash(search: MarketSearch) {
    return hash({ keywords: [...new Set(search.keywords.map(normalized))].sort(compareKeys), seniorities: [...search.seniorities].sort(compareKeys), sources: [...search.sources].sort(compareKeys),
      locations: [...new Set(search.locations.map(location => `${location.mode}:${normalized(location.region)}:${location.allow_broader}`))].sort(compareKeys) });
  }

  private recordChange(searchId: string | null, description: string, before: unknown, after: unknown, at: string) {
    this.w.store.insert<MarketChange>("market_change", { id: id(), search_id: searchId, at, description, before, after }, searchId);
  }

  refresh(value: unknown = {}): Promise<MarketRun> {
    return Promise.resolve().then(() => {
      const input = object(value), searchId = input.search_id === undefined ? undefined : identifier(input.search_id);
      const optIn = booleanField(input.opt_in, this.plan().network_enabled, "opt_in");
      return this.launch("manual", optIn, searchId);
    });
  }

  tick(): Promise<MarketRun | null> {
    const plan = this.plan();
    if (this.stopping || this.isBusy || (plan.network_enabled && this.search.isBusy) || !plan.daily_enabled || !plan.next_due_at || plan.next_due_at > this.now()) return Promise.resolve(null);
    return this.launch("daily", plan.network_enabled);
  }

  start() {
    if (this.timer || this.stopping) return;
    const tick = () => { void this.tick().catch(() => undefined); };
    this.timer = setInterval(tick, 30_000);
    this.timer.unref();
    tick();
  }

  async close() {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    this.controller?.abort();
    await this.active?.catch(() => undefined);
  }

  private launch(trigger: MarketRun["trigger"], networkEnabled: boolean, searchId?: string): Promise<MarketRun> {
    if (this.stopping) return Promise.reject(new AppError("SERVICE_STOPPING"));
    if (this.isBusy || (networkEnabled && this.search.isBusy)) return Promise.reject(new AppError("MARKET_BUSY", "Ya hay una recolección o búsqueda en curso.", 409));
    if (searchId) {
      const target = this.w.store.get<MarketSearch>("market_search", searchId);
      if (!target) return Promise.reject(new AppError("MARKET_SEARCH_NOT_FOUND", "No se encontró la búsqueda.", 404));
      if (!target.enabled) return Promise.reject(new AppError("MARKET_SEARCH_DISABLED", "La búsqueda está pausada o archivada.", 409));
    }

    const controller = new AbortController();
    this.controller = controller;
    this.trigger = trigger;
    this.active = this.collect(trigger, networkEnabled, controller.signal, searchId).finally(() => {
      this.active = undefined;
      this.controller = undefined;
      this.trigger = undefined;
    });
    return this.active;
  }

  private async collect(trigger: MarketRun["trigger"], networkEnabled: boolean, signal: AbortSignal, searchId?: string) {
    const time = this.clock(), at = new Date(time).toISOString(), from = threeMonthsBefore(time);
    const selected = this.searches().filter(search => search.enabled && (!searchId || search.id === searchId));
    const requested = [...new Set(selected.flatMap(search => search.sources))];
    const run = this.w.store.insert<MarketRun>("market_run", { id: id(), trigger, status: "running", started_at: at, finished_at: null,
      from, to: at, network_enabled: networkEnabled, search_ids: selected.map(search => search.id), sources: [], groups: [], warnings: [], capture_failures: 0 });
    try {
      if (networkEnabled && requested.length) run.sources = await this.search.collectMarketSnapshots(requested, signal);
      run.to = this.now();
      if (!networkEnabled) run.warnings.push("Red no autorizada para esta ejecución; se usaron ofertas y cachés locales.");
      if (!requested.length) run.warnings.push("No se seleccionaron fuentes automáticas.");
      else run.warnings.push("Los feeds configurados ofrecen instantáneas, sin archivo paginado de tres meses; la cobertura histórica depende de la caché y de las importaciones locales.");
      if (requested.length && requested.every(source => remoteFeeds.has(source)) && selected.some(search => search.locations.some(location => location.mode !== "remote"))) run.warnings.push("Los feeds automáticos actuales son remotos; la cobertura presencial e híbrida depende de ofertas locales e importaciones.");
      if (signal.aborted) {
        run.status = "interrupted";
        run.warnings.push("La ejecución se interrumpió. Los datos locales ya guardados se conservan.");
      } else {
        this.w.store.atomic(() => {
          const current = this.searches().filter(search => search.enabled && run.search_ids.includes(search.id));
          run.capture_failures = this.captureCached(current, from, run.to);
          run.groups = this.reindex(current, from, run.to);
          const unavailable = run.sources.filter(source => !["success", "success_empty"].includes(source.status)).length;
          const scarce = !run.groups.length || run.groups.some(group => group.in_window_count === 0);
          if (scarce) run.warnings.push("Uno o más grupos no tienen ofertas con fecha de publicación confirmada en el periodo.");
          if (run.capture_failures) run.warnings.push(`${run.capture_failures} ofertas no pudieron validarse y guardarse.`);
          if (unavailable) run.warnings.push(`${unavailable} fuentes no pudieron consultarse; revisa el estado de cada fuente.`);
          const anyOffers = run.groups.some(group => group.count > 0);
          if (unavailable || run.capture_failures) run.status = anyOffers || unavailable < run.sources.length ? "partial" : "failed";
          else run.status = scarce ? "scarce" : "success";
          this.finish(run, time);
        });
        return run;
      }
    } catch (error) {
      run.status = "failed";
      run.groups = [];
      run.capture_failures = 0;
      run.warnings.push(error instanceof AppError ? error.code : "No se pudo completar la recolección; los resultados anteriores se conservan.");
    }
    this.w.store.atomic(() => this.finish(run, time));
    return run;
  }

  private finish(run: MarketRun, startedAt: number) {
    run.finished_at = this.now();
    this.w.store.update("market_run", run);
    const plan = this.plan();
    if (run.trigger === "daily" && run.status !== "interrupted" && plan.daily_enabled) {
      this.w.store.update("market_settings", { ...plan, next_due_at: new Date(startedAt + day).toISOString() });
    }
  }

  private captureCached(searches: MarketSearch[], from: string, to: string): number {
    const selected = searches.filter(search => search.sources.length).map(search => {
      const checkpointId = `${search.id}:cache`, criteriaHash = this.criteriaHash(search);
      const checkpoint = this.w.store.get<MarketCheckpoint>("market_checkpoint", checkpointId);
      const initial = search.include_existing || from > search.created_at ? from : search.created_at;
      const since = checkpoint?.criteria_hash === criteriaHash && checkpoint.through > initial && checkpoint.through <= to ? checkpoint.through : initial;
      return { search, checkpointId, criteriaHash, checkpoint, since, keywords: search.keywords.map(normalized) };
    });
    if (!selected.length) return 0;

    // Combine sources by lower bound so an edited search does not force a replay of unrelated feeds.
    const lowerBounds = new Map<SourceId, string>();
    for (const { search, since } of selected) for (const source of search.sources) {
      if (since < (lowerBounds.get(source) ?? "~")) lowerBounds.set(source, since);
    }
    const byDate = new Map<string, SourceId[]>();
    for (const [source, since] of lowerBounds) byDate.set(since, [...(byDate.get(since) ?? []), source]);

    const failures = this.captureSnapshots(from, to, byDate, selected);
    for (const { search, checkpointId, criteriaHash, checkpoint } of selected) {
      const next = { id: checkpointId, criteria_hash: criteriaHash, through: to };
      if (checkpoint) this.w.store.update("market_checkpoint", next);
      else this.w.store.insert("market_checkpoint", next, search.id);
    }
    return failures;
  }

  private captureSnapshots(from: string, to: string, byDate: Map<string, SourceId[]>, selected: { search: MarketSearch; since: string; keywords: string[] }[]): number {
    let failures = 0;
    const seen = new Set<string>(), fromTime = Date.parse(from), toTime = Date.parse(to);
    for (const [since, sourceIds] of byDate) for (const snapshot of this.w.store.sourceSnapshotsSince<SourceSnapshot>(since, sourceIds)) {
      if (snapshot.fetched_at > to) continue;
      const groups = selected.filter(group => group.since <= snapshot.fetched_at && group.search.sources.includes(snapshot.source));
      if (!groups.length) continue;
      for (const job of snapshot.jobs) {
        const identity = `${snapshot.source}:${job.source_id}`;
        if (seen.has(identity)) continue;
        seen.add(identity);
        if (job.expires_at && Date.parse(job.expires_at) <= toTime) continue;
        const postedAt = Date.parse(job.posted_at ?? "");
        const windowStart = job.posted_at?.length === 10 ? Date.parse(from.slice(0, 10)) : fromTime;
        if (postedAt < windowStart || postedAt > toTime) continue;
        const metadata = rawMetadata(job.raw), candidate = { ...job, ...metadata, location: job.location ?? metadata.location };
        if (!groups.some(({ search, keywords }) => matches(candidate, search, keywords, snapshot.source))) continue;
        try {
          const url = safeUrl(job.url)!, applyUrl = safeUrl(job.apply_url, true);
          const previous = this.w.store.findMatchingJob(identity, canonicalUrl(url), applyUrl ? canonicalUrl(applyUrl) : null, null);
          if ((previous?.fetched_at ?? "") > snapshot.fetched_at) continue;
          this.w.captureJob({ ...candidate, text: job.text || job.title, raw_source: job.raw, attribution: job.attribution ?? sources[snapshot.source].attribution },
            { source: snapshot.source, recordId: job.source_id, fetchedAt: snapshot.fetched_at, snapshotId: snapshot.source_snapshot_id });
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          failures++;
        }
      }
    }
    return failures;
  }

  private reindex(searches: MarketSearch[], from: string, to: string): MarketRun["groups"] {
    const jobs = this.w.store.list<Job>("job"), byId = new Map(jobs.map(job => [job.id, job]));
    const metadataByObservation = new Map(jobs.map(job => {
      const observation = this.w.store.get<Observation>("observation", job.observation_id);
      if (!observation) return [job.observation_id, null] as const;
      const raw = observation.raw && typeof observation.raw === "object" ? observation.raw as Record<string, unknown> : {};
      const metadata = { ...rawMetadata(raw.legacy), ...rawMetadata(raw.raw_source), ...rawMetadata(raw) };
      return [observation.id, { metadata, description: marketDescription(observation), postedAt: marketPublicationDate(observation) }];
    }));
    const canonical = (job: Job) => job.canonical_id ? this.w.canonicalJobId(job.id) : job.id;
    const fromTime = Date.parse(from.slice(0, 10)), toTime = Date.parse(to);
    const existing = new Map<string, string[]>();
    for (const { search_id, job_id } of this.memberships()) {
      const group = existing.get(search_id);
      if (group) group.push(job_id);
      else existing.set(search_id, [job_id]);
    }
    const publication = (job: Job) => metadataByObservation.get(job.observation_id)?.postedAt ?? marketPublicationDate(job);
    return searches.map(search => {
      const byCanonical = new Map<string, number>(), keywords = search.keywords.map(normalized);
      const addedAfter = search.include_existing ? null : this.w.store.marketJobsAddedAfter(search.id);
      const existingIds = new Set(existing.get(search.id));
      for (const jobId of existingIds) {
        const job = byId.get(jobId);
        if (!job) continue;
        const key = canonical(job), date = Date.parse(publication(byId.get(key)!) ?? publication(job) ?? "");
        byCanonical.set(key, Number.isFinite(date) ? date : -Infinity);
      }
      for (const job of jobs) {
        if (feedSources.some(source => source === job.source) && !search.sources.some(source => source === job.source)) continue;
        const key = canonical(job);
        if (addedAfter && !addedAfter.has(key)) continue;
        const current = metadataByObservation.get(job.observation_id), metadata = current?.metadata;
        const candidate = { ...metadata, ...job, location: job.location ?? metadata?.location, text: current?.description ?? job.text,
          location_restrictions: job.location_restrictions?.length ? job.location_restrictions : metadata?.location_restrictions };
        if (!matches(candidate, search, keywords, job.source)) continue;
        const primary = byId.get(key)!;
        const postedAt = Date.parse(publication(primary) ?? publication(job) ?? "");
        if (postedAt > toTime) continue;
        byCanonical.set(key, Math.max(byCanonical.get(key) ?? -Infinity, Number.isFinite(postedAt) ? postedAt : -Infinity));
      }
      if (existingIds.size !== byCanonical.size || [...byCanonical.keys()].some(jobId => !existingIds.has(jobId))) {
        this.w.store.replaceMarketMembership(search.id, [...byCanonical.keys()]);
      }
      const dates = [...byCanonical.values()];
      return { search_id: search.id, count: byCanonical.size, in_window_count: dates.filter(date => date >= fromTime).length,
        older_count: dates.filter(date => Number.isFinite(date) && date < fromTime).length, unknown_date_count: dates.filter(date => !Number.isFinite(date)).length };
    });
  }
}
