import { developmentKeywords } from "./domain/development-search";
/** Loopback client only: it never opens SQLite or instantiates services. */
import { automaticFeedIds } from "./acquisition/registry";
import { parseSearchRequest, type SearchRequest } from "./services/search-contract";

export type OutputFormat = "json" | "table" | "plain";
export class CliError extends Error {
  constructor(readonly code: string, message: string, readonly status = 1) { super(message); }
}

type Parsed = { command: string; flags: Record<string, string | boolean>; positionals: string[] };
const commands = new Set(["health", "jobs", "applications", "sources", "search", "detail", "rank", "report"]);
const common = new Set(["format"]);
const pagination = new Set(["format", "offset", "limit"]);
const booleanFlags = new Set(["all", "include-details", "opt-in"]);
const commandFlags: Record<string, Set<string>> = {
  health: common, jobs: pagination, applications: pagination, sources: common,
  search: new Set(["format", "source", "query", "location", "jobage", "jobage-minutes", "remote", "page", "limit", "include-details", "opt-in", "preset"]),
  detail: new Set(["format", "source", "opt-in"]),
  rank: new Set(["format", "all", "limit", "top", "focus"]),
  report: common,
};

function parseArgs(args: string[]): Parsed {
  const command = args[0] ?? "health";
  if (!commands.has(command)) throw new CliError("UNKNOWN_COMMAND", `Comando desconocido: ${command}`);
  const flags: Record<string, string | boolean> = {}, positionals: string[] = [], allowed = commandFlags[command]!;
  for (let i = 1; i < args.length; i++) {
    const token = args[i]!;
    if (!token.startsWith("--")) { positionals.push(token); continue; }
    const raw = token.slice(2), equal = raw.indexOf("="), key = (equal >= 0 ? raw.slice(0, equal) : raw).toLowerCase();
    if (!key || !allowed.has(key)) throw new CliError("UNKNOWN_FLAG", `Bandera desconocida: --${key}`);
    const next = equal >= 0 ? raw.slice(equal + 1) : args[i + 1];
    if (equal < 0 && booleanFlags.has(key) && next !== "true" && next !== "false") {
      flags[key] = true;
      continue;
    }
    if (!next || (equal < 0 && next.startsWith("--"))) throw new CliError("BAD_ARG", `--${key} requiere un valor.`);
    flags[key] = next;
    if (equal < 0) i++;
  }
  return { command, flags, positionals };
}
export function parseCliArgs(args: string[]) { return parseArgs(args); }

function stringFlag(flags: Parsed["flags"], name: string): string | undefined {
  const value = flags[name];
  if (value === undefined) return undefined;
  return typeof value === "string" ? value : "true";
}
function numberFlag(flags: Parsed["flags"], name: string): number | undefined {
  const value = stringFlag(flags, name);
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value)) throw new CliError("BAD_ARG", `--${name} debe ser un entero.`);
  return Number(value);
}
function booleanFlag(flags: Parsed["flags"], name: string): boolean | undefined {
  const value = flags[name];
  if (value === undefined) return undefined;
  if (value === true || value === "true") return true;
  if (value === "false") return false;
  throw new CliError("BAD_ARG", `--${name} debe ser booleano.`);
}
function formatFlag(flags: Parsed["flags"]): OutputFormat {
  const format = (stringFlag(flags, "format") ?? "json") as OutputFormat;
  if (!["json", "table", "plain"].includes(format)) throw new CliError("BAD_ARG", "--format debe ser json, table o plain.");
  return format;
}

function searchBody(parsed: Parsed): SearchRequest | Pick<SearchRequest, "preset_id" | "opt_in"> {
  const presetId = stringFlag(parsed.flags, "preset"), optIn = booleanFlag(parsed.flags, "opt-in");
  if (presetId) return { preset_id: presetId, ...(optIn !== undefined ? { opt_in: optIn } : {}) };
  const source = stringFlag(parsed.flags, "source");
  const queries = [
    ...(parsed.flags.query === undefined ? [] : String(parsed.flags.query).split(",")), ...parsed.positionals,
  ].map(value => value.trim()).filter(Boolean);
  const sources = source === undefined ? automaticFeedIds : source.split(",").map(value => value.trim()).filter(Boolean);
  if (!queries.length && parsed.flags.query === undefined && !parsed.positionals.length) queries.push(...developmentKeywords);
  try {
    return parseSearchRequest({
      sources, keywords: queries,
      ...(stringFlag(parsed.flags, "location") ? { location: stringFlag(parsed.flags, "location") } : {}),
      ...(numberFlag(parsed.flags, "jobage") !== undefined ? { jobage: numberFlag(parsed.flags, "jobage") } : {}),
      ...(numberFlag(parsed.flags, "jobage-minutes") !== undefined ? { jobage_minutes: numberFlag(parsed.flags, "jobage-minutes") } : {}),
      ...(stringFlag(parsed.flags, "remote") ? { remote: stringFlag(parsed.flags, "remote") } : {}),
      ...(numberFlag(parsed.flags, "page") !== undefined ? { page: numberFlag(parsed.flags, "page") } : {}),
      ...(numberFlag(parsed.flags, "limit") !== undefined ? { limit: numberFlag(parsed.flags, "limit") } : {}),
      ...(booleanFlag(parsed.flags, "include-details") !== undefined ? { include_details: booleanFlag(parsed.flags, "include-details") } : {}),
      ...(optIn !== undefined ? { opt_in: optIn } : {}),
    }, { requirePortalLocation: sources.some(sourceId => ["linkedin", "indeed"].includes(sourceId)) });
  } catch (error) {
    if (error instanceof CliError) throw error;
    throw new CliError("BAD_ARG", error instanceof Error ? error.message : "Criterios inválidos.");
  }
}

