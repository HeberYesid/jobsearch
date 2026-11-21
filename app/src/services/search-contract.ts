import { AppError, array, choice, object, text } from "../contracts";
import { sources as sourceRegistry, type SourceId } from "../acquisition/registry";

export type SearchRequest = {
  sources: SourceId[];
  keywords: string[];
  location?: string;
  jobage?: number;
  jobage_minutes?: number;
  remote?: "remote" | "hybrid" | "onsite";
  page?: number;
  limit?: number;
  include_details?: boolean;
  opt_in?: boolean;
  preset_id?: string;
};

export type DetailRequest = { source: SourceId; id_or_url: string; opt_in?: boolean };

const PORTAL_SOURCES = new Set(["linkedin", "indeed"]);

function integer(value: unknown, field: string, min: number, max = Number.MAX_SAFE_INTEGER): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new AppError("BAD_ARG", `El campo ${field} debe ser un entero válido.`);
  }
  return value;
}

export function parseSearchRequest(value: unknown, options: { requirePortalLocation?: boolean } = {}): SearchRequest {
  const input = object(value);
  const rawSources = input.sources;
  if (!Array.isArray(rawSources) || rawSources.length === 0) throw new AppError("BAD_ARG", "Selecciona al menos una fuente.");
  const sources = rawSources.map(source => text(source, "source", false, 100) as SourceId);
  if (sources.some(source => !(source in sourceRegistry))) throw new AppError("INVALID_SOURCE", "Fuente no reconocida.");
  if (new Set(sources).size !== sources.length) throw new AppError("BAD_ARG", "No repitas fuentes.");
  const rawKeywords = input.keywords;
  if (!Array.isArray(rawKeywords) || rawKeywords.length === 0) throw new AppError("BAD_ARG", "Incluye al menos una palabra clave.");
  const keywords = rawKeywords.map(keyword => text(keyword, "keyword", false, 200).trim()).filter(Boolean);
  if (!keywords.length || keywords.length > 20) throw new AppError("BAD_ARG", "La búsqueda requiere entre 1 y 20 palabras clave.");
  const jobage = integer(input.jobage, "jobage", 1, 3650);
  const jobage_minutes = integer(input.jobage_minutes, "jobage_minutes", 1, 5_256_000);
  if (jobage !== undefined && jobage_minutes !== undefined) throw new AppError("BAD_ARG", "jobage y jobage_minutes son mutuamente excluyentes.");
  const page = integer(input.page, "page", 1, 100_000);
  const limit = integer(input.limit, "limit", 0, 100);
  const remote = input.remote === undefined || input.remote === null || input.remote === "" ? undefined : choice(input.remote, ["remote", "hybrid", "onsite"] as const);
  const location = input.location === undefined || input.location === null || input.location === "" ? undefined : text(input.location, "location", false, 500);
  if (options.requirePortalLocation && sources.some(source => PORTAL_SOURCES.has(source)) && !location) throw new AppError("BAD_ARG", "LinkedIn e Indeed requieren location.");
  if (input.include_details !== undefined && typeof input.include_details !== "boolean") throw new AppError("BAD_ARG", "include_details debe ser booleano.");
  if (input.opt_in !== undefined && typeof input.opt_in !== "boolean") throw new AppError("BAD_ARG", "opt_in debe ser booleano.");
  const preset_id = input.preset_id === undefined ? undefined : text(input.preset_id, "preset_id", false, 100);
  return {
    sources,
    keywords,
    ...(location ? { location } : {}),
    ...(jobage !== undefined ? { jobage } : {}),
    ...(jobage_minutes !== undefined ? { jobage_minutes } : {}),
    ...(remote ? { remote } : {}),
    ...(page !== undefined ? { page } : {}),
    ...(limit !== undefined ? { limit } : {}),
    ...(input.include_details !== undefined ? { include_details: input.include_details } : {}),
    ...(input.opt_in !== undefined ? { opt_in: input.opt_in } : {}),
    ...(preset_id ? { preset_id } : {}),
  };
}

export function parseDetailRequest(value: unknown): DetailRequest {
  const input = object(value);
  const source = text(input.source, "source", false, 100) as SourceId;
  if (!(source in sourceRegistry)) throw new AppError("INVALID_SOURCE", "Fuente no reconocida.");
  const id_or_url = text(input.id_or_url ?? input.id, "id_or_url", false, 4000);
  if (input.opt_in !== undefined && typeof input.opt_in !== "boolean") throw new AppError("BAD_ARG", "opt_in debe ser booleano.");
  return { source, id_or_url, ...(input.opt_in !== undefined ? { opt_in: input.opt_in } : {}) };
}
