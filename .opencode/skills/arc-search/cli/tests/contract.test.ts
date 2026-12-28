import { portalTests } from "../../../../../tools/cli_contract";
import { main } from "../src/cli";
import { expect, test } from "bun:test";
import { parseJobCards, parseJobDetail } from "../src/helpers";

const job = { slug: "data-engineer", title: "Data Engineer", company: { name: "Example" },
  skills: ["Go"], description: "<p>Build APIs</p>", postedAt: new Date().toISOString() };
const markup = '<script id="__NEXT_DATA__" type="application/json">' +
  JSON.stringify({ props: { pageProps: { job, jobs: [job] } } }) + "</script>";
portalTests(main, { id: job.slug, search: markup, detail: markup, flags: ["--skill", "go", "--jobage", "7"] });

test("malformed embedded data falls back to visible cards and details", () => {
  const html = '<script id="__NEXT_DATA__" type="application/json">{</script>' +
    '<article><a href="/jobs/data-engineer?track=1"><h2>Data Engineer</h2></a>' +
    '<span class="tag">Go</span><p class="company">Acme</p><span class="location">CO</span>$5000</article>' +
    '<h1>Data Engineer</h1><div class="description">Build &#65;PIs</div>';
  expect(parseJobCards(html)[0]).toMatchObject({ id: job.slug, company: "Acme", tags: ["Go"] });
  expect(parseJobDetail(html, job.slug)).toMatchObject({ title: job.title, description: "Build APIs" });
});
