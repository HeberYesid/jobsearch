import { Database } from "bun:sqlite";
import { mkdirSync, openSync, writeFileSync, closeSync, unlinkSync, realpathSync } from "node:fs";
import { join } from "node:path";

export interface RecordValue { id: string; [key: string]: unknown }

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
