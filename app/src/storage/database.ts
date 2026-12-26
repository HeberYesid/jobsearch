import { Database } from "bun:sqlite";
import { mkdirSync, openSync, writeFileSync, closeSync, unlinkSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { canonicalUrl, type Job, type Observation } from "../domain/jobs";

export interface RecordValue { id: string; [key: string]: unknown }

export type MarketJobLink = { id: string; canonical_id: string | null };
export type MarketDateFields = {
  id: string; job_id: string; observation_id: string | null; posted_at: string | null;
  publication_precision: Job["publication_precision"] | null; captured_at: string | null; fetched_at: string | null;
  publication_basis: Job["publication_basis"] | null; source: string | null; source_url: string | null;
  source_import_id: string | null;
  legacy_posted_at: unknown; legacy_first_seen: unknown;
};
export type MarketJobText = Pick<Job, "id" | "title" | "company" | "source" | "language"> & { description: string };

/** One owner per canonical directory; stale locks fail closed, never expire by age. */
export class Store {
  readonly directory: string;
  private db!: Database;
  private lock: number;
  private closed = false;
  constructor(directory: string) {
    mkdirSync(directory, { recursive: true });
    this.directory = realpathSync(directory);
    try {
      this.lock = openSync(join(this.directory, "owner.lock"), "wx");
    } catch { throw new Error("DATA_DIRECTORY_OWNED: close the existing server; stale locks require verified offline recovery"); }
    try {
      writeFileSync(this.lock, JSON.stringify({ pid: process.pid, started_at: new Date().toISOString() }));
      this.db = new Database(join(this.directory, "app.sqlite"), { create: true, strict: true });
      const version = this.db.query<{ user_version: number }, []>("PRAGMA user_version").get()!.user_version;
      if (version > 1) throw new Error(`UNSUPPORTED_SCHEMA_VERSION: ${version}; this application supports version 1`);
      this.db.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
      this.db.transaction(() => {
        this.db.exec(`CREATE TABLE IF NOT EXISTS records (
          kind TEXT NOT NULL, id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)),
          parent_id TEXT REFERENCES records(id), created_at TEXT NOT NULL
        ); CREATE INDEX IF NOT EXISTS records_kind ON records(kind, created_at);
        CREATE INDEX IF NOT EXISTS records_parent ON records(parent_id);
        CREATE INDEX IF NOT EXISTS source_cache_by_source ON records(json_extract(payload,'$.source')) WHERE kind='source_cache';
        CREATE INDEX IF NOT EXISTS source_cache_by_date ON records(json_extract(payload,'$.fetched_at')) WHERE kind='source_cache';
        CREATE INDEX IF NOT EXISTS job_links ON records(id,json_extract(payload,'$.canonical_id')) WHERE kind='job';
        CREATE INDEX IF NOT EXISTS job_identity ON records(json_extract(payload,'$.identity')) WHERE kind='job';
        CREATE INDEX IF NOT EXISTS job_url ON records(json_extract(payload,'$.canonical_url')) WHERE kind='job';
        CREATE INDEX IF NOT EXISTS job_apply_url ON records(json_extract(payload,'$.application_identity')) WHERE kind='job';
        CREATE INDEX IF NOT EXISTS job_requisition ON records(json_extract(payload,'$.requisition_identity')) WHERE kind='job';
        CREATE INDEX IF NOT EXISTS job_legacy_urls ON records(kind) WHERE kind='job' AND
          ((json_extract(payload,'$.canonical_url') IS NULL AND json_extract(payload,'$.url') IS NOT NULL) OR
           (json_extract(payload,'$.application_identity') IS NULL AND json_extract(payload,'$.apply_url') IS NOT NULL));
        CREATE TABLE IF NOT EXISTS market_membership (
          job_id TEXT NOT NULL REFERENCES records(id), search_id TEXT NOT NULL,
          PRIMARY KEY (job_id, search_id)
        ) WITHOUT ROWID;
        CREATE INDEX IF NOT EXISTS market_membership_search ON market_membership(search_id);
        PRAGMA user_version=1;`);
      })();
    } catch (error) { this.db?.close(); closeSync(this.lock); unlinkSync(join(this.directory, "owner.lock")); throw error; }
  }
  insert<T extends RecordValue>(kind: string, value: T, parent: string | null = null): T {
    this.db.query("INSERT INTO records(kind,id,payload,parent_id,created_at) VALUES (?,?,?,?,?)")
      .run(kind, value.id, JSON.stringify(value), parent, new Date().toISOString());
    return value;
  }
  get<T extends RecordValue = RecordValue>(kind: string, id: string): T | null {
    const row = this.db.query<{ payload: string }, [string, string]>("SELECT payload FROM records WHERE kind=? AND id=?").get(kind, id);
    return row ? JSON.parse(row.payload) as T : null;
  }
  list<T extends RecordValue = RecordValue>(kind: string): T[] {
    return this.db.query<{ payload: string }, [string]>("SELECT payload FROM records WHERE kind=? ORDER BY rowid").all(kind)
      .map(row => JSON.parse(row.payload) as T);
  }
  update<T extends RecordValue>(kind: string, value: T): T {
    if (!this.get(kind, value.id)) throw new Error("RECORD_NOT_FOUND");
    this.db.query("UPDATE records SET payload=? WHERE kind=? AND id=?").run(JSON.stringify(value), kind, value.id);
    return value;
  }
  atomic<T>(fn: () => T): T { return this.db.transaction(fn)(); }
  findMatchingJob(identity: string, url: string | null, applyUrl: string | null, requisition: string | null): Job | null {
    // UNION keeps the lookups indexable. Preserve the earliest record when several identities match.
    type Match = { rowid: number; payload: string };
    const indexed = this.db.query<Match, [string, string | null, string | null, string | null]>(`
      SELECT rowid,payload FROM records WHERE rowid IN (
        SELECT rowid FROM records WHERE kind='job' AND json_extract(payload,'$.identity')=? UNION ALL
        SELECT rowid FROM records WHERE kind='job' AND json_extract(payload,'$.canonical_url')=? UNION ALL
        SELECT rowid FROM records WHERE kind='job' AND json_extract(payload,'$.application_identity')=? UNION ALL
        SELECT rowid FROM records WHERE kind='job' AND json_extract(payload,'$.requisition_identity')=?
      ) ORDER BY rowid LIMIT 1`).get(identity, url, applyUrl, requisition);
    if (url || applyUrl) {
      const legacy = this.db.query<Match, [number]>(`SELECT rowid,payload FROM records WHERE kind='job' AND rowid < ? AND
        ((json_extract(payload,'$.canonical_url') IS NULL AND json_extract(payload,'$.url') IS NOT NULL) OR
         (json_extract(payload,'$.application_identity') IS NULL AND json_extract(payload,'$.apply_url') IS NOT NULL)) ORDER BY rowid`);
      for (const row of legacy.all(indexed?.rowid ?? Number.MAX_SAFE_INTEGER)) {
        const job = JSON.parse(row.payload) as Job;
        if ((url && job.url && canonicalUrl(job.url) === url) || (applyUrl && job.apply_url && canonicalUrl(job.apply_url) === applyUrl)) return job;
      }
    }
    return indexed ? JSON.parse(indexed.payload) as Job : null;
  }
  marketMemberships() {
    return this.db.query<{ job_id: string; search_id: string }, []>("SELECT job_id, search_id FROM market_membership").all();
  }
  marketJobsAddedAfter(searchId: string): Set<string> {
    // Las actualizaciones de una vacante conservan su rowid aunque cambie captured_at.
    const rows = this.db.query<{ id: string }, [string]>(`SELECT id FROM records WHERE kind='job'
      AND rowid > (SELECT rowid FROM records WHERE kind='market_search' AND id=?)`).all(searchId);
    return new Set(rows.map(row => row.id));
  }
  latestSourceSnapshot<T extends RecordValue>(source: string, scope: string | null = null): T | null {
    const row = this.db.query<{ payload: string }, [string, string | null]>(`SELECT payload FROM records WHERE kind='source_cache'
      AND json_extract(payload,'$.source')=? AND json_extract(payload,'$.scope') IS ? ORDER BY rowid DESC LIMIT 1`).get(source, scope);
    return row ? JSON.parse(row.payload) as T : null;
  }
  *sourceSnapshotsSince<T extends RecordValue>(since: string, sourceIds: readonly string[]): Iterable<T> {
    if (!sourceIds.length) return;
    // Select only IDs first: each cached feed may be several MB. Load one body at a time.
    const rows = this.db.query<{ id: string }, string[]>(`SELECT id FROM records WHERE kind='source_cache'
      AND json_extract(payload,'$.fetched_at')>=? AND json_extract(payload,'$.source') IN (${sourceIds.map(() => "?").join(",")})
      ORDER BY json_extract(payload,'$.fetched_at') DESC, rowid DESC`).all(since, ...sourceIds);
    for (const { id } of rows) yield this.get<T>("source_cache", id)!;
  }
  addMarketMembership(jobId: string, searchId: string): void {
    this.db.query("INSERT INTO market_membership (job_id, search_id) VALUES (?, ?) ON CONFLICT DO NOTHING").run(jobId, searchId);
  }
  replaceMarketMembership(searchId: string, jobIds: string[]): void {
    this.atomic(() => {
      this.db.query("DELETE FROM market_membership WHERE search_id=?").run(searchId);
      for (const jobId of jobIds) this.addMarketMembership(jobId, searchId);
    });
  }
  /** Synchronous callback pauses the single writer; ownership remains held throughout. */
  offlineSnapshot<T>(copy: () => T): T {
    if (this.db.inTransaction) throw new Error("BACKUP_DURING_TRANSACTION");
    this.db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    this.db.close();
    try { return copy(); }
    finally {
      this.db = new Database(join(this.directory, "app.sqlite"), { strict: true });
      this.db.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
    }
  }
  dailyJobFacts() {
    type Row = Pick<Job, "id" | "title" | "canonical_id" | "expires_at" | "verification"> & { saved_at: string };
    return this.db.query<Row, []>(`SELECT id, created_at AS saved_at, json_extract(payload,'$.title') AS title,
      json_extract(payload,'$.canonical_id') AS canonical_id, json_extract(payload,'$.expires_at') AS expires_at,
      json_extract(payload,'$.verification') AS verification FROM records WHERE kind='job' ORDER BY created_at DESC, id`).all();
  }
  dailySearchActivity(since: string, until: string) {
    type Row = { at: string; status: string; sources_json: string };
    return this.db.query<Row, [string, string]>(`SELECT
      coalesce(json_extract(payload,'$.finished_at'),json_extract(payload,'$.started_at')) AS at,
      json_extract(payload,'$.status') AS status, json_extract(payload,'$.sources') AS sources_json
      FROM records WHERE kind='search_run' AND at BETWEEN ? AND ? ORDER BY at, rowid`).all(since, until);
  }
  marketJobLinks(): MarketJobLink[] {
    return this.db.query<MarketJobLink, []>(`SELECT id, json_extract(payload, '$.canonical_id') AS canonical_id
      FROM records INDEXED BY job_links WHERE kind='job' ORDER BY rowid`).all();
  }
  duplicateCandidates() {
    type Candidate = Pick<Job, "id" | "title" | "source" | "location"> & { company: string };
    return this.db.query<Candidate, []>(`SELECT id, json_extract(payload,'$.company') AS company,
      json_extract(payload,'$.title') AS title, json_extract(payload,'$.source') AS source,
      json_extract(payload,'$.location') AS location FROM records WHERE kind='job'
      AND json_extract(payload,'$.canonical_id') IS NULL AND company <> '' ORDER BY rowid`).all();
  }
  observationsFor(ids: string[]) {
    return this.db.query<{ payload: string }, [string]>(`SELECT r.payload FROM json_each(?) selected
      CROSS JOIN records r INDEXED BY records_parent ON r.parent_id=selected.value
      WHERE r.kind='observation' ORDER BY r.rowid`).all(JSON.stringify(ids)).map(row => JSON.parse(row.payload) as Observation);
  }
  marketJobDates(jobIds: readonly string[]): MarketDateFields[] {
    if (!jobIds.length) return [];
    return this.db.query<MarketDateFields, [string]>(`WITH selected AS (SELECT value AS id FROM json_each(?)),
      observations AS (
         SELECT row.id, row.payload, row.rowid AS record_order, selected.id AS job_id FROM selected CROSS JOIN records row ON row.id=selected.id AND row.kind='job'
        UNION ALL
         SELECT row.id, row.payload, row.rowid AS record_order, selected.id AS job_id FROM selected CROSS JOIN records row INDEXED BY records_parent ON row.parent_id=selected.id AND row.kind='observation'
      ) SELECT id, job_id, json_extract(payload, '$.observation_id') AS observation_id,
         json_extract(payload, '$.posted_at') AS posted_at, json_extract(payload, '$.publication_precision') AS publication_precision,
         json_extract(payload, '$.captured_at') AS captured_at, json_extract(payload, '$.fetched_at') AS fetched_at,
         json_extract(payload, '$.publication_basis') AS publication_basis, json_extract(payload, '$.source') AS source,
         coalesce(json_extract(payload, '$.source_url'), json_extract(payload, '$.url')) AS source_url,
         json_extract(payload, '$.source_import_id') AS source_import_id,
        CASE WHEN json_type(payload, '$.raw.legacy.posted_at')='text' THEN json_extract(payload, '$.raw.legacy.posted_at') END AS legacy_posted_at,
        CASE WHEN json_type(payload, '$.raw.legacy.first_seen')='text' THEN json_extract(payload, '$.raw.legacy.first_seen') END AS legacy_first_seen
       FROM observations ORDER BY captured_at, record_order`).all(JSON.stringify(jobIds));
  }
  marketJobTexts(jobIds: readonly string[]): MarketJobText[] {
    if (!jobIds.length) return [];
    return this.db.query<MarketJobText, [string]>(`SELECT job.id,
      json_extract(job.payload, '$.title') AS title, json_extract(job.payload, '$.company') AS company,
      json_extract(job.payload, '$.source') AS source, json_extract(job.payload, '$.language') AS language,
      CASE WHEN json_type(observation.payload, '$.raw.legacy') = 'object' THEN
        CASE WHEN json_type(observation.payload, '$.raw.legacy.description') = 'text'
          THEN json_extract(observation.payload, '$.raw.legacy.description') ELSE '' END
      ELSE json_extract(job.payload, '$.text') END AS description
      FROM json_each(?) AS selected JOIN records job ON job.id=selected.value AND job.kind='job'
      LEFT JOIN records observation ON observation.id=json_extract(job.payload, '$.observation_id') AND observation.kind='observation'`).all(JSON.stringify(jobIds));
  }
  counts(): Record<string, number> {
    return Object.fromEntries(this.db.query<{kind: string; count: number}, []>("SELECT kind, count(*) AS count FROM records GROUP BY kind").all().map(r => [r.kind, r.count]));
  }
  close() {
    if (this.closed) return;
    this.db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    this.db.close(); closeSync(this.lock);
    unlinkSync(join(this.directory, "owner.lock")); this.closed = true;
  }
}
