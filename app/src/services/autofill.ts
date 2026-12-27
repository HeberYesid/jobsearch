import { AppError, array, choice, hash, identifier, instant, object, safeUrl, text } from "../contracts";
import { approvedContact, approveAnswer, currentAnswers, type Answer } from "../domain/autofill";
import { eligible, type Profile } from "../domain/profile";
import type { Workspace } from "./workspace";
import { Documents } from "./documents";

const bankKind = "autofill_answer";
const minutes = 5 * 60_000;
export const redemptionPath = "/api/autofill/redeem";
export const extensionOrigin = /^chrome-extension:\/\/[a-p]{32}$/;

function activeProfile(w: Workspace) {
  const latest = w.store.list<Profile>("profile").at(-1);
  return latest && w.profile(latest.id);
}

export function bank(w: Workspace): Answer[] {
  return w.store.list<Answer & { answerId: string }>(bankKind).map(({ answerId, ...version }) => ({ ...version, id: answerId }));
}

function append(w: Workspace, answer: Answer) {
  w.store.insert(bankKind, { ...answer, answerId: answer.id, id: `autofill-${answer.id}-${answer.version}` });
}

export function updateBank(w: Workspace, input: Record<string, unknown>) {
  return w.store.atomic(() => {
    const history = bank(w);
    const operation = choice(input.operation, ["approve", "retire", "migrate"]);
    if (operation === "migrate") {
      const known = new Map(history.map(item => [`${item.id}/${item.version}`, item]));
      const latest = new Map(history.map(item => [item.id, item]));
      for (const raw of array(input.entries, 5000)) {
        const item = object(raw);
        if (typeof item.version !== "number" || !Number.isSafeInteger(item.version) || item.version < 1 ||
            (item.disabled !== undefined && item.disabled !== true)) throw new AppError("INVALID_ANSWER_VERSION");
        const answer: Answer = {
          id: identifier(item.id), version: item.version, language: choice(item.language, ["es", "en"]),
          question: text(item.question, "pregunta", false, 300), claim: identifier(item.claim),
          wording: text(item.wording, "respuesta", false, 20_000), approvedAt: instant(item.approvedAt),
          ...(item.disabled ? { disabled: true } : {}),
        };
        const key = `${answer.id}/${answer.version}`;
        const existing = known.get(key);
        if (existing) {
          if (hash(answer) !== hash(existing)) throw new AppError("ANSWER_CONFLICT", "El historial local difiere del servidor.", 409);
          continue;
        }
        const prior = latest.get(answer.id);
        if (answer.version !== (prior?.version ?? 0) + 1 ||
            (prior && prior.language !== answer.language) ||
            (answer.disabled && (!prior || prior.disabled || prior.claim !== answer.claim || prior.wording !== answer.wording || prior.question !== answer.question))) {
          throw new AppError("INVALID_ANSWER_HISTORY", "El historial local contiene versiones incompatibles.");
        }
        append(w, answer);
        known.set(key, answer);
        latest.set(answer.id, answer);
      }
    } else {
      const id = input.id ? identifier(input.id) : undefined;
      if (operation === "retire") {
        const prior = history.findLast(item => item.id === id);
        if (prior && !prior.disabled) append(w, { ...prior, disabled: true, version: prior.version + 1 });
      } else {
        const profile = activeProfile(w);
        if (!profile || profile.id !== input.profileId) throw new AppError("PROFILE_CHANGED", "El perfil cambió. Vuelve a abrir Postulaciones.", 409);
        try {
          append(w, approveAnswer(history, profile, choice(input.language, ["es", "en"]), text(input.question, "pregunta", false, 300), identifier(input.claim), id));
        } catch (error) {
          if (error instanceof AppError) throw error;
          throw new AppError("INVALID_ANSWER", error instanceof Error ? error.message : undefined);
        }
      }
    }
    return bank(w);
  });
}

