import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { NetworkingContact, NetworkingOverview } from "../src/domain/networking";
import { startServer } from "../src/server";
import { outreachDraft } from "../src/ui/outreach-draft";

test("local networking validates links and preserves contacts, history and reminders after restart", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "jobsearch-networking-"));
  let outbound = 0;
  const start = () => startServer({ dataDir, port: 0, sourceTransport: async () => {
    outbound++;
    throw new Error("Unexpected outbound request");
  } });
  let app = start();
  const request = async (path: string, body?: unknown, expected = body === undefined ? 200 : 201, key = crypto.randomUUID()) => {
    const response = await fetch(new URL(`api/${path}`, app.url), body === undefined ? undefined : {
      method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify(body),
    });
    const result = await response.json();
    expect(response.status).toBe(expected);
    expect(response.headers.get("cache-control")).toBe("no-store");
    return result;
  };
  const overview = async (vacancyId?: string): Promise<NetworkingOverview> => request(vacancyId ? `networking?vacancy_id=${vacancyId}` : "networking");
  try {
    expect((await overview()).contacts).toEqual([]);
    const job = await request("jobs", { title: "Platform Engineer", company: "Empresa Ficticia", language: "en", text: "Fictional opening." });
    const other = await request("jobs", { title: "Backend Engineer", company: "Otra Ficticia", language: "en", text: "Another fictional opening." });
    const application = await request("applications", { vacancy_id: job.id });
    const input = { name: "Persona de prueba", company: "empresa ficticia", referral: "none" };
    const companyContact = await request("networking/contacts", input) as NetworkingContact;
    await request("networking/contacts", { ...input, company: "Otra Ficticia" });
    await request("networking/contacts", { ...input, vacancy_id: other.id, application_id: application.id }, 400);
    await request("networking/contacts", { ...input, profile_url: "javascript:alert(1)" }, 400);
    await request("networking/contacts", { ...input, reminder_at: "2026-12-29T09:00-05:00" }, 400);
    await request("networking/contacts", { ...input, next_step: "Consultar", reminder_at: "tomorrow" }, 400);
    await request("networking/contacts", { ...input, referral: "invented" }, 400);
    const key = crypto.randomUUID();
    const linkedInput = { ...input, application_id: application.id };
    const linked = await request("networking/contacts", linkedInput, 201, key) as NetworkingContact;
    expect(await request("networking/contacts", linkedInput, 201, key)).toEqual(linked);
    expect(linked).toMatchObject({ vacancy_id: job.id, company: job.company, application_id: application.id });
    const logPath = `networking/contacts/${linked.id}/conversations`;
    await request(logPath, { notes: "Primera conversación ficticia", occurred_at: "2026-12-20T09:00-05:00" });
    await request(logPath, { notes: "Segunda conversación ficticia", occurred_at: "2026-12-23T09:00-05:00" });
    await request(logPath, { notes: "   ", occurred_at: "2026-12-24T09:00-05:00" }, 400);
    const updated = await request("networking/contacts", {
      ...linked, referral: "requested", next_step: "Consultar el viernes", reminder_at: "2026-12-29T09:00-05:00",
    });
    await app.close();
    app = start();
    const scoped = await overview(job.id);
    expect(scoped.contacts.map(contact => contact.id)).toEqual([companyContact.id, linked.id]);
    expect(scoped.contacts[1]).toEqual(updated);
    expect(scoped.contacts[1]?.reminder_at).toBe("2026-12-29T14:00:00.000Z");
    expect(scoped.conversations.map(entry => entry.notes)).toEqual(["Segunda conversación ficticia", "Primera conversación ficticia"]);
    expect((await overview(other.id)).conversations).toEqual([]);
    expect((await request("report")).jobs.find((row: { id: string }) => row.id === job.id)).not.toHaveProperty("networking");
    expect(outbound).toBe(0);
  } finally {
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test("outreach drafts use contact and vacancy context in the selected language", () => {
  const contact = { name: "Persona de prueba", company: "Empresa Ficticia" };
  const vacancy = { id: "fictional", title: "Platform Engineer", company: contact.company };
  expect(outreachDraft(contact, vacancy, "es", "introduction")).toContain("la vacante de Platform Engineer en Empresa Ficticia");
  expect(outreachDraft(contact, vacancy, "en", "referral")).toContain("the Platform Engineer opening at Empresa Ficticia");
  expect(outreachDraft(contact, null, "en", "follow_up")).toContain("opportunities at Empresa Ficticia");
  expect(outreachDraft(contact, vacancy, "en", "referral")).not.toMatch(/I applied|years of experience|you referred me/);
});
