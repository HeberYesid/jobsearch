import { expect, test } from "bun:test";
import { parseJobCards } from "../.opencode/skills/arc-search/cli/src/helpers";
import { cleanHtml as getOnBoard } from "../.opencode/skills/getonboard-search/cli/src/helpers";
import { cleanHtml as remotive } from "../.opencode/skills/remotive-search/cli/src/helpers";
import { cleanHtml as remoteOk, normalizeJobs } from "../.opencode/skills/remoteok-search/cli/src/helpers";

for (const [source, clean] of Object.entries({ getOnBoard, remotive, remoteOk })) {
  test(source + " keeps line breaks and decodes entities in descriptions", () => {
    expect(clean("<p>R&amp;D<br>Go&nbsp;developer</p>")).toBe("R&D\nGo developer");
  });

  test(source + " treats empty markup and invalid Unicode as absent", () => {
    expect(clean("<p>&nbsp;&#x110000;</p>")).toBeNull();
  });
}

test("RemoteOK ignores API metadata and falls back to the canonical link", () => {
  const jobs = normalizeJobs([{ legal: "notice" }, {
    id: "1", slug: "backend", position: "Backend", tags: ["Go"], epoch: 0,
    company: "Example", company_logo: "", date: "", description: "", location: "",
    apply_url: "", salary_min: 0, salary_max: null, url: "",
  }]);
  expect(jobs).toHaveLength(1);
  expect(jobs[0]).toMatchObject({ url: "https://remoteok.com/remote-jobs/backend", salary: null });
});

test("Arc drops unaddressable jobs and normalizes job URLs and tags", () => {
  const jobs = [
    { title: "Missing id" },
    { urlString: "/jobs/backend?ref=test", skills: ["Go", { name: "SQL" }] },
  ];
  const data = JSON.stringify({ props: { pageProps: { jobs } } });
  const results = parseJobCards('<script id="__NEXT_DATA__" type="application/json">' + data + '</script>');
  expect(results).toHaveLength(1);
  expect(results[0]).toMatchObject({ id: "backend", url: "https://arc.dev/remote-jobs/backend", tags: ["Go", "SQL"] });
});
