import { expect, spyOn, test } from "bun:test";
import { main } from "../src/cli";

test("CLI sends structured commands to loopback and renders server results", async () => {
  const requests: Array<{ path: string; key: string | null; body: unknown }> = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const path = url.pathname + url.search;
      requests.push({
        path,
        key: request.headers.get("idempotency-key"),
        body: request.method === "POST" ? await request.json() : null,
      });
      if (path === "/api/sources") return Response.json(["indeed", "linkedin"]);
      if (path === "/api/health") return Response.json({ error: { code: "BUSY", message: "Busy" } }, { status: 503 });
      if (path === "/api/jobs") return Response.json({ items: [{ id: "a", title: "Engineer\n\t\x1b" }, { id: "b" }] });
      if (["/api/jobs", "/api/applications"].includes(url.pathname) && url.search) {
        const offset = Number(url.searchParams.get("offset")), limit = Number(url.searchParams.get("limit"));
        return Response.json({ items: ["first", "second"].slice(offset, offset + limit), total: 2, offset, limit });
      }
      return Response.json([]);
    },
  });
  const port = process.env.JOBSEARCH_PORT;
  process.env.JOBSEARCH_PORT = String(server.port);
  const output = spyOn(console, "log").mockImplementation(() => {});
  try {
    await main(["jobs", "--format=table"]);
    expect(output).toHaveBeenLastCalledWith("id\ttitle\na\tEngineer\\u000a\\u0009\\u001b\nb\t");
    await main(["sources", "--format", "plain"]);
    expect(output).toHaveBeenLastCalledWith("indeed\nlinkedin");
    await main(["applications", "--format=table"]);
    expect(output).toHaveBeenLastCalledWith("(sin resultados)");
    for (const command of ["jobs", "applications"]) {
      expect(await main([command, "--offset", "1", "--limit=1"])).toEqual({ items: ["second"], total: 2, offset: 1, limit: 1 });
      expect(requests.at(-1)?.path).toBe(`/api/${command}?offset=1&limit=1`);
      const count = requests.length;
      for (const flag of ["--offset=-1", "--offset=9007199254740992", "--limit=0", "--limit=1.5", "--limit=101"]) {
        await expect(main([command, flag])).rejects.toMatchObject({ code: "BAD_ARG" });
      }
      expect(requests).toHaveLength(count);
    }
    await main(["report"]);
    expect(requests.at(-1)?.path).toBe("/api/report?format=json");
    await main(["search", "--source=linkedin", "--location", "Remote", "--query=Java,Go", "Python",
      "--jobage-minutes=60", "--include-details=false", "--opt-in", "--page=2", "--limit=3", "--remote=remote"]);
    expect(requests.at(-1)).toMatchObject({ path: "/api/search-runs", body: {
      sources: ["linkedin"], location: "Remote", keywords: ["Java", "Go", "Python"], jobage_minutes: 60,
      include_details: false, opt_in: true, page: 2, limit: 3, remote: "remote",
    } });
    await main(["search", "--preset", "saved", "--opt-in=false"]);
    expect(requests.at(-1)?.body).toEqual({ preset_id: "saved", opt_in: false });
    await main(["rank", "--all", "--top=2", "--limit=3", "--focus=backend"]);
    expect(requests.at(-1)).toMatchObject({ path: "/api/rank", body: { all: true, top: 2, limit: 3, focus: "backend" } });
    await main(["detail", "--source", "indeed", "--opt-in", "abc123"]);
    expect(requests.at(-1)).toMatchObject({ path: "/api/source-details", body: { source: "indeed", id_or_url: "abc123", opt_in: true } });
    const keys = requests.filter(request => request.body !== null).map(request => request.key);
    expect(keys).toHaveLength(4);
    expect(keys.every(Boolean)).toBe(true);
    expect(new Set(keys).size).toBe(4);
    await expect(main([])).rejects.toMatchObject({ status: 503, code: "BUSY", message: "Busy" });
  } finally {
    output.mockRestore();
    if (port === undefined) delete process.env.JOBSEARCH_PORT;
    else process.env.JOBSEARCH_PORT = port;
    server.stop(true);
  }
});

test("CLI rejects ambiguous or malformed options before contacting the service", async () => {
  for (const args of [
    ["detail", "--source=indeed", "first", "second"], ["rank", "--limit=-1"], ["rank", "--all=maybe"],
    ["jobs", "--format=xml"], ["report", "--format=table"], ["search", "--source=indeed", "Go"],
    ["search", "--limit=x"],
  ]) {
    await expect(main(args)).rejects.toMatchObject({ code: "BAD_ARG" });
  }
});