function packet(w: Workspace, input: Record<string, unknown>) {
  const application = w.application(identifier(input.applicationId));
  const job = w.job(application.vacancy_id);
  const target = new URL(safeUrl(input.target)!).href;
  const profile = activeProfile(w);
  if ((profile?.id ?? null) !== input.profileId || job.observation_id !== input.observationId) {
    throw new AppError("AUTOFILL_SOURCE_CHANGED", "Cambió el perfil o la vacante. Vuelve a cargar las opciones.", 409);
  }
  const contact = approvedContact(w.contact());
  const selected = object(input.contact);
  for (const [key, value] of Object.entries(selected)) {
    if (!Object.hasOwn(contact, key) || contact[key] !== value) throw new AppError("AUTOFILL_SOURCE_CHANGED", "Cambió el contacto aprobado.", 409);
  }
  const active = profile ? currentAnswers(bank(w), profile, job.language) : [];
  const claims = profile ? eligible(profile, job.language).usable : [];
  const documents = new Documents(w);
  const cv = input.cv ? documents.list(application.id).find(item => item.id === input.cv && item.kind === "cv" &&
    item.language === job.language && item.job_observation_id === job.observation_id && !documents.requiresNewDraft(item)) : undefined;
  if (input.cv && !cv) throw new AppError("AUTOFILL_SOURCE_CHANGED", "Cambió la vigencia del CV.", 409);
  const questions = array(input.questions, 100).map(raw => {
    const item = object(raw);
    const question = text(item.question, "pregunta", false, 300).trim();
    if (item.claim) {
      const claim = claims.find(claim => claim.id === item.claim && (claim.context === "academic" || claim.category === "experience"));
      const wording = claim?.variants[job.language];
      if (!claim || !wording || wording !== item.wording) throw new AppError("AUTOFILL_SOURCE_CHANGED", "Cambió la afirmación aprobada.", 409);
      return { question, wording, version: 1, inCv: cv?.blocks.some(block => block.claim_id === claim.id) ?? false };
    }
    const answer = active.find(answer => answer.id === item.id && answer.version === item.version);
    if (!answer) throw new AppError("AUTOFILL_SOURCE_CHANGED", "Cambió el banco de respuestas.", 409);
    return { question, wording: answer.wording, version: answer.version,
      inCv: cv?.blocks.some(block => block.claim_id === answer.claim) ?? false };
  });
  const payload = { schema: "jobsearch-autofill-v1", target, vacancy: job.title, company: job.company, language: job.language,
    cv: cv ? { id: cv.id, version: cv.version } : null, contact: selected, questions };
  if (Buffer.byteLength(JSON.stringify(payload)) > 128_000) throw new AppError("AUTOFILL_TOO_LARGE", "Reduce la selección a menos de 128 KB.");
  return payload;
}

type Grant = { origin: string; target: string; expires: number; selection: Record<string, unknown>; digest: string; connected?: boolean };
const grants = new WeakMap<Workspace, Map<string, Grant>>();

export function authorize(w: Workspace, input: Record<string, unknown>) {
  const origin = `chrome-extension://${text(input.extensionId, "ID de la extensión", false, 32)}`;
  if (!extensionOrigin.test(origin)) throw new AppError("INVALID_EXTENSION", "Revisa el ID de la extensión.");
  const payload = packet(w, input);
  const code = crypto.randomUUID();
  const expires = w.clock() + minutes;
  let pending = grants.get(w);
  if (!pending) { pending = new Map(); grants.set(w, pending); }
  for (const [id, grant] of pending) if (grant.expires <= w.clock() || (grant.origin === origin && grant.target === payload.target)) pending.delete(id);
  if (pending.size >= 100) throw new AppError("AUTOFILL_LIMIT", "Espera a que caduque una autorización.");
  pending.set(hash(code), { origin, target: payload.target, expires, selection: input, digest: hash(payload) });
  return { code };
}

export function redeem(w: Workspace, origin: string, input: Record<string, unknown>) {
  const key = hash(text(input.code, "código", false, 36));
  const pending = grants.get(w), grant = pending?.get(key);
  if (!grant || grant.origin !== origin || grant.target !== input.target || grant.expires <= w.clock()) {
    throw new AppError("AUTOFILL_DENIED", "Autorización inválida, caducada o para otro destino.", 403);
  }
  const operation = choice(input.operation, ["connect", "check"]);
  if (!!grant.connected !== (operation === "check")) throw new AppError("AUTOFILL_DENIED", "Conecta de nuevo con una autorización vigente.", 403);
  const payload = packet(w, grant.selection);
  if (hash(payload) !== grant.digest) throw new AppError("AUTOFILL_SOURCE_CHANGED", "La selección cambió. Autoriza de nuevo.", 409);
  if (operation === "check") return { approved: true };
  const session = crypto.randomUUID();
  pending!.delete(key);
  pending!.set(hash(session), { ...grant, connected: true });
  return { payload, session };
}
