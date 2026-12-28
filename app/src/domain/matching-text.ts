import { foldMarketText as fold } from "../services/market-skills";

export type Priority = "required" | "preferred" | "unclear";

const required = /\b(?:required|mandatory|minimum|at least|must|obligatori[oa]s?|indispensable|minim[oa]s?|al menos|debes?|excluyente|se requieren?|se solicita[n]?|se exige[n]?)\b/;
const preferred = /\b(?:preferred|desirable|nice[ -]to[ -]have|bonus|a plus|deseables?|idealmente|valoramos|plus)\b/;
const heading = /^(?:requisitos(?: (?:obligatorios|deseables))?|requirements|(?:preferred |minimum |basic )?qualifications|nice[ -]to[ -]have|responsibilities|benefits|responsabilidades|beneficios)\s*(?::|$)/;
const nonRequirements = /^(?:responsibilities|benefits|responsabilidades|beneficios)/;
const quantifiedExperience = /^(?:(?:at least|minimum(?: of)?|al menos|minimo(?: de)?)\s+)?\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+)?\s*(?:\+\s*)?(?:years?|anos)\b/;
const negated = /\b(?:not (?:required|mandatory|necessary|needed)|no (?:es )?(?:necesari[oa]|obligatori[oa]|requerid[oa])|no se requiere[n]?|no\b.*?\brequired|sin experiencia|without experience)\b/;
const contrast = /(?:,\s*|(?<!\s)\s+)(?:pero|sino(?: que)?|but|however|aunque)\s+/iu;
const requirementBoundary = /,\s*(?=(?:preferred|desirable|deseables?|requisitos?|required)\s*:)|(?<!\s)\s+(?:and|y)\s+(?=(?:(?:at least|minimum(?: of)?|al menos|minimo(?: de)?)\s+)?\d+(?:[.,]\d*)?\+?\s*(?:years?|años)\b)/iu;

export function* requirementClauses(text: string) {
  let section: Priority = "unclear";
  let skipSection = false;
  // Periods inside abbreviations and technology names stay with their source clause.
  const boundary = /[\r\n;]+|[!?](?=\s|$)|(?<!\b(?:[\p{L}]{1,2}|\d{1,2}))\.(?=\s|$)/gu;
  let cursor = 0;
  const sentences = [...text.matchAll(boundary), { index: text.length, 0: "" }];
  for (const end of sentences) {
    const sentence = text.slice(cursor, end.index);
    const offset = cursor;
    cursor = end.index + end[0].length;
    let inner = 0;
    for (const raw of sentence.split(new RegExp(contrast.source + "|" + requirementBoundary.source, "iu"))) {
      const index = sentence.indexOf(raw, inner);
      inner = index + raw.length;
      const prefix = /^\s*(?:(?:[-*•#]+|\d+[.)])\s*)?/.exec(raw)![0];
      let quote = raw.slice(prefix.length).trimEnd();
      let start = offset + index + prefix.length;
      let value = fold(quote);
      const header = heading.exec(value);
      if (header) {
        skipSection = nonRequirements.test(header[0]);
        section = skipSection ? "unclear" : preferred.test(header[0]) ? "preferred" : "required";
        // Use the original spelling to calculate UTF-16 offsets.
        const colon = quote.indexOf(":");
        if (colon < 0) continue;
        const content = quote.slice(colon + 1).trimStart();
        start += quote.length - content.length;
        quote = content;
        value = fold(quote);
      } else if (/^[\p{L} ]+:$/u.test(value) && !required.test(value) && !preferred.test(value)) {
        section = "unclear";
        skipSection = false;
        continue;
      }
      if (!quote) continue;
      const exclusion = negated.test(value);
      const priority = exclusion ? "unclear" : preferred.test(value) ? "preferred" : required.test(value) ? "required"
        : section === "unclear" && !skipSection && quantifiedExperience.test(value) ? "required" : section;
      yield { quote, start, value, priority, skip: exclusion || skipSection && priority === "unclear" };
    }
  }
}

export function evidenceClauses(wording: string) {
  return [...requirementClauses(wording)].filter(({ value }) =>
    !/\b(?:no|not|never|without|sin|lack|lacking|learning|aprendiendo|interested in|interes en|nunca)\b/.test(value.replace(/\b(?:not only|no solo|sin embargo)\b/g, "")));
}
