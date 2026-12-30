import { expect, test } from "bun:test";
import { parseCliArgs } from "../src/cli";
import { parseSearchRequest } from "../src/services/search-contract";

test("CLI rejects unknown commands and flags", () => {
  expect(() => parseCliArgs(["wat"])).toThrow(/Comando desconocido/);
  expect(() => parseCliArgs(["search", "--wat"])).toThrow(/Bandera desconocida/);
});

test("CLI rejects missing, empty and omitted flag values", () => {
  expect(() => parseCliArgs(["search", "--query"])).toThrow(/--query requiere un valor/);
  expect(() => parseCliArgs(["detail", "--source", "--opt-in", "abc123"])).toThrow(/--source requiere un valor/);
  expect(() => parseCliArgs(["jobs", "--limit="])).toThrow(/--limit requiere un valor/);
});

test("search contract preserves portal filters and rejects conflicting age flags", () => {
  expect(parseSearchRequest({ sources: ["remotive"], keywords: ["backend"], jobage: 7, remote: "remote", page: 2, limit: 10 })).toMatchObject({
    sources: ["remotive"], keywords: ["backend"], jobage: 7, remote: "remote", page: 2, limit: 10,
  });
  expect(() => parseSearchRequest({ sources: ["linkedin"], keywords: ["backend"], jobage: 7, jobage_minutes: 60 })).toThrow(/mutuamente excluyentes/);
  expect(() => parseSearchRequest({ sources: ["linkedin"], keywords: ["backend"] }, { requirePortalLocation: true })).toThrow(/requieren location/);
});
