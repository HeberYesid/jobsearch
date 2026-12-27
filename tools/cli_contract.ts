import { test, expect } from "bun:test";

type Main = (argv: string[]) => Promise<number>;

export async function invoke(main: Main, argv: string[], respond?: (url: string) => Response) {
  const fetch = globalThis.fetch;
  const out = process.stdout.write;
  const err = process.stderr.write;
  let stdout = "", stderr = "";
  const urls: string[] = [];
  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      if (!respond) throw new Error("offline");
      return respond(String(input));
    }) as typeof fetch;
    process.stdout.write = ((chunk) => { stdout += String(chunk); return true; }) as typeof out;
    process.stderr.write = ((chunk) => { stderr += String(chunk); return true; }) as typeof err;
    const code = await main(argv);
    return { code, stdout, stderr, urls };
  } finally {
    globalThis.fetch = fetch;
    process.stdout.write = out;
    process.stderr.write = err;
  }
}

interface Portal {
  id: string;
  search: string;
  detail: string;
  flags?: string[];
  location?: string;
  detailTitle?: string;
  company?: string;
}

export function portalTests(main: Main, fixture: Portal) {
  const location = fixture.location ? ["--location", fixture.location] : [];
  for (const [args, error] of [
    [["unknown"], "BAD_CMD"],
    [["detail"], "NO_ID"],
    [["search", ...location, "--query", "engineer", "--limit", "oops"], "BAD_ARG"],
  ] as const) {
    test("rejects " + args.join(" ") + " before network access", async () => {
      const result = await invoke(main, [...args]);
      expect(result.code).toBe(1);
      expect(JSON.parse(result.stderr).code).toBe(error);
      expect(result.urls).toHaveLength(0);
    });
  }

  test("prints usage without a request", async () => {
    const result = await invoke(main, ["search", "--help"]);
    expect(result.stdout.toLowerCase()).toContain("search");
    expect(result.urls).toHaveLength(0);
  });

  const search = ["search", ...location, "--query", "engineer", "--limit", "1", ...(fixture.flags ?? [])];
  const detail = ["detail", fixture.id];
  const reply = (body: string) => (url: string) =>
    new Response(url.includes("/companies/") ? fixture.company : body);

  for (const format of ["json", "table", "plain"]) {
    test("search renders a matched job in " + format, async () => {
      const result = await invoke(main, [...search, "--format", format], reply(fixture.search));
      expect(result.stderr).toBe("");
      expect(result.code).toBe(0);
      expect(result.urls.length).toBeGreaterThan(0);
      expect(result.stdout).toContain("Engineer");
      if (format === "json") expect(JSON.parse(result.stdout).results).toHaveLength(1);
    });
  }
  for (const format of ["json", "plain"]) {
    test("detail renders a job in " + format, async () => {
      const result = await invoke(main, [...detail, "--format", format], reply(fixture.detail));
      expect(result.stderr).toBe("");
      expect(result.code).toBe(0);
      expect(result.stdout).toContain(fixture.detailTitle ?? "Engineer");
      if (format === "json") expect(JSON.parse(result.stdout).title).toBeTruthy();
    });
  }
  for (const args of [search, detail]) {
    test(args[0] + " reports network errors as JSON", async () => {
      const result = await invoke(main, args);
      expect(result.code).toBe(1);
      expect(result.stdout).toBe("");
      expect(JSON.parse(result.stderr).code).toBe(args[0].toUpperCase() + "_FAILED");
    });
  }
}
