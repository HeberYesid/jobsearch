import index from "./ui/index.html";
import { defaultDataDir } from "./config";
import { Store } from "./storage/database";
import { Workspace } from "./services/workspace";
import { route } from "./http/routes";
import { SearchCoordinator } from "./services/search";
import { Schedules } from "./services/schedules";
import { MarketCollection } from "./services/market-collection";
import type { Transport } from "./acquisition/http";
import { WatchedBoards } from "./services/watched-boards";
import { extensionOrigin, redemptionPath } from "./services/autofill";

export function startServer(options: { dataDir?: string; port?: number; fallbackOnOccupied?: boolean; sourceTransport?: Transport; clock?: () => number } = {}) {
  const preferredPort = options.port ?? 3210;
  if (!Number.isInteger(preferredPort) || preferredPort < 0 || preferredPort > 65535) throw new Error("JOBSEARCH_PORT debe ser un entero entre 0 y 65535.");
  const store = new Store(options.dataDir ?? defaultDataDir);
  let schedules: Schedules, market: MarketCollection;
  let server: ReturnType<typeof Bun.serve>;
  try {
    const workspace = new Workspace(store, options.clock);
    const search = new SearchCoordinator(workspace, { fetch: options.sourceTransport, clock: options.clock });
    const boards = new WatchedBoards(workspace, search, options.clock);
    schedules = new Schedules(store, search, options.clock, boards);
    market = new MarketCollection(workspace, search);
    for (let port = preferredPort; ; port++) {
      try {
        server = Bun.serve({
          hostname: "127.0.0.1", port, development: false,
          routes: { "/": index },
          async fetch(request) {
            const url = new URL(request.url);
            const origin = `http://127.0.0.1:${server.port}`;
            const requester = request.headers.get("origin");
            const redemption = url.pathname === redemptionPath && request.method === "POST" && !url.search &&
              extensionOrigin.test(requester ?? "");
            if (request.headers.get("host") !== `127.0.0.1:${server.port}` ||
                (!redemption && ((requester !== null && requester !== origin) ||
                  request.headers.get("sec-fetch-site") === "cross-site"))) {
              return Response.json({ error: { code: "FORBIDDEN_ORIGIN", message: "Acceso local rechazado.", retryable: false } }, { status: 403 });
            }
            // La actualización puede esperar varios lotes de fuentes (15 s por fuente).
            if (request.method === "POST" && ["/api/market/refresh", "/api/search-runs"].includes(url.pathname)) server.timeout(request, 255);
            return route(workspace, request, search, schedules, market, boards);
          },
        });
        break;
      } catch (error) {
        // Solo un conflicto real de puerto permite cambiar la dirección elegida.
        if (!options.fallbackOnOccupied || preferredPort === 0 || port >= Math.min(preferredPort + 20, 65535) ||
            !(error instanceof Error) || !("code" in error) || error.code !== "EADDRINUSE") throw error;
      }
    }
  } catch (error) { store.close(); throw error; }
  schedules.start();
  market.start();
  return { store, url: server.url.toString(), async close() { await Promise.all([market.close(), schedules.close()]); await server.stop(false); store.close(); } };
}

if (import.meta.main) {
  try {
    const preferredPort = Number(process.env.JOBSEARCH_PORT ?? 3210);
    const app = startServer({ dataDir: process.env.JOBSEARCH_DATA_DIR, port: preferredPort, fallbackOnOccupied: true });
    if (preferredPort !== 0 && new URL(app.url).port !== String(preferredPort)) console.warn(`Puerto ${preferredPort} ocupado. Usando ${app.url} Para la CLI, configura JOBSEARCH_PORT=${new URL(app.url).port}.`);
    console.log(`Local workspace: ${app.url}`);
    let stopping = false;
    const stop = async () => { if (stopping) return; stopping = true; await app.close(); process.exit(0); };
    process.on("SIGINT", stop); process.on("SIGTERM", stop);
  } catch (error) { console.error(error instanceof Error ? error.message : "START_FAILED"); process.exit(1); }
}
