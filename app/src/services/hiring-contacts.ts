import type { Observation } from "../domain/jobs";
import type { SourceImportPreview } from "./source-imports";
import type { Workspace } from "./workspace";

export type HiringContact = {
  address: string; type: "published_for_vacancy"; excerpt: string; observation_id: string;
  source_url: string | null; source: string; observed_at: string;
};
export type HiringContactResult = {
  status: "published" | "form_required" | "not_found";
  contact: HiringContact | null; official_url: string | null;
};

const emailPattern = /(?<![a-z\d.!#$%&'*+/=?^_`{|}~-])[a-z\d.!#$%&'*+/=?^_`{|}~-]+@[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)+/gi;
const hiring = /\b(?:apply|application|applying|recruit(?:ing|ment|er)|hiring|talent acquisition|careers|cv|r[eé]sum[eé]|postula(?:r|te|ci[oó]n)?|candidatura|reclutamiento|selecci[oó]n|hoja de vida|curr[ií]cul[ou]m?)\b/i;
const unrelated = /\b(?:privacy|privacidad|gdpr|data protection|datos personales|sales inquiries|ventas|customer support|soporte|(?:application|hiring|recruiting) (?:questions|inquiries)|preguntas (?:de|sobre) (?:la )?(?:postulaci[oó]n|selecci[oó]n)|n[oó] (?:env[ií]es|aceptamos)|do not (?:send|email)|no applications|not (?:accept|accepted))\b/i;
const unrelatedAddress = /^(?:privacy|privacidad|dpo|soporte|support|sales|ventas|legal|security|abuse|billing|noreply|no-reply)(?:[._+-]|@)/i;
const requiredForm = /(?:must (?:be submitted|apply|use)|only (?:accept|through|via)|(?:through|via) (?:this|the|our) (?:online )?(?:application )?(?:form|portal) only|(?:only|exclusively) (?:online|via|through)|(?:solo|solamente|únicamente|exclusivamente|debes?) (?:se aceptan |puedes? )?(?:postula\w*|enviar|usar|a trav[eé]s|por))/i;
const formChannel = /\b(?:form(?:ulario)?|portal|online application|apply button|bot[oó]n (?:de )?postular)\b/i;
const emailRejection = /no (?:aceptamos|se aceptan) (?:solicitudes|postulaciones|candidaturas) por correo|no applications by email|applications (?:via|by) email (?:will not be accepted|are not accepted)/i;
const directsToForm = /\b(?:apply(?: online)?|submit (?:your|an) application|postula(?:r|te)?|presenta tu candidatura|env[ií]a tu postulaci[oó]n)\s+(?:using|with|via|through|by|por|con|en|usando|a trav[eé]s de)\b/i;

function decodeEntities(value: string) {
  return value.replace(/&(?:#(\d{1,7})|#x([a-f\d]{1,6})|(amp|commat|nbsp|quot|apos|lt|gt));/gi, (encoded, decimal, hex, name) => {
    if (name) return ({ amp: "&", commat: "@", nbsp: " ", quot: '"', apos: "'", lt: "<", gt: ">" } as Record<string, string>)[String(name).toLowerCase()] ?? encoded;
    const point = decimal ? Number(decimal) : Number.parseInt(hex, 16);
    return point <= 0x10ffff ? String.fromCodePoint(point) : encoded;
  });
}

function mailto(href: string): string | null {
  try {
    const address = decodeURIComponent(decodeEntities(href).slice(7).split("?")[0] ?? "");
    return [...address.matchAll(emailPattern)][0]?.[0] === address ? address : null;
  } catch { return null; }
}

function htmlText(html: string) {
  // Parse HTML as data. The output is text, including the address on a
  // mailto link whose visible label may say only "recruiting team".
  const visible = new HTMLRewriter().on("script, style, template, noscript, head, [hidden], [aria-hidden=true]", { element(node) { node.remove(); } })
    .on("[style]", { element(node) { if (/(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(node.getAttribute("style") ?? "")) node.remove(); } })
    .transform(html);
  const chunks: string[] = [];
  new HTMLRewriter()
    .on("br, p, div, li, tr, h1, h2, h3, section, article", { element(node) {
      chunks.push("\n");
      if (node.canHaveContent) node.onEndTag(() => { chunks.push("\n"); });
    } })
    .on("a[href]", { element(node) {
      const href = node.getAttribute("href")?.trim();
      const address = href && /^mailto:/i.test(href) ? mailto(href) : null;
      if (address) node.onEndTag(() => { chunks.push(` (${address})`); });
    } })
    .onDocument({ text(node) { chunks.push(node.text); } }).transform(visible);
  return decodeEntities(chunks.join(""));
}

function postingText(observation: Observation): { content: string; ashbyHosted: boolean; sourceUrl: string | null } {
  const raw = observation.raw as { raw_source?: { descriptionHtml?: unknown }; source_import?: SourceImportPreview; legacy?: { description?: unknown } } | null;
  const imported = raw?.source_import;
  const file = imported?.format === "html" || imported?.format === "text" || imported?.format === "eml" ? imported.content : null;
  const ashbyHtml = observation.publication_basis === "latest" && typeof raw?.raw_source?.descriptionHtml === "string" ? raw.raw_source.descriptionHtml : "";
  const ashbyHosted = observation.source === "ashby" && observation.publication_basis === "latest";
  const sourceUrl = observation.source_url ?? observation.url;
  // Remove mail headers before reading the body, including folded fields.
  const body = imported?.format === "eml" && file ? file.split(/\r?\n\r?\n/).slice(1).join("\n\n").replace(/=\r?\n/g, "").replace(/=3D/gi, "=").replace(/=40/gi, "@") : file;
  const legacy = typeof raw?.legacy?.description === "string" ? raw.legacy.description : null;
  const content = body ?? legacy ?? observation.text;
  const plain = /<[a-z!/][^>]*>/i.test(content) ? htmlText(content) : content;
  return { content: ashbyHtml ? `${htmlText(ashbyHtml)}\n${plain}` : plain, ashbyHosted, sourceUrl };
}

function belongsToSource(address: string, sourceUrl: string | null, ashbyHosted: boolean) {
  const domain = address.split("@")[1]!.toLowerCase();
  if (ashbyHosted) return !/^(?:gmail\.com|outlook\.com|hotmail\.com|yahoo\.com|proton\.me|protonmail\.com|icloud\.com)$/.test(domain);
  if (!sourceUrl) return true; // A pasted posting may have no link; the excerpt is still required.
  const host = new URL(sourceUrl).hostname.replace(/^www\./, "");
  return host === domain || host.endsWith(`.${domain}`);
}

export function hiringContact(workspace: Workspace, vacancyId: string): HiringContactResult {
  const job = workspace.job(vacancyId);
  const current = workspace.observations(job.id).filter(observation => workspace.job(observation.vacancy_id).observation_id === observation.id);
  current.sort((a, b) => Number(b.id === job.observation_id) - Number(a.id === job.observation_id));
  const fallback = job.apply_url ?? job.url ?? null;
  let contact: HiringContact | null = null;
  for (const observation of current) {
    const { content, ashbyHosted, sourceUrl } = postingText(observation);
    const clauses = content.split(/\r?\n|(?<=[.!?;])\s+/).map(line => line.trim().replace(/[\t ]+/g, " ")).filter(Boolean);
    if (clauses.some(line => emailRejection.test(line) || (formChannel.test(line) && (requiredForm.test(line) || directsToForm.test(line))))) {
      return { status: "form_required", contact: null, official_url: observation.apply_url ?? sourceUrl ?? fallback };
    }
    if (contact) continue;
    for (const line of clauses) {
      if (!hiring.test(line) || unrelated.test(line) || /^(?:from|to|reply-to|sender|date|subject|de|para|asunto):\s/i.test(line)) continue;
      const address = [...line.matchAll(emailPattern)].map(match => match[0]).find(address => !unrelatedAddress.test(address) && belongsToSource(address, sourceUrl, ashbyHosted));
      if (!address) continue;
      const at = line.indexOf(address), start = Math.max(0, at - 270), end = Math.min(line.length, at + address.length + 140);
      contact = { address, type: "published_for_vacancy", excerpt: `${start ? "…" : ""}${line.slice(start, end)}${end < line.length ? "…" : ""}`,
        observation_id: observation.id, source_url: sourceUrl, source: observation.source, observed_at: observation.fetched_at ?? observation.captured_at };
      break;
    }
  }
  return { status: contact ? "published" : "not_found", contact, official_url: fallback };
}
