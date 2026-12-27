import { eligible, type Contact, type Language, type Profile } from "./profile";

export type Answer = {
  id: string;
  version: number;
  language: Language;
  question: string;
  claim: string;
  wording: string;
  approvedAt: string;
  disabled?: boolean;
};

export function approveAnswer(history: Answer[], profile: Profile, language: Language, question: string, claim: string, id?: string): Answer {
  const wording = eligible(profile, language).usable.find(item => item.id === claim)?.variants[language];
  if (!wording || !question.trim() || question.trim().length > 300) throw new Error("Selecciona una afirmación vigente y escribe una pregunta de hasta 300 caracteres.");
  const previous = id ? history.findLast(item => item.id === id) : undefined;
  if (id && previous?.language !== language) throw new Error("Cada idioma tiene su propio historial de versiones.");
  return { id: id ?? crypto.randomUUID(), version: (previous?.version ?? 0) + 1, language, question: question.trim(), claim, wording, approvedAt: new Date().toISOString() };
}

export function currentAnswers(history: Answer[], profile: Profile, language: Language) {
  const latest = new Map(history.map(answer => [answer.id, answer]));
  const wording = new Map(eligible(profile, language).usable.map(claim => [claim.id, claim.variants[language]]));
  return [...latest.values()].filter(answer => !answer.disabled && answer.language === language && wording.get(answer.claim) === answer.wording);
}
export function approvedContact(contact: Contact | null) {
  if (!contact?.approved_at) return {};
  const fields: Record<string, string> = {};
  for (const key of ["name", "email", "phone"] as const) {
    if (contact[key]) fields[key] = contact[key];
  }
  for (const [key, pattern] of [
    ["linkedin", /^https:\/\/(?:www\.)?linkedin\.com\/in\/[\w%.-]+\/?$/i],
    ["github", /^https:\/\/(?:www\.)?github\.com\/[\w-]+\/?$/i],
  ] as const) {
    const links = [...new Set(contact.links.filter(link => pattern.test(link)))];
    if (links.length === 1) fields[key] = links[0]!;
  }
  return fields;
}
