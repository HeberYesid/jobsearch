import { invoke } from "../../../../../tools/cli_contract";
import { main } from "../src/cli";
import { test, expect } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("exports a workbook from an explicitly empty state", async () => {
  const dir = await mkdtemp(join(tmpdir(), "export-jobs-"));
  try {
    const state = join(dir, "state.json");
    const out = join(dir, "jobs.xlsx");
    await Bun.write(state, JSON.stringify({ seen: {} }));
    const result = await invoke(main, ["export", "--state", state, "--out", out, "--fit", "high,medium", "--since", "2024-02-29"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Exported 0 jobs");
    expect(await Bun.file(out).slice(0, 2).text()).toBe("PK");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

for (const args of [["--status", "invalid"], ["--since", "2023-02-29"], ["extra"]]) {
  test("rejects invalid export input " + args.join(" "), async () => {
    const result = await invoke(main, ["export", ...args]);
    expect(result.code).toBe(1);
    expect(JSON.parse(result.stderr).code).toBe("EXPORT_FAILED");
  });
}
