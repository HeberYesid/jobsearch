import { AppError, array, object, safeUrl, text } from "../contracts";
import type { Job } from "../domain/jobs";
import { calendarDay, zonedInstant } from "../services/recency";
import { guardPosting } from "../services/posting-guard";
import type { SourceJob } from "./adapters";
import { boardSalary } from "./board-salary";

const boardSlug = /^[a-z\d][a-z\d_-]{0,99}$/i;
const postingId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const host = "jobs.ashbyhq.com";

function ashbyUrl(value: unknown): URL {
  const url = new URL(safeUrl(value)!);
  if (url.origin !== `https://${host}`) throw new AppError("INVALID_ASHBY_URL", "Usa un enlace público de jobs.ashbyhq.com.");
  return url;
}

export function parseAshbyBoard(value: unknown) {
  const url = ashbyUrl(value), slug = url.pathname.replace(/^\/|\/$/g, "");
  if (!boardSlug.test(slug) || url.search || url.hash) throw new AppError("INVALID_ASHBY_BOARD", "Usa el enlace del tablero: https://jobs.ashbyhq.com/empresa.");
  return { slug, url: url.href.replace(/\/$/, "") };
}

type AshbyJob = SourceJob & {
  work_mode: Job["work_mode"];
  colombia_eligibility: NonNullable<Job["colombia_eligibility"]>;
  publication_basis: "latest";
};

const colombia = /\b(?:colombia|colômbia)\b/i;
const broaderRegion = /\b(?:latam|latin america|am[eé]rica latina|latinoam[eé]rica|worldwide|global remote|anywhere in the world)\b/i;
const outsideColombia = /\b(?:u\.?s\.?a?|united states|estados unidos|canada|m[eé]xico|brazil|brasil|argentina|chile|per[uú]|india|uk|united kingdom|spain|espa[ñn]a|emea|europe|europa|apac)(?=$|[\s.),;/-])/i;
const includesColombia = (scope: string) => colombia.test(scope) || (broaderRegion.test(scope) && !outsideColombia.test(scope));

export function colombiaEligibility(locations: string[], description: string, mode: Job["work_mode"]): AshbyJob["colombia_eligibility"] {
  if (/(?:except|excluding|excluye|excepto|no (?:in|en)|not (?:based in|available in|eligible in|hiring in)|no (?:contratamos|disponible) en)\s+colombia\b/i.test(description)) return "incompatible";
  const restriction = description.split(/\r?\n|(?<=[!?;]|\.(?<!\bU\.S\.))\s+/).filter(line => /\b(?:must (?:be based|be located|reside|live) in|candidates (?:based|located) in|remote from|remote only|only (?:in|from)|hires? in|hiring in|residir en|contrata(?:mos)? en|remoto desde)\b/i.test(line));
  const scope = restriction.filter(line => includesColombia(line) || outsideColombia.test(line));
  if (scope.some(line => outsideColombia.test(line) && !includesColombia(line))) return "incompatible";
  if (mode === "onsite" || mode === "hybrid") {
    if (mode === "hybrid") return "incompatible";
    if (locations.some(location => /\bc[uú]cuta\b/i.test(location))) return "compatible";
    return locations.some(location => /\b(?:bogot[aá]|medell[ií]n|cali)(?=$|[\s.),;/-])/i.test(location) || outsideColombia.test(location)) ? "incompatible" : "unknown";
  }
  if (mode === "remote" && (scope.some(includesColombia) || locations.some(includesColombia))) return "compatible";
  if (locations.some(location => outsideColombia.test(location)) && !locations.some(includesColombia)) return "incompatible";
  return "unknown";
}

export function ashbyJobs(slug: string, value: unknown): AshbyJob[] {
  const root = object(value);
  if (root.apiVersion !== "1" || root.nextPage || root.nextCursor || root.hasMore || root.partial === true) throw new AppError("ASHBY_INCOMPLETE_RESPONSE");
  const rows = array(root.jobs, 2_000).map(object), seen = new Set<string>();
  const jobs: AshbyJob[] = [];
  for (const row of rows) {
    if (row.isListed === false) continue;
    if (row.isListed !== true) throw new AppError("ASHBY_INCOMPLETE_RESPONSE");
    const url = ashbyUrl(row.jobUrl), apply = ashbyUrl(row.applyUrl);
    const [, board, token, extra] = url.pathname.replace(/\/$/, "").split("/");
    if (!board || !boardSlug.test(board) || !token || !postingId.test(token) || extra !== undefined ||
        !apply.pathname.toLowerCase().startsWith(`/${board.toLowerCase()}/${token.toLowerCase()}/`)) throw new AppError("INVALID_ASHBY_POSTING_LINK");
    const source_id = `${slug.toLowerCase()}:${token.toLowerCase()}`;
    if (seen.has(source_id)) throw new AppError("ASHBY_DUPLICATE_POSTING");
    seen.add(source_id);
    const title = text(row.title, "title", false, 500);
    const descriptionHtml = text(row.descriptionHtml, "descriptionHtml", true, 300_000);
    const description = text(row.descriptionPlain, "descriptionPlain", true) || guardPosting(descriptionHtml).cleanedText.slice(0, 100_000) || title;
    const location = text(row.location, "location", true, 1000) || null;
    const country = (address: unknown) => address ? text(object(address).addressCountry, "country", true, 300) : "";
    const secondary = array(row.secondaryLocations ?? [], 20).map(value => {
      const entry = object(value);
      return [text(entry.location, "secondary location", true, 300), country(entry.address)].filter(Boolean).join(", ");
    });
    const locations = [location, row.address ? country(object(row.address).postalAddress) : "", ...secondary.sort((a, b) => a.localeCompare(b))].filter((item): item is string => !!item);
    const work_mode = row.workplaceType === "Remote" ? "remote" : row.workplaceType === "Hybrid" ? "hybrid" : row.workplaceType === "OnSite" ? "onsite" : undefined;
    const posted_at = typeof row.publishedAt === "string" && (Number.isFinite(zonedInstant(row.publishedAt)) || calendarDay(row.publishedAt)) ? row.publishedAt : null;
    jobs.push({ source_id, title, company: null, url: url.href, apply_url: apply.href, text: description, location, salary: boardSalary(undefined, description), posted_at,
      publication_basis: "latest", work_mode, colombia_eligibility: colombiaEligibility(locations, description, work_mode),
      location_restrictions: [...new Set(locations)].slice(0, 20).map(location => location.slice(0, 300)),
      language: /\b(responsabilidades|requisitos|postula|postular|ubicaci[oó]n)\b/i.test(description) ? "es" : "en",
      raw: { descriptionHtml, employmentType: row.employmentType ?? null, workplaceType: row.workplaceType ?? null, isRemote: row.isRemote ?? null, title, locations, publishedAt: row.publishedAt ?? null } });
  }
  return jobs;
}
