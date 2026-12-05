import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getOnBoardJobs } from "../src/acquisition/getonboard";
import { automaticFeedIds } from "../src/acquisition/registry";
import { SearchCoordinator } from "../src/services/search";
import { Workspace } from "../src/services/workspace";
import { Store } from "../src/storage/database";

const feed = (body: string) => `<source><publisher>Get on Board</publisher>${body}</source>`;
const vacancy = (id: string, close: string) => `<job><id>${id}</id><title>Analista de Operación</title>
  <company>Equipo Uno</company><url>https://www.getonbrd.com/jobs/operations/${id}</url>
  <date>2026-12-01 11:30:00 UTC</date><city>Bogotá</city><country>Colombia</country>
  <salary>1000 - 2200 USD/month</salary><description><![CDATA[<p>Experiencia en atención al cliente.</p>]]></description>
  <content><![CDATA[<p>Equipo de post-venta</p>]]></content><expire>${close}</expire></job>`;

test("Get on Board conserva la publicación, su fecha de cierre y el enlace de postulación", () => {
  expect(getOnBoardJobs(feed(vacancy("uno", "04/12/2026")))[0]).toMatchObject({
    source_id: "uno", title: "Analista de Operación", company: "Equipo Uno", location: "Bogotá, Colombia",
    url: "https://www.getonbrd.com/jobs/operations/uno", apply_url: "https://www.getonbrd.com/jobs/operations/uno",
    posted_at: "2026-12-01T11:30:00.000Z", expires_at: "2026-12-05T04:59:59.999Z", language: "es",
    salary: "1000 - 2200 USD/month", text: expect.stringContaining("atención al cliente"),
  });
  expect(getOnBoardJobs(feed(""))).toEqual([]);
  expect(() => getOnBoardJobs("<html/>")).toThrow();
  expect(() => getOnBoardJobs(feed(vacancy("uno", "31/02/2026")))).toThrow("INVALID_DATE");
  expect(() => getOnBoardJobs(feed(vacancy("uno", "").replace("www.getonbrd.com", "outside.example")))).toThrow("INVALID_SOURCE_LINK");
  expect(() => getOnBoardJobs("<!DOCTYPE source>" + feed(""))).toThrow("UNSAFE_XML");
  expect(() => getOnBoardJobs(feed(vacancy("uno", "")).slice(0, -3))).toThrow();
});

test("la búsqueda encuentra variantes y excluye cierres vencidos incluso si reutiliza el feed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "getonboard-search-"));
  const store = new Store(dir);
  let time = Date.parse("2026-12-05T04:30:00Z"), attempts = 0;
  const coordinator = new SearchCoordinator(new Workspace(store), { clock: () => time, fetch: async url => {
    attempts++;
    expect(url).toBe("https://www.getonbrd.com/jobs/feed.xml");
    return new Response(feed(vacancy("vence-hoy", "04/12/2026") + vacancy("vencida", "01/12/2026") + vacancy("sigue", "09/12/2026")));
  } });
  try {
    expect(automaticFeedIds).toContain("getonboard");
    const run = (keyword: string) => coordinator.run({ sources: ["getonboard"], keywords: [keyword] });
    const first = await run("operacion");
    expect(first.status).toBe("success");
    expect(first.vacancy_ids).toHaveLength(2);
    time += 3_600_000;
    const second = await run("post venta");
    expect(second.sources[0]).toMatchObject({ status: "success", count: 1, from_cache: true });
    expect(second.matches?.[0]?.change).toBe("unchanged");
    expect(store.list("job")).toHaveLength(2);
    expect(attempts).toBe(1);
  } finally { await coordinator.close(); store.close(); rmSync(dir, { recursive: true, force: true }); }
});
