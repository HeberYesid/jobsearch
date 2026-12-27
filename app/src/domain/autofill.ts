import { eligible, type Language, type Profile } from "./profile";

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
