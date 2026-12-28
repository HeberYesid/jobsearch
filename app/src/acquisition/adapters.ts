import { AppError, array, object, safeUrl, text } from "../contracts";
import { toDetail, type RemotiveJob } from "../../../.opencode/skills/remotive-search/cli/src/helpers";
import { normalizeJob, type RemoteOkRawJob } from "../../../.opencode/skills/remoteok-search/cli/src/helpers";
import { ashbyJobs } from "./ashby";
import { companyJobs, himalayasJobs, ycJobs } from "./technical-feeds";
import { guardPosting } from "../services/posting-guard";
import { getOnBoardJobs } from "./getonboard";
import { sources, type SourceId } from "./registry";

export type SourceJob = {
  source_id: string;
  title: string;
  company: string | null;
  url: string;
  apply_url: string | null;
  text: string;
  location: string | null;
  salary: string | null;
  posted_at: string | null;
  language: "es" | "en";
  raw: unknown;
  source_url?: string;
  canonical_url?: string;
  discovery_url?: string;
  source_snapshot_id?: string;
  captured_at?: string;
  expires_at?: string | null;
  location_restrictions?: string[];
  timezone_restrictions?: string[];
  attribution?: string;
  requisition_id?: string;
  work_mode?: "remote" | "hybrid" | "onsite";
  colombia_eligibility?: "compatible" | "incompatible" | "unknown";
};

