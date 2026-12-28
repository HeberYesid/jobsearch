import type { JobDate, JobDates } from "../domain/jobs";
import type { MarketDateFields, Store } from "../storage/database";

export type Recency = { mode: "published" | "detected"; hours: 6 | 24 | 72 };

export function calendarDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function zonedInstant(value: unknown): number {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !calendarDay(value.slice(0, 10))) return Number.NaN;
  return value.slice(11, 13) === "24" ? Number.NaN : Date.parse(value);
}

function fact(value: unknown, record: MarketDateFields): JobDate | null {
  if (typeof value !== "string" || !value) return null;
  return { value, precision: calendarDay(value) ? "date" : Number.isFinite(zonedInstant(value)) ? "instant" : "unknown",
    source: record.source ?? "unknown", source_url: record.source_url, observation_id: record.observation_id };
}

function compareDates(a: JobDate, b: JobDate) {
  if (a.precision === "instant" && b.precision === "instant") return zonedInstant(a.value) - zonedInstant(b.value);
  const day = (date: JobDate) => date.precision === "instant" ? new Date(zonedInstant(date.value)).toISOString().slice(0, 10) : date.value.slice(0, 10);
  return day(a).localeCompare(day(b)) || Number(b.precision === "instant") - Number(a.precision === "instant");
}

export function vacancyDates(store: Store, selected?: readonly string[]): Map<string, JobDates> {
  const links = new Map(store.marketJobLinks().map(row => [row.id, row.canonical_id]));
  const canonicalIds = new Map<string, string>();
  for (const [id, parent] of links) {
    let root = id, next = parent;
    const visited = new Set([id]);
    while (next && links.has(next) && !visited.has(next)) {
      root = next;
      visited.add(root);
      next = links.get(root) ?? null;
    }
    canonicalIds.set(id, root);
  }
  const wanted = selected && new Set(selected.map(id => canonicalIds.get(id)));
  const memberIds = [...canonicalIds].filter(([, root]) => !wanted || wanted.has(root)).map(([id]) => id);
  const rows = store.marketJobDates(memberIds);
  const withObservations = new Set(rows.filter(row => row.id !== row.job_id).map(row => row.job_id));
  const groups = new Map<string, MarketDateFields[]>();
  for (const row of rows) {
    if (row.id === row.job_id && withObservations.has(row.job_id)) continue;
    const root = canonicalIds.get(row.job_id)!;
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(row);
  }
  const projections = new Map<string, JobDates>();
  for (const [root, group] of groups) {
    const originals = new Map<string, JobDate>(), latest = new Map<string, JobDate>();
    let first: JobDate | null = null;
    for (const row of group) {
      for (const value of [row.legacy_first_seen, row.captured_at, row.fetched_at]) {
        const date = fact(value, row);
        if (date && date.precision !== "unknown" && (!first || compareDates(date, first) < 0)) first = date;
      }
      const basis = row.publication_basis ?? (row.source === "manual" || row.source === "remotive" || row.source_import_id ? "original" : "unknown");
      const storedDay = row.posted_at?.slice(0, 10);
      const date = fact(row.publication_precision === "date" && calendarDay(storedDay) ? storedDay : row.posted_at ?? row.legacy_posted_at, row);
      if (date && row.posted_at && row.publication_precision === "unknown") date.precision = "unknown";
      const identity = `${row.job_id}:${row.source}`;
      // A later observation can correct the date on the same source. An
      // observation without a date leaves the earlier evidence available.
      if (date && basis === "original") originals.set(identity, date);
      if (date && basis === "latest") latest.set(identity, date);
    }
    const knownFirst = (a: JobDate, b: JobDate) => Number(a.precision === "unknown") - Number(b.precision === "unknown");
    projections.set(root, {
      original_publication: [...originals.values()].sort((a, b) => knownFirst(a, b) || compareDates(a, b))[0] ?? null,
      latest_publication: [...latest.values()].sort((a, b) => knownFirst(a, b) || compareDates(b, a))[0] ?? null,
      first_detected: first,
    });
  }
  return new Map(memberIds.flatMap(id => {
    const dates = projections.get(canonicalIds.get(id)!);
    return dates ? [[id, dates] as const] : [];
  }));
}

export function recencyTime(dates: JobDates | undefined, mode: Recency["mode"]): number {
  const fact = mode === "published" ? dates?.original_publication : dates?.first_detected;
  return fact?.precision === "instant" ? zonedInstant(fact.value) : Number.NaN;
}
