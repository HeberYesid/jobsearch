import { AppError, array, object, text } from "../contracts";
import { guardPosting } from "../services/posting-guard";
import type { SourceJob } from "./adapters";
import { colombiaEligibility } from "./ashby";
import { boardSalary } from "./board-salary";

export const workablePublicDocs = "https://help.workable.com/hc/en-us/articles/115012771647-Using-the-Workable-API-to-create-a-careers-page";

type WorkableJob = SourceJob & { publication_basis: "latest" };

export function workableJobs(slug: string, payload: unknown): WorkableJob[] {
  const root = object(payload);
  const rows = array(root.jobs, 2_000);
  if (root.next || root.nextPage || root.nextCursor || root.hasMore || root.partial || root.paging ||
      (root.total != null && root.total !== rows.length)) throw new AppError("BOARD_INCOMPLETE_RESPONSE");
  const jobs = new Map<string, WorkableJob>();
  for (const value of rows) {
    const row = object(value);
    const shortcode = text(row.shortcode, "shortcode", false, 40).toUpperCase();
    if (!/^[A-Z0-9]+$/.test(shortcode)) throw new AppError("INVALID_WORKABLE_POSTING");
    const title = text(row.title, "title", false, 500);
    const body = guardPosting(text(row.description, "description", false, 300_000)).cleanedText.slice(0, 100_000);
    const primary = [row.city, row.country].filter(v => typeof v === "string" && v.trim()).join(", ").slice(0, 300);
    const locations = [...new Set([primary, ...array(row.locations ?? [], 100).map(value => {
      const location = object(value);
      if (location.hidden === true) return "";
      return [location.city, location.country ?? (location.countryCode === "CO" ? "Colombia" : null)]
        .filter(v => typeof v === "string" && v.trim()).join(", ").slice(0, 300);
    })].filter(Boolean))].slice(0, 20);
    const work_mode = row.workplace_type === "hybrid" || /\b(?:hybrid|híbrido)\b/i.test(title) ? "hybrid" :
      row.workplace_type === "remote" || row.telecommuting === true ? "remote" : undefined;
    const eligibility = colombiaEligibility(locations, body, work_mode);
    const published = typeof row.published_on === "string" && Number.isFinite(Date.parse(row.published_on))
      ? row.published_on : null;
    const url = `https://apply.workable.com/${slug}/j/${shortcode}/`;
    const job: WorkableJob = { source_id: `${slug}:${shortcode}`, title, company: null, url, apply_url: url,
      text: body || title, location: locations[0] ?? null, location_restrictions: locations, work_mode,
      colombia_eligibility: row.telecommuting === true && work_mode === "remote" &&
        /\b(?:remote\s*\/\s*hybrid|hybrid (?:role|position|work))\b/i.test(body) && eligibility === "compatible" ? "unknown" : eligibility,
      salary: boardSalary(row.salary, body), posted_at: published,
      publication_basis: "latest", language: /\b(?:requisitos|responsabilidades)\b/i.test(body) ? "es" : "en",
      raw: row };
    const previous = jobs.get(shortcode);
    if (!previous) {
      jobs.set(shortcode, job);
      continue;
    }
    // The widget emits one row per location for a single public shortcode.
    const order = { compatible: 0, unknown: 1, incompatible: 2 } as const;
    const selected = order[job.colombia_eligibility ?? "unknown"] < order[previous.colombia_eligibility ?? "unknown"] ? job : previous;
    const allLocations = [...new Set([...(previous.location_restrictions ?? []), ...locations])]
      .sort((left, right) => left.localeCompare(right, "en"));
    jobs.set(shortcode, { ...selected, location_restrictions: allLocations.slice(0, 20) });
  }
  return [...jobs.values()];
}
