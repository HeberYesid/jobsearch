import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { Workspace } from "../src/services/workspace";
import { SearchCoordinator } from "../src/services/search";
const resources: { store: Store; dir: string }[] = [];
afterEach(() => { for (const r of resources.splice(0)) { r.store.close(); rmSync(r.dir, { recursive: true, force: true }); } });
function fixture() { const dir = mkdtempSync(join(tmpdir(), "jobsearch-acquisition-")), store = new Store(dir); resources.push({ store, dir }); return new Workspace(store); }
const remotive = { jobs: [{ id: 123, url: "https://remotive.com/remote-jobs/software-dev/backend-intern-123", title: "Backend intern", company_name: "Synthetic", category: "Software Development", tags: ["java"], publication_date: "2026-11-01T12:00:00", candidate_required_location: "Colombia", description: "<p>Synthetic Java internship</p>" }] };
test("source snapshots reuse one actual attempt across query variants and preserve provenance without recommending", async () => {
  const w = fixture(); let attempts = 0;
  const service = new SearchCoordinator(w, { fetch: async () => { attempts++; return Response.json(remotive); }, clock: () => Date.parse("2026-11-10T12:00:00Z") });
  const a = await service.run({ sources: ["remotive"], keywords: ["backend"] });
  const b = await service.run({ sources: ["remotive"], keywords: ["java", "backend"] });
  expect(attempts).toBe(1); expect(a.status).toBe("success"); expect(b.sources[0]?.from_cache).toBe(true);
  const j = w.store.list("job")[0]!;
  expect(a.matches).toEqual([{ id: j.id, title: "Backend intern", company: "Synthetic", change: "new" }]);
  expect(b.matches).toEqual([{ id: j.id, title: "Backend intern", company: "Synthetic", change: "unchanged" }]);
  expect(j.source).toBe("remotive"); expect(j.verification).toBe("observed_in_source"); expect(j.evaluation_state).toBe("not_evaluated");
  expect(j.url).toContain("remotive.com/"); expect(j.apply_url).toBeNull();
  expect(w.store.list("evaluation")).toHaveLength(0);
  expect(w.observations(j.id)).toHaveLength(1);
});

test("una consulta distingue un cambio de texto de una simple descarga nueva", async () => {
  const w = fixture();
  let time = Date.parse("2026-11-10T12:00:00Z"), description = "Backend Java";
  const service = new SearchCoordinator(w, { clock: () => time, fetch: async () => Response.json({ jobs: [{ ...remotive.jobs[0], description }] }) });
  const criteria = { sources: ["remotive"], keywords: ["backend"] };
  const first = await service.run(criteria);
  time += 7 * 3_600_000;
  expect((await service.run(criteria)).matches?.[0]?.change).toBe("unchanged");
  time += 7 * 3_600_000;
  description = "Backend Java y SQL";
  expect((await service.run(criteria)).matches?.[0]).toMatchObject({ id: first.vacancy_ids[0], change: "updated" });
});

test("RemoteOK preserves original and application URLs; a second source failure yields partial results", async () => {
  const w = fixture();
  const remote = [{ legal: "Synthetic notice" }, { id: "42", slug: "backend-42", position: "Junior backend", company: "Synthetic", date: "2026-11-01", description: "<p>Backend role</p>", location: "Worldwide", tags: [], url: "https://remoteok.com/remote-jobs/backend-42", apply_url: "https://example.org/apply/42", salary_min: null, salary_max: null }];
  const service = new SearchCoordinator(w, { fetch: async url => url.includes("remoteok") ? Response.json(remote) : new Response("Unavailable", { status: 503 }) });
  const result = await service.run({ sources: ["remotive", "remoteok"], keywords: ["backend"] });
  expect(result.status).toBe("partial");
  const job = w.store.list("job")[0]!;
  expect(job.url).toBe("https://remoteok.com/remote-jobs/backend-42"); expect(job.apply_url).toBe("https://example.org/apply/42"); expect(job.salary).toBeNull();
  expect(result.sources.map(s => s.status)).toEqual(["failed", "success"]);
});

