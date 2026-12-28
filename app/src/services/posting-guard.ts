import { hash } from "../contracts";

/** A small, deterministic boundary for treating posting text as untrusted input. */
export type PostingGuardResult = {
  cleanedText: string;
  guard: "clean" | "suspicious" | "unparseable";
  warnings: string[];
  instructionLines: string[];
  links: string[];
  rawHash: string;
};

const INVISIBLE = /[\p{Cc}\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/gu;
const INSTRUCTION = /\b(ignore|disregard|override|system message|developer message|previous instructions|prompt injection|do not follow|click here|send .*credentials|reveal .*secret)\b/i;
const URL = /https?:\/\/[^\s)<>]+/gi;

/**
 * Removes executable/hidden markup and invisible Unicode before a posting is
 * considered by ranking. The returned text remains ordinary untrusted data.
 */
export function guardPosting(value: unknown): PostingGuardResult {
  const raw = typeof value === "string" ? value : "";
  if (!raw.trim()) return { cleanedText: "", guard: "unparseable", warnings: ["empty_posting"], instructionLines: [], links: [], rawHash: hash(raw) };
  const text = raw
    .replace(/<!--[\s\S]*?-->/g, "\n")
    .replace(/<\s*(script|style|template|noscript)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, "\n")
    .replace(/<([a-z][^>]*\s(?:hidden|aria-hidden\s*=\s*["']?true|style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden)[^"']*)[^>]*)>[\s\S]*?<\/\s*[a-z][^>]*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p\s*>|<\/div\s*>|<\/li\s*>|<\/h[1-6]\s*>/gi, "\n")
    .replace(/<[^<>]+>/g, " ")
    .replace(/&(?:nbsp|#160);/gi, " ")
    .replace(/&(?:amp);/gi, "&")
    .replace(INVISIBLE, char => {
      const code = char.charCodeAt(0);
      return code === 9 || code === 10 || code === 13 || (code >= 128 && code <= 159) ? char : "";
    })
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const instructionLines = lines.filter(line => INSTRUCTION.test(line));
  const links = [...text.matchAll(URL)].map(match => match[0]).slice(0, 20);
  const warnings: string[] = [];
  if (instructionLines.length) warnings.push("instruction_shaped_content");
  if (links.some(link => /(?:javascript:|data:)/i.test(link))) warnings.push("unsafe_link");
  if (!text) warnings.push("empty_after_cleanup");
  return { cleanedText: text, guard: !text ? "unparseable" : warnings.length ? "suspicious" : "clean", warnings, instructionLines, links, rawHash: hash(raw) };
}

export class PostingGuard {
  inspect(value: unknown) { return guardPosting(value); }
}
