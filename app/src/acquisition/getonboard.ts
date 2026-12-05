import { SaxesParser } from "saxes";
import { AppError, safeUrl, text } from "../contracts";
import { guardPosting } from "../services/posting-guard";
import { sources } from "./registry";
import type { SourceJob } from "./adapters";

function closingTime(value: string | undefined) {
  if (!value) return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) throw new AppError("INVALID_DATE");
  const day = `${match[3]}-${match[2]}-${match[1]}`;
  const start = Date.parse(day + "T00:00:00Z");
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== day) throw new AppError("INVALID_DATE");
  // The feed publishes a calendar day. Keep the whole day in the workspace's Bogotá time zone.
  return new Date(Date.parse(day + "T23:59:59.999-05:00")).toISOString();
}

function toJob(row: Record<string, string>): SourceJob {
  const url = new URL(safeUrl(row.url)!);
  if (url.origin !== "https://www.getonbrd.com" || !url.pathname.startsWith("/jobs/")) throw new AppError("INVALID_SOURCE_LINK");
  const title = text(row.title, "title", false, 500);
  const description = guardPosting([row.content, row.description].filter(Boolean).join("\n\n")).cleanedText;
  const published = row.date?.replace(" ", "T").replace(/ UTC$/, "Z");
  const location = [...new Set([row.city, row.region, row.country].filter(Boolean))].join(", ");
  return {
    source_id: text(row.id || row.referencenumber, "id"), title, company: row.company || null,
    url: url.href, apply_url: url.href, source_url: url.href, canonical_url: url.href,
    text: description || title, location: location || null, salary: row.salary || null,
    posted_at: published && Number.isFinite(Date.parse(published)) ? new Date(published).toISOString() : null,
    expires_at: closingTime(row.expire),
    language: /\b(?:para|experiencia|requisitos|conocimientos|equipo|trabajo|desarrollo)\b/i.test(description) ? "es" : "en",
    raw: row,
  };
}

/** Public XML inventory, one <source> with a flat list of <job> elements. */
export function getOnBoardJobs(payload: unknown): SourceJob[] {
  if (typeof payload !== "string") throw new AppError("MALFORMED_SOURCE_RECORD");
  if (Buffer.byteLength(payload) > sources.getonboard.max_payload_bytes) throw new AppError("SOURCE_PAYLOAD_TOO_LARGE");
  const jobs: SourceJob[] = [];
  const path: string[] = [];
  const parser = new SaxesParser();
  let row: Record<string, string> | null = null;
  let value = "";
  let publisher = "";
  parser.on("doctype", () => { throw new AppError("UNSAFE_XML"); });
  parser.on("error", () => { throw new AppError("MALFORMED_SOURCE_RECORD"); });
  parser.on("opentag", tag => {
    path.push(tag.name);
    if (path.length > sources.getonboard.max_xml_depth) throw new AppError("XML_DEPTH_LIMIT");
    if (path.length === 1 && tag.name !== "source") throw new AppError("MALFORMED_SOURCE_RECORD");
    if (path.length === 2 && tag.name === "job") row = Object.create(null);
    if (path.length <= 3) value = "";
  });
  const append = (chunk: string) => { value += chunk; };
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", tag => {
    if (row && path.length === 3) row[tag.name] = value.trim();
    if (path.length === 2 && tag.name === "publisher") publisher = value.trim();
    if (path.length === 2 && tag.name === "job" && row) {
      jobs.push(toJob(row));
      row = null;
    }
    path.pop();
  });
  parser.write(payload).close();
  if (publisher !== "Get on Board") throw new AppError("MALFORMED_SOURCE_RECORD");
  return jobs;
}
