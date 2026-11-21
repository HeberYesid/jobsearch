import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/storage/database";
import { SourceHttp, SourceError } from "../src/acquisition/http";
import { normalize, parseFeed } from "../src/acquisition/adapters";

const resources: { store: Store; dir: string }[] = [];
afterEach(() => { for (const r of resources.splice(0)) { r.store.close(); rmSync(r.dir, { recursive: true, force: true }); } });
function store() { const dir = mkdtempSync(join(tmpdir(), "jobsearch-acquisition-core-")); const value = new Store(dir); resources.push({ store: value, dir }); return value; }

test("normalizes RSS and Atom records while preserving source and application links", () => {
  const rss = `<?xml version="1.0"?><rss><channel><item><guid>wwr-1</guid><title>Backend engineer</title><description><![CDATA[Build APIs]]></description><link>https://weworkremotely.com/remote-jobs/wwr-1</link><pubDate>Mon, 10 Nov 2026 12:00:00 GMT</pubDate></item></channel></rss>`;
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>tag:example.org,2026:1</id><title>Platform engineer</title><summary>Run services</summary><link rel="alternate" href="https://himalayas.app/jobs/1"/><updated>2026-11-10T12:00:00Z</updated></entry></feed>`;
  expect(normalize("weworkremotely", rss)[0]).toMatchObject({ source_id: "wwr-1", title: "Backend engineer", url: "https://weworkremotely.com/remote-jobs/wwr-1", source_url: "https://weworkremotely.com/remote-jobs/wwr-1" });
  expect(normalize("himalayas", atom)[0]).toMatchObject({ source_id: "tag:example.org,2026:1", title: "Platform engineer", url: "https://himalayas.app/jobs/1" });
  expect(parseFeed(rss)).toHaveLength(1);
});

test("rejects XML entities, DTDs, deep nesting, and oversized feeds before parsing", () => {
  expect(() => parseFeed(`<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///secret">]><rss><channel><item><title>&xxe;</title></item></channel></rss>`)).toThrow("UNSAFE_XML");
  expect(() => parseFeed(`<rss>${"<a>".repeat(40)}x${"</a>".repeat(40)}</rss>`)).toThrow("XML_DEPTH_LIMIT");
  expect(() => parseFeed(`<rss><channel><item><description>${"x".repeat(8_000_001)}</description></item></channel></rss>`)).toThrow("SOURCE_PAYLOAD_TOO_LARGE");
});

test("source HTTP uses the registered allowlist and records snapshot provenance for feeds", async () => {
  const response = new Response(`<rss><channel><item><guid>1</guid><title>Backend</title><description>APIs</description><link>https://weworkremotely.com/remote-jobs/1</link></item></channel></rss>`, { headers: { "content-type": "application/rss+xml" } });
  const http = new SourceHttp(store(), async url => { expect(url).toBe("https://weworkremotely.com/remote-jobs/rss.xml"); return response; }, () => Date.parse("2026-11-11T00:00:00Z"));
  const snapshot = await http.snapshot("weworkremotely");
  expect(snapshot.jobs[0]).toMatchObject({ attribution: "We Work Remotely", discovery_url: "https://weworkremotely.com/remote-jobs/rss.xml" });
  expect(snapshot).toMatchObject({ source_snapshot_id: snapshot.id, captured_at: "2026-11-11T00:00:00.000Z" });
});

test("a redirect outside the source allowlist is blocked", async () => {
  const http = new SourceHttp(store(), async () => new Response(null, { status: 302, headers: { location: "https://evil.example/" } }));
  await expect(http.snapshot("weworkremotely")).rejects.toBeInstanceOf(SourceError);
});
