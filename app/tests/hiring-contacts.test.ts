import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server";

test("published contacts cite their observation, prefer a required form, and stay out of structured reports", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jobsearch-hiring-"));
  let outbound = 0;
  const app = startServer({ dataDir: dir, port: 0, sourceTransport: async () => { outbound++; throw new Error("Unexpected outbound request"); } });
  const get = async <T = unknown>(path: string) => fetch(new URL(`api/${path}`, app.url)).then(r => r.json()) as Promise<T>;
  const post = async <T = { id: string; url: string; observation_id: string }>(path: string, input: unknown) => {
    const response = await fetch(new URL(`api/${path}`, app.url), { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(input) });
    expect(response.status).toBe(201);
    return response.json() as Promise<T>;
  };
  try {
    const capture = (slug: string, text: string) => post("jobs", { title: "Backend Engineer", url: `https://example.org/${slug}`, language: "es", text });
    const lookup = (id: string) => get(`jobs/${id}/hiring-contact`);
    const vacancy = await capture("email", "Para postular, envía tu CV a empleo@example.org. Para privacidad: privacy@example.org.\nApply by emailing jobs@example.org.");
    expect(await lookup(vacancy.id)).toMatchObject({ status: "published", contact: { address: "empleo@example.org", type: "published_for_vacancy", excerpt: "Para postular, envía tu CV a empleo@example.org.", source_url: vacancy.url, observation_id: vacancy.observation_id, observed_at: expect.any(String) } });
    const wrapped = await capture("html", `<p>Apply by contacting <a href='MAILTO:engineering%40example.org?subject=Job'>the recruiting team</a>.</p><script>Apply at bad@example.org</script>`);
    expect(await lookup(wrapped.id)).toMatchObject({ status: "published", contact: { address: "engineering@example.org", excerpt: expect.stringContaining("the recruiting team") } });
    const otherDomain = await capture("foreign", "Apply by sending your CV to hiring@other.example. Privacy: privacy@example.org.");
    expect(await lookup(otherDomain.id)).toMatchObject({ status: "not_found", contact: null, official_url: otherDomain.url });
    const required = await capture("form", "Applications must be submitted through our online form. Contact recruiting@example.org for hiring questions.");
    expect(await lookup(required.id)).toMatchObject({ status: "form_required", official_url: required.url });
    const requested = await capture("requested-form", "Please apply using the form below. Hiring questions: recruiting@example.org.");
    expect(await lookup(requested.id)).toMatchObject({ status: "form_required", contact: null });
    const preview = await post<{ id: string; input_hash: string }>("source-imports/preview", { source_id: "alert", format: "eml", original_url: "https://example.org/alert", content: "From: Apply jobs <alerts@example.org>\r\nSubject: Backend role\r\n\r\nRead the open position on the official board." });
    const imported = await post<{ vacancy_id: string }>("source-imports/commit", { preview_id: preview.id, input_hash: preview.input_hash, accepted: true });
    expect(await lookup(imported.vacancy_id)).toMatchObject({ status: "not_found", contact: null });
    const htmlPreview = await post<{ id: string; input_hash: string }>("source-imports/preview", { source_id: "clipboard", format: "html", original_url: "https://example.org/plain", content: `<h2>Backend</h2><p>Postula por correo a <a href="mailto:equipo&#64;example.org">nuestro equipo</a>.</p>` });
    const html = await post<{ vacancy_id: string }>("source-imports/commit", { preview_id: htmlPreview.id, input_hash: htmlPreview.input_hash, accepted: true });
    expect(await lookup(html.vacancy_id)).toMatchObject({ status: "published", contact: { address: "equipo@example.org" } });
    expect((await get<{ total: number }>("applications")).total).toBe(0);
    expect((await get<{ jobs: { id: string }[] }>("report")).jobs.find(job => job.id === vacancy.id)).not.toHaveProperty("hiring_contact");
    expect(outbound).toBe(0);
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});
