import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { indeedAdapter, linkedinAdapter, type PortalAdapter } from "../app/src/acquisition/portal-contract";

type SmokeStatus = "pass" | "empty" | "blocked" | "rate_limited" | "parse_failed" | "network_failed" | "inconclusive";
type SmokeResult = { source: string; status: SmokeStatus; http_status: number | null; count: number; parser_version: string; captured_at: string };

const enabled = process.env.JOBSEARCH_LIVE_PORTAL_SMOKE === "1";
if (!enabled) {
  console.error("Set JOBSEARCH_LIVE_PORTAL_SMOKE=1 to run the opt-in low-volume smoke.");
  process.exit(2);
}

const selected = (process.env.JOBSEARCH_LIVE_PORTAL_SOURCE ?? "linkedin,indeed").split(",").map(s => s.trim()).filter(s => s === "linkedin" || s === "indeed");
const query = process.env.JOBSEARCH_LIVE_PORTAL_QUERY ?? "backend";
const location = process.env.JOBSEARCH_LIVE_PORTAL_LOCATION ?? "Remote";
const limit = Math.min(1, Math.max(0, Number(process.env.JOBSEARCH_LIVE_PORTAL_LIMIT ?? 1) || 1));
const adapters: Record<string, PortalAdapter> = { linkedin: linkedinAdapter, indeed: indeedAdapter };
const results: SmokeResult[] = [];

for (const source of selected) {
  const captured_at = new Date().toISOString();
  try {
    const adapter = adapters[source]!;
    const result = await adapter.search({ query, location, limit }, {});
    if (!result.jobs.length) {
      results.push({ source, status: "empty", http_status: 200, count: 0, parser_version: "portal-v1", captured_at });
      continue;
    }
    try { await adapter.detail(result.jobs[0]!.id, {}); } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({ source, status: /429|RATE_LIMIT/i.test(message) ? "rate_limited" : /403|blocked|consent/i.test(message) ? "blocked" : "parse_failed", http_status: null, count: result.jobs.length, parser_version: "portal-v1", captured_at });
      continue;
    }
    results.push({ source, status: "pass", http_status: 200, count: result.jobs.length, parser_version: "portal-v1", captured_at });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status: SmokeStatus = /429|RATE_LIMIT/i.test(message) ? "rate_limited" : /403|blocked|consent/i.test(message) ? "blocked" : /BAD_ID|PARSE/i.test(message) ? "parse_failed" : "network_failed";
    results.push({ source, status, http_status: null, count: 0, parser_version: "portal-v1", captured_at });
  }
}

const output = { captured_at: new Date().toISOString(), query, location, limit, results };
const scratch = join(import.meta.dir, "..", "app", ".scratch");
mkdirSync(scratch, { recursive: true });
writeFileSync(join(scratch, "live-portal-smoke.json"), JSON.stringify(output, null, 2));
console.log(JSON.stringify(output, null, 2));
if (process.argv.includes("--strict") && results.some(result => result.status !== "pass")) process.exit(1);
