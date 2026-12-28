import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { backgroundDirectory, runBackground } from "../src/background";
import { Store } from "../src/storage/database";
import { Schedules } from "../src/services/schedules";
import { Workspace } from "../src/services/workspace";
import { SearchCoordinator } from "../src/services/search";

test("la CLI no puede cambiar el directorio configurado por el operador", () => {
  const dir = join(tmpdir(), "jobsearch");
  expect(backgroundDirectory(undefined, dir)).toBe(dir);
  expect(backgroundDirectory(dir, dir)).toBe(dir);
  expect(() => backgroundDirectory("../otro", dir)).toThrow("JOBSEARCH_DATA_DIR");
  expect(() => backgroundDirectory(join(tmpdir(), "otro"), dir)).toThrow("JOBSEARCH_DATA_DIR");
});

test("el proceso sin interfaz recupera un solo intervalo, comparte el bloqueo y respeta las búsquedas pausadas", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-background-"));
  let time = Date.now();
  const urls: string[] = [];
  const options = { clock: () => time, fetch: async (url: string) => { urls.push(url); return Response.json({ jobs: [] }); } };
  try {
    const store = new Store(dir);
    try {
      const scheduler = new Schedules(store, new SearchCoordinator(new Workspace(store), options), options.clock);
      scheduler.save({ sources: ["remotive"], keywords: ["backend"], frequency_hours: 6, enabled: true });
      scheduler.save({ sources: ["remoteok"], keywords: ["java"], frequency_hours: 6, enabled: false });
      expect(await runBackground(dir, options)).toBe("already_running");
      await scheduler.close();
    } finally { store.close(); }
    expect(await runBackground(dir, options)).toBe("checked");
    expect(urls).toHaveLength(0);
    time += 25 * 3_600_000;
    await runBackground(dir, options);
    await runBackground(dir, options);
    expect(urls).toHaveLength(1);
    const reopened = new Store(dir);
    try {
      expect(reopened.list("search_run")).toHaveLength(1);
      expect(reopened.list("schedule")[0]).toMatchObject({ missed_intervals: 3, last_outcome: "success_empty" });
    } finally { reopened.close(); }
    writeFileSync(join(dir, "owner.lock"), "{}");
    await expect(runBackground(dir, options)).rejects.toThrow("DATA_DIRECTORY_OWNED");
    expect(existsSync(join(dir, "owner.lock"))).toBe(true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
