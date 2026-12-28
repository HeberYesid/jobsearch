import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalize } from "../src/acquisition/adapters";
import { startServer } from "../src/server";

test("manual feed accepts nested entries and rejects missing links and empty payloads", () => {
  const item = { job_title: "Engineer", job_url: "https://example.org/position", summary: "Synthetic",
    companyName: "Example", salary_range: "$100", req_id: "ref-1", date: "2026-01-12" };
  for (const input of [[item], { jobs: [item] }, { data: [item] }]) {
    expect(normalize("elempleo", input)).toMatchObject([{
      title: "Engineer", text: "Synthetic", company: "Example", salary: "$100",
      source_id: "record-1", requisition_id: "ref-1", canonical_url: item.job_url, posted_at: item.date,
    }]);
  }
  for (const input of [[], {}, [{ title: "Missing link" }]]) {
    expect(() => normalize("elempleo", input)).toThrow();
  }
});

test("local routes isolate workspace backups, profile information and PDF review", async () => {
  const root = mkdtempSync(join(tmpdir(), "jobsearch-routes-"));
  const app = startServer({ dataDir: join(root, "workspace"), port: 0 });
  const get = (path: string) => fetch(new URL("api/" + path, app.url));
  const post = (path: string, data: unknown) => fetch(new URL("api/" + path, app.url), {
    method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(data),
  });
  try {
    expect(await (await get("profile/versions")).json()).toEqual({ total: 0, items: [] });
    expect(Array.isArray(await (await get("profile/sources")).json())).toBe(true);
    expect(await (await get("requirement-inventories?vacancy_id=missing")).json()).toEqual([]);
    expect(await (await get("duplicate-suggestions")).json()).toEqual([]);
    expect((await get("search-runs/missing")).status).toBe(404);
    expect(await (await get("backups")).json()).toEqual([]);
    expect((await post("backups", {})).status).toBe(201);
    const backups = await (await get("backups")).json() as { id: string }[];
    expect(backups).toHaveLength(1);
    expect((await post("backups/" + backups[0]!.id + "/verify", {})).status).toBe(201);
    expect((await get("renders/missing/pdf")).status).toBe(404);
    const pdf = "%PDF-1.7 synthetic fixture";
    const digest = new Bun.CryptoHasher("sha256").update(pdf).digest("hex");
    writeFileSync(join(app.store.directory, "fixture.pdf"), pdf);
    app.store.insert("artifact_render", { id: "fixture", compile: "passed", pdf_relative_path: "fixture.pdf", pdf_hash: digest });
    const download = await get("renders/fixture/pdf");
    expect(download.headers.get("content-type")).toBe("application/pdf");
    expect(download.headers.get("cache-control")).toBe("no-store");
    expect(await download.text()).toBe(pdf);
    const review = "renders/fixture/visual-review";
    expect((await post(review, { inspected: false, page_count: 1 })).status).toBe(400);
    expect((await post(review, { inspected: true, page_count: 0 })).status).toBe(400);
    const verified = await post(review, { inspected: true, page_count: 2, notes: "Synthetic" });
    expect(await verified.json()).toMatchObject({ status: "passed", page_count: 2, pdf_hash: digest });
    writeFileSync(join(app.store.directory, "fixture.pdf"), "modified");
    expect(await (await get("renders/fixture/pdf")).json()).toMatchObject({ error: { code: "PDF_HASH_MISMATCH" } });
  } finally {
    await app.close();
    rmSync(root, { force: true, recursive: true });
  }
});
