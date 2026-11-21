import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("the documented production start command serves built assets from the package directory", async () => {
  const cwd = join(import.meta.dir, ".."), dir = mkdtempSync(join(tmpdir(), "jobsearch-built-"));
  const build = Bun.spawn([process.execPath, "run", "build"], { cwd, stdout: "pipe", stderr: "pipe" });
  expect(await build.exited).toBe(0);
  const command = (JSON.parse(readFileSync(join(cwd, "package.json"), "utf8")).scripts.start as string).split(" ");
  expect(command.shift()).toBe("bun");
  const child = Bun.spawn([process.execPath, ...command], { cwd, env: { ...process.env, JOBSEARCH_DATA_DIR: dir, JOBSEARCH_PORT: "0" }, stdout: "pipe", stderr: "pipe" });
  try {
    const chunk = await child.stdout.getReader().read();
    const url = new TextDecoder().decode(chunk.value).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
    if (!url) throw new Error(`Production start failed: ${await new Response(child.stderr).text()}`);
    const response = await fetch(url); expect(response.status).toBe(200);
    const html = await response.text();
    const script = html.match(/src="([^"]+\.js[^"]*)"/);
    expect(script).not.toBeNull();
    expect((await fetch(new URL(script![1]!, url))).status).toBe(200);
    // La interfaz conserva sus seis destinos y sirve la tipografía sin peticiones externas.
    for (const view of ["jobs", "search", "applications", "profile", "outcomes", "tools"]) {
      expect(html).toContain(`data-view="${view}"`);
    }
    expect(html).toContain('href="#page-title"');
    expect(html).toContain('name="color-scheme"');
    expect(html).toContain('id="theme-choice"');
    expect(html).not.toContain("fonts.googleapis.com");
    const stylesheet = html.match(/href="([^"]+\.css[^"]*)"/);
    expect(stylesheet).not.toBeNull();
    const cssResponse = await fetch(new URL(stylesheet![1]!, url));
    expect(cssResponse.status).toBe(200);
    const css = await cssResponse.text();
    expect(css).toContain("prefers-reduced-motion");
    const fonts = [...css.matchAll(/url\(["']?([^"')]+\.ttf)["']?\)/g)];
    expect(fonts).toHaveLength(4);
    for (const font of fonts) {
      const asset = await fetch(new URL(font[1]!, new URL(stylesheet![1]!, url)));
      expect(asset.status).toBe(200);
      expect((await asset.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    }
  } finally { child.kill(); await child.exited; rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
}, 30_000);
