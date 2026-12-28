import type { Page } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export async function captureBrowserCoverage(page: Page, baseURL: string, output: string) {
  const origin = new URL(baseURL).origin;
  const scripts = await page.coverage.stopJSCoverage();
  const entries = [];
  for (const script of scripts) {
    if (!script.url.startsWith(`${origin}/`)) continue;
    const mapReference = script.source?.match(/^\/\/# sourceMappingURL=(\S+)$/m)?.[1];
    if (!mapReference) continue;
    const response = await page.request.get(new URL(mapReference, script.url).href);
    if (!response.ok()) throw new Error(`Could not load browser source map: ${response.status()}`);
    // Every test starts its own server. Merge identical bundles across ports.
    entries.push({ ...script, url: `http://localhost${new URL(script.url).pathname}`, sourceMap: await response.json() });
  }
  if (!entries.length) throw new Error("No source-mapped browser coverage was collected");
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(entries));
}
