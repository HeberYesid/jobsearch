import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server";
import { Workspace } from "../src/services/workspace";
import { createBackup, verifyBackup } from "../src/storage/backup";

test("autofill migrates and backs up history and confines short-lived grants", async () => {
  const root = mkdtempSync(join(tmpdir(), "autofill-test-"));
  let time = Date.now();
  const app = startServer({ dataDir: join(root, "data"), port: 0, clock: () => time });
  try {
    const w = new Workspace(app.store);
    const profile = w.createProfile({ approved: true, source_summary: "Synthetic", preferences: {}, claims: [], evidence: [] });
    const job = w.captureJob({ title: "Synthetic", text: "Synthetic vacancy", language: "en" });
    const application = w.prepare(job.id);
    w.saveContact({ approved: true, name: "Example Person", email: "test@example.invalid", links: ["https://github.com/synthetic"] });
    const extensionId = "a".repeat(32), extension = "chrome-extension://" + extensionId;
    const target = "https://example.invalid/form?step=1#apply";
    const local = new URL(app.url).origin;
    const post = (path: string, body: unknown, origin = local) => fetch(new URL("api/autofill/" + path, local), {
      method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const first = { id: "legacy", version: 1, language: "en", question: "Education?", claim: "school", wording: "Synthetic", approvedAt: new Date(time).toISOString() };
    const entries = [first, { ...first, version: 2, disabled: true }, { ...first, id: "es", language: "es" }];
    const migration = { operation: "migrate", entries };
    expect(await (await post("bank", migration)).json()).toEqual(entries);
    expect(await (await post("bank", migration)).json()).toEqual(entries);
    expect((await post("bank", { ...migration, entries: [{ ...first, wording: "Conflict" }] })).status).toBe(409);
    const backup = join(root, "backup");
    expect(verifyBackup(backup, createBackup(app.store, backup).id).counts.autofill_answer).toBe(3);

    const authorize = async () => {
      const response = await post("authorize", { target, extensionId, applicationId: application.id, observationId: job.observation_id,
        profileId: profile.id, contact: { github: "https://github.com/synthetic" }, questions: [] });
      expect(response.status).toBe(201);
      return (await response.json() as { code: string }).code;
    };
    const code = await authorize();
    const connect = { code, target, operation: "connect" };
    expect((await post("redeem", connect, "https://example.invalid")).status).toBe(403);
    expect((await post("redeem", connect, "chrome-extension://" + "b".repeat(32))).status).toBe(403);
    expect((await post("redeem", { ...connect, target: target + "2" }, extension)).status).toBe(403);
    expect((await post("bank", migration, extension)).status).toBe(403);
    const granted = await post("redeem", connect, extension);
    expect(granted.headers.get("access-control-allow-origin")).toBeNull();
    expect(granted.headers.get("cache-control")).toBe("no-store");
    const { payload, session } = await granted.json() as { payload: unknown; session: string };
    expect(payload).toMatchObject({ target, contact: { github: "https://github.com/synthetic" } });
    expect((await post("redeem", connect, extension)).status).toBe(403);
    const check = { target, operation: "check", code: session };
    expect((await post("redeem", check, extension)).status).toBe(200);
    time += 300_000;
    expect((await post("redeem", check, extension)).status).toBe(403);
    const fresh = await authorize();
    const live = await (await post("redeem", { ...connect, code: fresh }, extension)).json() as { session: string };
    w.createProfile({ approved: true, source_summary: "Changed", preferences: {}, claims: [], evidence: [] });
    expect((await post("redeem", { ...check, code: live.session }, extension)).status).toBe(409);
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
