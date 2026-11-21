import { dirname, resolve } from "node:path";
import { existsSync } from "node:fs";

// Works from src/, dist/, and a source snapshot; never depends on the shell cwd.
let root = resolve(import.meta.dir, "../..");
if (!existsSync(resolve(root, "opencode.json"))) root = dirname(root);
export const repositoryRoot = root;
export const defaultDataDir = resolve(root, "job_scraper/local");
