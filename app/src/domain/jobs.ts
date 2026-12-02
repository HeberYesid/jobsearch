export type Job = {
  id: string; observation_id: string; identity: string; title: string; company: string | null;
  url: string | null; apply_url: string | null; text: string; language: "es" | "en";
  salary: string | null; location: string | null; posted_at: string | null;
  publication_precision: "unknown" | "date" | "instant"; captured_at: string;
  verification: "unverified" | "observed_in_source" | "closed_observed" | "unavailable"; source: string; input_hash: string;
  evaluation_state: "not_evaluated"; [key: string]: unknown;
  canonical_id?: string | null;
  source_url?: string | null; canonical_url?: string | null; discovery_url?: string | null;
  source_record_id?: string; source_snapshot_id?: string; fetched_at?: string;
  publication_basis?: "original" | "latest" | "unknown";
  work_mode?: "remote" | "hybrid" | "onsite";
  colombia_eligibility?: "compatible" | "incompatible" | "unknown";
  expires_at?: string | null; location_restrictions?: string[]; timezone_restrictions?: string[];
  attribution?: string | null; application_identity?: string | null; requisition_identity?: string | null;
};
export type Observation = Job & { vacancy_id: string; raw: unknown };

export type JobDate = {
  value: string; precision: Job["publication_precision"]; source: string;
  observation_id: string | null; source_url: string | null;
};
export type JobDates = { original_publication: JobDate | null; latest_publication: JobDate | null; first_detected: JobDate | null };

// Only documented tracking parameters; material IDs/ref/source are preserved.
export function canonicalUrl(raw: string): string {
  const url = new URL(raw);
  for (const key of [...url.searchParams.keys()]) if (/^utm_|^(gclid|fbclid)$/i.test(key)) url.searchParams.delete(key);
  url.hash = ""; url.searchParams.sort();
  return url.toString();
}
