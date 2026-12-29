import type { Job, Observation } from "../domain/jobs";

export function marketDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T.+)?$/.test(value) || !Number.isFinite(Date.parse(value))) return null;
  const day = value.slice(0, 10);
  return new Date(`${day}T00:00:00.000Z`).toISOString().slice(0, 10) === day ? day : null;
}

function legacyData(record: { raw?: unknown }): Record<string, unknown> | null {
  if (!record.raw || typeof record.raw !== "object") return null;
  const { legacy } = record.raw as Record<string, unknown>;
  return legacy && typeof legacy === "object" && !Array.isArray(legacy) ? legacy as Record<string, unknown> : null;
}

type DateFields = { publication_precision?: Job["publication_precision"] | null; posted_at: unknown; captured_at: unknown; fetched_at?: unknown; raw?: unknown };

export function marketPublicationDate(record: DateFields, legacyPostedAt: unknown = legacyData(record)?.posted_at): string | null {
  return (record.publication_precision === "unknown" ? null : marketDate(record.posted_at)) ?? marketDate(legacyPostedAt);
}

export function marketFirstSeenDate(record: DateFields, legacyFirstSeen: unknown = legacyData(record)?.first_seen): string | null {
  const dates = [legacyFirstSeen, record.captured_at, record.fetched_at].map(marketDate);
  return dates.filter(day => day !== null).sort((a, b) => a.localeCompare(b))[0] ?? null;
}

export function marketDescription(record: Pick<Observation, "text"> & { raw?: unknown }): string {
  const legacy = legacyData(record);
  return legacy ? typeof legacy.description === "string" ? legacy.description : "" : record.text;
}