test("Retry-After survives a restart and the rolling daily window; manual refresh cannot bypass it", async () => {
  const w = fixture(); let attempts = 0, time = Date.parse("2026-11-10T00:00:00Z");
  const options = { clock: () => time, fetch: async () => { attempts++; return new Response("limited", { status: 429, headers: { "retry-after": "172800" } }); } };
  await new SearchCoordinator(w, options).run({ sources: ["remotive"], keywords: ["backend"] });
  time += 25 * 3_600_000;
  const run = await new SearchCoordinator(w, options).run({ sources: ["remotive"], keywords: ["backend"], refresh: true });
  expect(attempts).toBe(1); expect(run.sources[0]?.status).toBe("deferred_quota");
  expect(run.sources[0]?.next_allowed_at).toBe("2026-11-12T00:00:00.000Z");
});

for (const [name, response, expected] of [
  ["malformed JSON", () => new Response("not-json"), "failed"],
  ["malformed feed", () => Response.json({ unrelated: [] }), "failed"],
  ["successful empty feed", () => Response.json({ jobs: [] }), "success_empty"],
  ["redirect to local network", () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/private" } }), "blocked"],
  ["access blocked", () => new Response(null, { status: 403 }), "blocked"],
] as const) test(`source contract distinguishes ${name}`, async () => {
  const service = new SearchCoordinator(fixture(), { fetch: async () => response() });
  const result = await service.run({ sources: ["remotive"], keywords: ["backend"] });
  expect(result.sources[0]?.status).toBe(expected);
});

test("shutdown cancels acquisition and persists a canceled run before closing storage", async () => {
  const w = fixture();
  const service = new SearchCoordinator(w, { fetch: async (_url, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(new Error("aborted")), { once: true })) });
  const running = service.run({ sources: ["remotive"], keywords: ["backend"] });
  await service.close();
  expect((await running).status).toBe("canceled");
  expect(w.store.list("search_run")[0]?.status).toBe("canceled");
});

test("feed posting language needs candidate review before drafting and reviewing it creates a dated observation", async () => {
  const w = fixture(), service = new SearchCoordinator(w, { fetch: async () => Response.json(remotive) });
  await service.run({ sources: ["remotive"], keywords: ["backend"] });
  const job = w.store.list("job")[0]!;
  expect(job.language_status).toBe("pending_review");
  const older = { ...job }; delete older.language_status; w.store.update("job", older);
  expect(w.job(job.id).language_status).toBe("pending_review");
  const reviewed = w.reviewJobLanguage(job.id, "es");
  expect(reviewed.language).toBe("es"); expect(reviewed.language_status).toBe("candidate_selected");
  expect(reviewed.observation_id).not.toBe(job.observation_id); expect(w.observations(job.id)).toHaveLength(2);
});

test("an access block disables further attempts across coordinator restarts until source policy is reviewed", async () => {
  const w = fixture(); let attempts = 0, time = Date.parse("2026-11-10T00:00:00Z");
  const options = { clock: () => time, fetch: async () => { attempts++; return new Response(null, { status: 403 }); } };
  await new SearchCoordinator(w, options).run({ sources: ["remotive"], keywords: ["backend"] }); time += 48 * 3_600_000;
  const retry = await new SearchCoordinator(w, options).run({ sources: ["remotive"], keywords: ["backend"] });
  expect(attempts).toBe(1); expect(retry.sources[0]?.status).toBe("blocked");
});

test("saved search presets retain their criteria snapshot and run through the same coordinator", async () => {
  const w = fixture(), service = new SearchCoordinator(w, { fetch: async () => Response.json(remotive) });
  const preset = service.savePreset({ name: "Backend internships", sources: ["remotive"], keywords: ["backend"] });
  expect(service.presets()).toHaveLength(1);
  const run = await service.run({ preset_id: preset.id });
  expect(run.status).toBe("success"); expect(run.preset_id).toBe(preset.id);
  expect(run.criteria).toEqual({ sources: ["remotive"], keywords: ["backend"] });
});
