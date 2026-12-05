import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server";

test("Mercado: la carga manual, el ranking y las frases cuentan las mismas ofertas después de reintentar y reiniciar", async () => {
  const directory = mkdtempSync(join(tmpdir(), "jobsearch-market-http-"));
  const posted = new Date().toISOString().slice(0, 10);
  const phrase = "Trabajarás con Python y SQL.";
  const jobs = Array.from({ length: 1001 }, (_, i) => ({
    id: i + 1, url: `https://remotive.com/remote-jobs/software-dev/backend-${i + 1}`, title: "Junior Backend Developer",
    company_name: "Ejemplo", category: "Software Development", tags: [], publication_date: posted,
    candidate_required_location: "Colombia", description: `<p>Remote from Colombia. ${phrase} Python.</p>`,
  }));
  let attempts = 0;
  const sourceTransport = async (url: string) => {
    attempts++;
    if (url.includes("remotive.com")) return Response.json({ jobs });
    if (url.includes("remoteok.com")) return Response.json([{ legal: "Fixture" }]);
    if (url.includes("weworkremotely.com")) return new Response("<rss><channel></channel></rss>");
    if (url.includes("getonbrd.com")) return new Response("<source><publisher>Get on Board</publisher></source>");
    throw new Error("Fuente inesperada en el test");
  };
  let app = startServer({ dataDir: directory, port: 0, sourceTransport });
  const get = async (path: string) => {
    const response = await fetch(new URL(`api/market${path}`, app.url));
    expect(response.status).toBe(200);
    return response.json();
  };
  const refresh = (key: string) => fetch(new URL("api/market/refresh", app.url), {
    method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ opt_in: true }),
  });
  try {
    const settings = await get("/settings");
    expect(settings.daily_enabled).toBe(false);
    expect(settings.searches).toHaveLength(3);
    expect(settings.searches.map((s: { name: string }) => s.name).join(" ").toLowerCase()).toMatch(/backend/);
    expect(attempts).toBe(0);
    const first = await refresh("market-initial");
    expect(first.status).toBe(201);
    const countAfterFirst = attempts;
    expect(countAfterFirst).toBeGreaterThan(0);
    const retry = await refresh("market-initial");
    expect(await retry.json()).toEqual(await first.json());
    expect(attempts).toBe(countAfterFirst);
    expect((await refresh("market-second")).status).toBe(201);

    await app.close();
    app = startServer({ dataDir: directory, port: 0, sourceTransport });
    const query = `month=${posted.slice(0, 7)}&category=technical`;
    const report = await get(`?${query}`);
    expect(report.total).toBe(jobs.length);
    const row = report.rows.find((r: { label: string }) => r.label === "Python");
    expect(row).toMatchObject({ count: jobs.length, percent: 100 });
    const evidence = await get(`/evidence?${query}&skill=${encodeURIComponent(row.skill)}`);
    expect(new Set(evidence.jobs.map((j: { id: string }) => j.id)).size).toBe(row.count);
    const firstJob = evidence.jobs[0];
    expect(firstJob.phrase).toContain("Python");
    const detail = await get(`/jobs/${firstJob.id}/skills`);
    expect(detail.items).toContainEqual(expect.objectContaining({ skill: row.skill, phrase: firstJob.phrase }));
    const invalid = await fetch(new URL("api/market?month=2026-13", app.url));
    expect(invalid.status).toBe(400);
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
}, 30_000);
