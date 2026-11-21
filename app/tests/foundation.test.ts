import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { startServer } from "../src/server";
import { Database } from "bun:sqlite";

const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => { for (const fn of cleanup.splice(0).reverse()) await fn(); });
function directory() {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-test-"));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("SQLite persists after reopening and rolls back the whole failed transaction", () => {
  const dir = directory();
  let store = new Store(dir);
  store.insert("note", { id: "kept", text: "persisted" });
  expect(() => store.atomic(() => {
    store.insert("note", { id: "rollback", text: "discard" });
    throw new Error("intentional rollback");
  })).toThrow("intentional rollback");
  store.close();
  store = new Store(dir);
  expect(store.get("note", "kept")).toMatchObject({ text: "persisted" });
  expect(store.get("note", "rollback")).toBeNull();
  store.close();
});

test("a newer schema fails closed instead of being silently downgraded", () => {
  const dir = directory(), db = new Database(join(dir, "app.sqlite")); db.exec("PRAGMA user_version=999"); db.close();
  expect(() => new Store(dir)).toThrow("UNSUPPORTED_SCHEMA_VERSION");
  const readback = new Database(join(dir, "app.sqlite"));
  expect(readback.query<{ user_version: number }, []>("PRAGMA user_version").get()?.user_version).toBe(999); readback.close();
});

test("loopback serves readiness and bundled HTML assets, rejects foreign origins/unsafe hosts", async () => {
  const app = startServer({ dataDir: directory(), port: 0 });
  cleanup.push(() => app.close());
  const health = await fetch(`${app.url}api/health`);
  expect(await health.json()).toMatchObject({ status: "ready", schema_version: 1 });
  const html = await (await fetch(app.url)).text();
  expect(html).toContain("Mi búsqueda laboral");
  const script = html.match(/src="([^"]+\.js[^"]*)"/);
  expect(script).not.toBeNull();
  expect((await fetch(new URL(script![1]!, app.url))).status).toBe(200);
  for (const headers of [{ Origin: "https://foreign.example" }, { Host: "unsafe.example" }] as Record<string, string>[]) {
    const result = await fetch(`${app.url}api/jobs`, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ title: "must not save", text: "untrusted" }),
    });
    expect(result.status).toBe(403);
  }
  expect(app.store.list("job")).toHaveLength(0);
});

test("a separate process cannot open an owned data directory even on a different port", async () => {
  const dir = directory();
  const app = startServer({ dataDir: dir, port: 0 });
  cleanup.push(() => app.close());
  const child = Bun.spawn([process.execPath, "src/server.ts"], {
    cwd: join(import.meta.dir, ".."),
    env: { ...process.env, JOBSEARCH_DATA_DIR: dir, JOBSEARCH_PORT: "0" },
    stdout: "pipe", stderr: "pipe",
  });
  const message = await new Response(child.stderr).text();
  expect(await child.exited).toBe(1);
  expect(message).toContain("DATA_DIRECTORY_OWNED");
});
