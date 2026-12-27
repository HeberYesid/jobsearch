import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultDataDir } from "./config";
import { Store } from "./storage/database";
import { Workspace } from "./services/workspace";
import { SearchCoordinator } from "./services/search";
import { Schedules } from "./services/schedules";
import { WatchedBoards } from "./services/watched-boards";
import { RadarNotifications } from "./services/radar-notifications";
import type { Transport } from "./acquisition/http";

// A foreground server already checks due searches. Never remove its lock.
function hasLiveOwner(directory: string) {
  try {
    const { pid } = JSON.parse(readFileSync(join(directory, "owner.lock"), "utf8"));
    if (!Number.isSafeInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch { return false; }
}

export async function runBackground(directory: string, options: { clock?: () => number; fetch?: Transport;
  notificationTransport?: Transport; notificationEnv?: NodeJS.ProcessEnv } = {}) {
  let store: Store;
  try { store = new Store(directory); }
  catch (error) {
    if (error instanceof Error && error.message.startsWith("DATA_DIRECTORY_OWNED:") && hasLiveOwner(directory)) return "already_running";
    throw error;
  }
  try {
    const workspace = new Workspace(store, options.clock);
    const search = new SearchCoordinator(workspace, options);
    const notifications = new RadarNotifications(store, options.notificationTransport ?? options.fetch, options.notificationEnv, options.clock);
    const schedules = new Schedules(store, search, options.clock, new WatchedBoards(workspace, search, options.clock, notifications));
    try { await schedules.tick(); }
    finally { await schedules.close(); }
    return "checked";
  } finally { store.close(); }
}

if (import.meta.main) {
  try { console.log(await runBackground(process.argv[2] ?? process.env.JOBSEARCH_DATA_DIR ?? defaultDataDir)); }
  catch (error) { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }
}
