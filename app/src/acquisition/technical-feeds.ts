import { AppError, array, object, safeUrl, text } from "../contracts";
import { guardPosting } from "../services/posting-guard";
import type { SourceJob } from "./adapters";
import { boardSalary } from "./board-salary";

function iso(value: unknown, epochUnit = 1): string | null {
  const time = typeof value === "number" ? value * epochUnit : typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isFinite(new Date(time).getTime()) ? new Date(time).toISOString() : null;
}

function body(value: unknown) {
  if (typeof value !== "string") return "";
  return guardPosting(value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#(?:39|x27);/gi, "'")).cleanedText;
}

export function companyJobs(provider: "Greenhouse" | "Lever", company: string, payload: unknown): SourceJob[] {
  const greenhouse = provider === "Greenhouse";
  return array(greenhouse ? object(payload).jobs : payload, 10000).map(value => {
    const row = object(value), category = object(row.categories ?? {});
    const title = text(greenhouse ? row.title : row.text, "title", false, 500);
    const url = safeUrl(greenhouse ? row.absolute_url : row.hostedUrl)!;
    const lists = array(row.lists ?? []).map(item => body(object(item).content));
    const description = greenhouse ? body(row.content) : [row.descriptionPlain, ...lists, row.additionalPlain].filter(Boolean).join("\n\n");
    const location = text(greenhouse ? object(row.location ?? {}).name : category.location, "location", true) || null;
    const sourceId = typeof row.id === "number" && Number.isSafeInteger(row.id) ? String(row.id) : text(row.id, "source id");
    return { source_id: sourceId, title, company, url, apply_url: greenhouse ? url : safeUrl(row.applyUrl, true),
      text: description || title, location, salary: boardSalary(row.salaryRange ?? row.salary, [description, row.salaryDescriptionPlain].filter(Boolean).join("\n")), posted_at: iso(greenhouse ? row.first_published : row.createdAt),
      expires_at: iso(row.application_deadline), language: /\b(requisitos|responsabilidades|desarrollador[a]?)\b/i.test(title + " " + description) ? "es" : "en",
      work_mode: row.workplaceType === "remote" || row.workplaceType === "hybrid" || row.workplaceType === "onsite" ? row.workplaceType : undefined,
      raw: row };
  });
}

export function himalayasJobs(value: unknown): SourceJob[] {
  return array(object(value).jobs).map(item => {
    const r = object(item), url = safeUrl(r.guid)!;
    if (new URL(url).origin !== "https://himalayas.app") throw new AppError("INVALID_SOURCE_LINK");
    const title = text(r.title, "title"), countries = array(r.locationRestrictions ?? []).map(v => text(v, "country"));
    const expiry = iso(r.expiryDate, 1000);
    if (r.expiryDate != null && !expiry) throw new AppError("INVALID_DATE");
    const salary = [r.minSalary, r.maxSalary].filter(v => typeof v === "number").join("–");
    return { source_id: url, title, company: text(r.companyName, "company"), url, apply_url: safeUrl(r.applicationLink),
      text: body(r.description ?? r.excerpt) || title, posted_at: iso(r.pubDate, 1000), expires_at: expiry,
      location: countries.length > 8 ? countries.slice(0, 8).join(", ") + ` (+${countries.length - 8})` : countries.join(", ") || "Worldwide",
      location_restrictions: countries, timezone_restrictions: array(r.timezoneRestrictions ?? []).map(String),
      salary: salary ? [r.currency, salary, r.salaryPeriod].filter(Boolean).join(" ") : null, work_mode: "remote",
      language: /\b(requisitos|responsabilidades)\b/i.test(String(r.description)) ? "es" : "en", raw: r };
  });
}

export function latestHiringThread(payload: unknown) {
  const thread = array(object(payload).hits).map(object).find(row => row.author === "whoishiring" && /^Ask HN: Who is hiring\? \([A-Za-z]+ \d{4}\)$/i.test(String(row.title)));
  if (!thread || !/^\d+$/.test(String(thread.objectID))) throw new AppError("HIRING_THREAD_UNAVAILABLE");
  return String(thread.objectID);
}

export function ycJobs(value: unknown): SourceJob[] {
  return array(object(value).hits).map(item => {
    const r = object(item), id = text(r.objectID, "story ID"), title = text(r.title, "title");
    if (!/^\d+$/.test(id)) throw new AppError("INVALID_SOURCE_ID");
    const discussion = `https://news.ycombinator.com/item?id=${id}`, url = safeUrl(r.url, true) || discussion;
    const marker = title.search(/\(YC\b/i);
    const company = marker > 0 && /\s/.test(title.charAt(marker - 1)) ? title.slice(0, marker).trimEnd() : null;
    return { source_id: id, title, company, url, apply_url: null, text: body(r.story_text) || title,
      location: null, salary: null, posted_at: iso(r.created_at), language: "en", raw: r };
  });
}