function terminalText(value: unknown) {
  return String(value).replace(/[\p{Cc}\u2028\u2029]/gu, char => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"));
}

function render(value: unknown, format: OutputFormat): string {
  if (format === "json") return JSON.stringify(value);
  if (format === "plain") return Array.isArray(value) ? value.map(item => typeof item === "string" ? terminalText(item) : JSON.stringify(item)).join("\n") : typeof value === "string" ? terminalText(value) : JSON.stringify(value, null, 2);
  const items = value && typeof value === "object" && "items" in value ? value.items : undefined;
  const rows: unknown[] = Array.isArray(value) ? value : Array.isArray(items) ? items : [value];
  const cell = (row: unknown, column: string) => row && typeof row === "object" ? (row as Record<string, unknown>)[column] : undefined;
  if (!rows.length) return "(sin resultados)";
  const columns = ["source", "id", "title", "company", "location", "url", "status", "count"].filter(column => rows.some(row => cell(row, column) !== undefined));
  return columns.length ? [columns.join("\t"), ...rows.map(row => columns.map(column => terminalText(cell(row, column) ?? "")).join("\t"))].join("\n") : JSON.stringify(value, null, 2);
}

async function callServer(path: string, init: RequestInit = {}) {
  const port = Number(process.env.JOBSEARCH_PORT ?? 3210);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new CliError("BAD_ARG", "JOBSEARCH_PORT no es válido.");
  let response: Response;
  try { response = await fetch(`http://127.0.0.1:${port}${path}`, { ...init, signal: init.signal ?? AbortSignal.timeout(path.includes("search") ? 260_000 : path.includes("detail") ? 40_000 : 5_000) }); }
  catch { throw new CliError("LOCAL_SERVICE_UNAVAILABLE", "Inicia el servicio local antes de usar la CLI."); }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = body?.error;
    throw new CliError(error?.code ?? "SERVER_REQUEST_FAILED", error?.message ?? "La solicitud al servicio falló.", response.status);
  }
  return body;
}
async function callServerText(path: string) {
  const port = Number(process.env.JOBSEARCH_PORT ?? 3210);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new CliError("BAD_ARG", "JOBSEARCH_PORT no es válido.");
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(5_000) });
    const body = await response.text();
    if (!response.ok) throw new CliError("SERVER_REQUEST_FAILED", body, response.status);
    return body;
  } catch (error) { if (error instanceof CliError) throw error; throw new CliError("LOCAL_SERVICE_UNAVAILABLE", "Inicia el servicio local antes de usar la CLI."); }
}

export async function main(args: string[]) {
  const parsed = parseArgs(args);
  if (parsed.command === "report") {
    const reportFormat = stringFlag(parsed.flags, "format") ?? "json";
    if (reportFormat === "html") { process.stdout.write(await callServerText("/api/report?format=html")); return; }
    if (reportFormat !== "json") throw new CliError("BAD_ARG", "report admite --format json o html.");
  }
  const format = formatFlag(parsed.flags);
  let value: unknown;
  if (["health", "jobs", "applications", "sources"].includes(parsed.command)) {
    const paths: Record<string, string> = { health: "/api/health", jobs: "/api/jobs", applications: "/api/applications", sources: "/api/sources" };
    const query = new URLSearchParams();
    if (parsed.command === "jobs" || parsed.command === "applications") {
      const offset = numberFlag(parsed.flags, "offset"), limit = numberFlag(parsed.flags, "limit");
      if (offset !== undefined && !Number.isSafeInteger(offset)) throw new CliError("BAD_ARG", "--offset debe ser un entero seguro.");
      if (limit !== undefined && (limit < 1 || limit > 100)) throw new CliError("BAD_ARG", "--limit debe estar entre 1 y 100.");
      if (offset !== undefined) query.set("offset", String(offset));
      if (limit !== undefined) query.set("limit", String(limit));
    }
    value = await callServer(paths[parsed.command]! + (query.size ? `?${query}` : ""));
  } else if (parsed.command === "search") {
    value = await callServer("/api/search-runs", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(searchBody(parsed)) });
  } else if (parsed.command === "rank") {
    const body = {
      ...(booleanFlag(parsed.flags, "all") !== undefined ? { all: booleanFlag(parsed.flags, "all") } : {}),
      ...(numberFlag(parsed.flags, "limit") !== undefined ? { limit: numberFlag(parsed.flags, "limit") } : {}),
      ...(numberFlag(parsed.flags, "top") !== undefined ? { top: numberFlag(parsed.flags, "top") } : {}),
      ...(stringFlag(parsed.flags, "focus") ? { focus: stringFlag(parsed.flags, "focus") } : {}),
    };
    value = await callServer("/api/rank", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(body) });
  } else if (parsed.command === "report") {
    value = await callServer("/api/report?format=json");
  } else {
    const source = stringFlag(parsed.flags, "source"), idOrUrl = parsed.positionals[0];
    if (!source || !idOrUrl || parsed.positionals.length > 1) throw new CliError("BAD_ARG", "detail requiere --source y un id o URL.");
    value = await callServer("/api/source-details", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify({ source, id_or_url: idOrUrl, ...(booleanFlag(parsed.flags, "opt-in") !== undefined ? { opt_in: booleanFlag(parsed.flags, "opt-in") } : {}) }) });
  }
  console.log(render(value, format));
  return value;
}

if (import.meta.main) main(process.argv.slice(2)).catch(error => {
  const failure = error instanceof CliError ? error : new CliError("CLI_FAILED", error instanceof Error ? error.message : "CLI_FAILED");
  console.error(JSON.stringify({ error: failure.message, code: failure.code }));
  process.exitCode = 1;
});