const decodeXml = (value: string) => value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const stripMarkup = (value: string) => decodeXml(value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

export type FeedRecord = { id: string; title: string; description: string; url: string; posted_at: string | null; region: string | null; raw: string };

/** Small, bounded RSS/Atom reader. It rejects DTD/entity expansion before reading tags. */
export function parseFeed(xml: string, maxBytes = 8_000_000, maxDepth = 32): FeedRecord[] {
  if (Buffer.byteLength(xml, "utf8") > maxBytes) throw new AppError("SOURCE_PAYLOAD_TOO_LARGE");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || /&(?!(?:amp|lt|gt|quot|apos);|#\d+;|#x[0-9a-f]+;)/i.test(xml)) throw new AppError("UNSAFE_XML");
  const withoutComments = xml.replace(/<!--[\s\S]*?-->/g, "");
  let depth = 0;
  for (const token of withoutComments.match(/<\/?[A-Za-z_][^>]*>/g) ?? []) {
    if (/^<\//.test(token)) depth = Math.max(0, depth - 1);
    else if (!/\/\s*>$/.test(token)) { depth++; if (depth > maxDepth) throw new AppError("XML_DEPTH_LIMIT"); }
  }
  const blocks = [...withoutComments.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)];
  return blocks.map((match, index) => {
    const body = match[2] ?? "";
    const read = (name: string) => { const found = body.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}\\s*>`, "i")); return found?.[1] ? stripMarkup(found[1]) : ""; };
    const linkTags = [...body.matchAll(/<link\b([^>]*)\/?\s*>/gi)].map(m => m[1] ?? "");
    const linkTag = linkTags.find(attrs => /\brel\s*=\s*["']alternate["']/i.test(attrs)) ?? linkTags[0] ?? "";
    const href = linkTag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1] ?? "";
    const url = safeUrl(href || read("link"));
    if (!url) throw new AppError("INVALID_SOURCE_LINK");
    const title = read("title"); if (!title) throw new AppError("MALFORMED_SOURCE_RECORD");
    const description = read("description") || read("summary") || read("content");
    const postedRaw = read("pubDate") || read("published") || read("updated");
    const posted_at = postedRaw && Number.isFinite(Date.parse(postedRaw)) ? new Date(postedRaw).toISOString() : null;
    const id = read("guid") || read("id") || url || `feed-${index + 1}`;
    return { id, title, description, url, posted_at, region: read("region") || read("job:region") || null, raw: match[0] };
  });
}

function generic(source: SourceId, value: unknown): SourceJob[] {
  const root = Array.isArray(value) ? value : object(value);
  let rows: unknown[];
  if (Array.isArray(root)) rows = root;
  else {
    const record = root;
    rows = Array.isArray(record.jobs) ? record.jobs : Array.isArray(record.data) ? record.data : (record.data && typeof record.data === "object" && Array.isArray((record.data as Record<string, unknown>).jobs) ? (record.data as Record<string, unknown>).jobs as unknown[] : Array.isArray(record.results) ? record.results : []);
  }
  if (!rows.length && source !== "hackernews") throw new AppError("MALFORMED_SOURCE_RECORD");
  return rows.slice(0, 10_000).map((value, index) => {
    const r = object(value);
    const title = text(r.title ?? r.position ?? r.name ?? r.job_title, "source title");
    const rawUrl = r.url ?? r.link ?? r.job_url ?? r.jobUrl ?? r.application_url ?? r.applicationLink ?? r.apply_url;
    const url = safeUrl(rawUrl); if (!url) throw new AppError("INVALID_SOURCE_LINK");
    const description = text(r.description ?? r.summary ?? r.text ?? r.content ?? title, "source description", true) || title;
    const sourceId = r.id ?? r.guid ?? r.slug ?? `record-${index + 1}`;
    return { source_id: String(sourceId), title, company: text(r.company ?? r.company_name ?? r.companyName ?? r.organization, "company", true) || null, url,
      apply_url: safeUrl(r.apply_url ?? r.application_url ?? r.applicationLink, true), text: description, location: text(r.location ?? r.candidate_required_location ?? r.locationRestrictions, "location", true) || null,
      salary: text(r.salary ?? r.salary_range, "salary", true) || null, posted_at: text(r.posted_at ?? r.date ?? r.publication_date, "posted_at", true) || null,
      requisition_id: text(r.requisition_id ?? r.job_id ?? r.req_id, "requisition_id", true) || undefined,
      language: "en", raw: r, source_url: url, canonical_url: url };
  });
}

function applicationLink(text: string) {
  const url = /\bapply(?: here| at)?\s*(?:[:-]\s*)?(https?:\/\/[^\s<>'"]+)/i.exec(text)?.[1];
  if (!url) return undefined;
  let end = url.length;
  while (end > 0 && "),.;".includes(url[end - 1]!)) end--;
  return url.slice(0, end);
}

function hackerNews(value: unknown): SourceJob[] {
  const rows = Array.isArray(value) ? value : object(value).comments;
  if (!Array.isArray(rows)) throw new AppError("MALFORMED_SOURCE_RECORD");
  return rows.slice(0, 10_000).map((value, index) => {
    const r = object(value), sourceId = String(r.id ?? r.comment_id ?? `comment-${index + 1}`);
    const rawText = typeof r.text === "string" ? guardPosting(r.text.replace(/&#x2F;/gi, "/").replace(/&#x27;/gi, "'")).cleanedText : typeof r.description === "string" ? stripMarkup(r.description) : "";
    if (!rawText) throw new AppError("MALFORMED_SOURCE_RECORD");
    const external = applicationLink(rawText);
    const commentUrl = `https://news.ycombinator.com/item?id=${encodeURIComponent(sourceId)}`;
    const firstLine = rawText.split(/\n/).map(s => s.trim()).find(Boolean) ?? "Who Is Hiring comment";
    const title = firstLine.length > 160 ? firstLine.slice(0, 157) + "..." : firstLine;
    return { source_id: sourceId, title, company: null, url: commentUrl, apply_url: external ? safeUrl(external, true) : null,
      text: rawText, location: null, salary: null, posted_at: typeof r.time === "number" ? new Date(r.time * 1000).toISOString() : null,
      language: "en", raw: r, source_url: commentUrl, canonical_url: commentUrl };
  });
}

export function normalize(source: SourceId, value: unknown): SourceJob[] {
  if (source === "getonboard") return getOnBoardJobs(value);
  const policy = sources[source];
  if (typeof value === "string" && (policy.format === "rss" || value.trimStart().startsWith("<"))) {
    return parseFeed(value, policy.max_payload_bytes, policy.max_xml_depth).map(record => ({ source_id: record.id, title: record.title, company: null,
      url: record.url, apply_url: null, text: record.description || record.title, location: record.region, salary: null, posted_at: record.posted_at,
      language: "en", raw: record.raw, source_url: record.url, canonical_url: record.url }));
  }
  if ("provider" in policy) {
    if (policy.provider === "Ashby") return ashbyJobs(policy.slug, value).map(job => ({ ...job, company: policy.company }));
    return companyJobs(policy.provider, policy.company, value);
  }
  if (source === "himalayas") return himalayasJobs(value);
  if (source === "yc_startup") return ycJobs(value);
  if (source === "remoteok") return array(value, 10_000).filter((entry, index) => {
    const r = object(entry); if (index === 0 && ("legal" in r || "legal_notice" in r)) return false;
    if (!("position" in r)) throw new AppError("MALFORMED_SOURCE_RECORD"); return true;
  }).map(value => {
    const r = object(value); text(r.position, "position"); text(r.id, "source id"); if (r.description !== undefined && r.description !== null) text(r.description, "description", true);
    const normalized = normalizeJob(r as unknown as RemoteOkRawJob), url = safeUrl(r.url || `https://remoteok.com/remote-jobs/${text(r.slug, "slug")}`)!;
    if (new URL(url).hostname !== "remoteok.com") throw new AppError("INVALID_SOURCE_LINK");
    return { source_id: String(r.id), title: normalized.title, company: normalized.company || null, url, apply_url: safeUrl(r.apply_url, true), text: normalized.description ?? normalized.title,
      location: normalized.location || null, salary: r.salary_min || r.salary_max ? `Source range: ${String(r.salary_min ?? "?")} - ${String(r.salary_max ?? "?")}; currency/period unconfirmed` : null,
      posted_at: normalized.date || null, language: "en", raw: r, source_url: url, canonical_url: url };
  });
  if (source === "remotive") return array(object(value).jobs, 10_000).map(value => {
    const r = object(value); text(r.title, "source title"); text(r.description, "source description");
    const sourceId = typeof r.id === "number" && Number.isFinite(r.id) ? String(r.id) : text(r.id, "source id"), url = safeUrl(r.url)!;
    if (new URL(url).hostname !== "remotive.com") throw new AppError("INVALID_SOURCE_LINK");
    const normalized = toDetail(r as unknown as RemotiveJob);
    return { source_id: sourceId, title: normalized.title, company: normalized.company, url, apply_url: null, text: normalized.description ?? "", location: normalized.location,
      salary: normalized.salary, posted_at: normalized.date, language: "en", raw: r, source_url: url, canonical_url: url };
  });
  if (source === "hackernews") return hackerNews(value);
  return generic(source, value);
}
