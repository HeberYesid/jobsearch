import { expect, test } from "bun:test";
import { createMarketApi, type EditableMarketSettings } from "../src/ui/market-api";

test("la UI envía el mismo contexto mensual para el ranking y su evidencia", async () => {
  const calls: string[] = [];
  const market = createMarketApi(async <T>(path: string) => { calls.push(path); return undefined as T; });
  await market.ranking({ searchId: "all", category: "technical", missing: false });
  const filters = { searchId: "mercado:dos", month: "2026-09", category: "language", missing: true } as const;
  await market.ranking(filters);
  await market.evidence(filters, "c++ & otra");
  await market.jobSkills("vacante/extra");

  const urls = calls.map(path => new URL(`/api/${path}`, "http://local"));
  expect(calls[0]).toBe("market?search_id=all&category=technical");
  expect(Object.fromEntries(urls[1]!.searchParams)).toEqual({ search_id: "mercado:dos", month: "2026-09", category: "language", missing: "1" });
  expect(Object.fromEntries(urls[2]!.searchParams)).toEqual({ ...Object.fromEntries(urls[1]!.searchParams), skill: "c++ & otra" });
  expect(urls[3]!.pathname).toBe("/api/market/jobs/vacante%2Fextra/skills");
});

test("la UI lee los ajustes sin mutar y solo ejecuta POST por las acciones explícitas", async () => {
  const calls: [string, unknown][] = [];
  const market = createMarketApi(async <T>(path: string, body?: unknown) => { calls.push([path, body]); return undefined as T; });
  const settings: EditableMarketSettings = {
    searches: [{ name: "Junior", seniorities: ["junior"], locations: [{ mode: "remote", region: "Colombia", allow_broader: true }], keywords: ["backend"], sources: ["remotive"], enabled: true }],
    daily_enabled: true,
    network_enabled: true,
  };

  await market.settings();
  await market.saveSettings(settings);
  await market.refresh();
  await market.refresh(true);

  expect(calls).toEqual([["market/settings", undefined], ["market/settings", settings], ["market/refresh", { opt_in: false }], ["market/refresh", { opt_in: true }]]);
});
