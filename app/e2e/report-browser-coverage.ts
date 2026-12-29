import { CoverageReport, type V8CoverageEntry } from "monocart-coverage-reports";

const outputDir = "app/.scratch/browser-coverage";
const report = new CoverageReport({
  outputDir,
  cleanCache: true,
  reports: ["lcovonly"],
  sourceFilter: path => /^app\/src\/ui\/.+\.ts$/.test(path),
  sourcePath: path => path.startsWith("src/ui/") ? `app/${path}` : path,
});

const inputs = new Bun.Glob("**/browser-coverage.json").scan("app/.scratch/playwright");
for await (const path of inputs) {
  const entries: V8CoverageEntry[] = await Bun.file(`app/.scratch/playwright/${path}`).json();
  await report.add(entries);
}
await report.generate();

const coverage = (await Bun.file(`${outputDir}/lcov.info`).text())
  .replace(/^SF:(.*)$/gm, (_, path: string) => `SF:${path.replaceAll("\\", "/")}`);
const client = coverage.split("end_of_record").find(record => /^SF:app\/src\/ui\/client\.ts$/m.test(record));
if (!client || !/^DA:\d+,[1-9]\d*$/m.test(client)) {
  throw new Error("Browser coverage is missing executed lines in app/src/ui/client.ts");
}
await Bun.write("app/sonar-browser.info", coverage);
