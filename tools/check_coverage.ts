import { basename, relative, resolve } from "node:path";

const cli = process.argv[3] === "--cli";
// The browser bundle runs in Playwright, outside the Bun test process.
const browserModules = new Set([
  "application-analytics", "autofill", "automatic-matching", "client", "elements",
  "market-settings", "market", "networking", "profile-steps", "radar-desktop",
].map(name => resolve("src/ui", name + ".ts")));
const sources = new Set(Array.from(new Bun.Glob("src/**/*.ts").scanSync(), path => resolve(path))
  .filter(path => cli || !browserModules.has(path)));
if (!cli) sources.add(resolve("../tools/portal-runtime.ts"));
const report = await Bun.file(process.argv[2] ?? ".scratch/coverage/lcov.info").text();
const root = resolve(cli ? "../../../.." : "..");
const component = cli ? basename(resolve("..")) : "app";
const normalized: string[] = [];
const totals = { LF: 0, LH: 0, FNF: 0, FNH: 0 };

for (const record of report.split("end_of_record")) {
  if (!record.trim()) continue;
  {
    // Bun includes test files in LCOV. Count only production sources, including every CLI entry point.
    const file = record.match(/^SF:(.+)$/m)?.[1];
    if (!file) throw new Error("Missing LCOV source file");
    const source = resolve(file);
    if (!sources.delete(source)) continue;
    const path = relative(root, source).replaceAll("\\", "/");
    normalized.push(record.trim().replace(/^SF:.+$/m, "SF:" + path) + "\nend_of_record\n");
  }
  for (const key of Object.keys(totals) as Array<keyof typeof totals>) {
    const value = record.match(new RegExp("^" + key + ":([0-9]+)$", "m"));
    if (!value) throw new Error("Invalid LCOV record: missing " + key);
    totals[key] += Number(value[1]);
  }
}

function check(metric: string, hit: number, found: number, minimum: number) {
  if (!found || hit > found) throw new Error("Invalid coverage totals for " + metric);
  const percentage = 100 * hit / found;
  console.log(metric, percentage.toFixed(2) + "%", "(minimum " + minimum + "%)");
  if (percentage < minimum) process.exitCode = 1;
}

if (sources.size) throw new Error("Missing source coverage for " + [...sources].join(", "));
check("Lines", totals.LH, totals.LF, cli ? (["glassdoor-search", "indeed-search", "linkedin-search"].includes(component) ? 90 : 80) : 88);
if (!cli) check("Functions", totals.FNH, totals.FNF, 89);
if (process.env.GITHUB_ACTIONS === "true") {
  await Bun.write("sonar-" + component + ".info", normalized.join(""));
}
