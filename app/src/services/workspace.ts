import { jobMatch } from "./automatic-matching";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AppError, array, choice, hash, id, identifier, instant, now, object, safeUrl, strings, text } from "../contracts";
import { deliveryKinds, effectiveEvents, stages, type Application, type ApplicationEvent, type DeliveryItem, type Stage } from "../domain/applications";
import { canonicalUrl, type Job, type Observation } from "../domain/jobs";
import { eligible, parseClaim, uniqueIds, type Contact, type Evidence, type Language, type Profile } from "../domain/profile";
import { Store } from "../storage/database";
import * as packets from "./assistant-packets";
import * as imports from "./imports";
import * as sourceImports from "./source-imports";
import { compareRequirements, evaluateInventory, rulesVersion, type Evaluation, type RequirementInventory } from "../domain/matching";
import { recencyTime, vacancyDates, type Recency } from "./recency";

/** Domain boundary shared by HTTP, UI and future loopback CLI clients. */
export class Workspace {
  constructor(readonly store: Store, readonly clock = Date.now) {}
  contact() { return this.store.list<Contact>("candidate_contact").at(-1) ?? null; }
  saveContact(value: unknown): Contact {
    const input = object(value);
    if (input.approved !== true) throw new AppError("CONTACT_APPROVAL_REQUIRED");
    const email = text(input.email, "email", true, 320);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(email)) throw new AppError("INVALID_EMAIL");
    return this.store.insert("candidate_contact", { id: id(), name: text(input.name, "name", false, 200), email,
      phone: text(input.phone, "phone", true, 100), location: text(input.location, "location", true, 500),
      links: strings(input.links ?? []).slice(0, 10).map(link => safeUrl(link)!), approved_at: now() });
  }
  jobDates(ids?: readonly string[]) { return vacancyDates(this.store, ids); }
  jobs(recency?: Recency) {
    return this.jobPage(0, Infinity, recency).page;
  }
  jobPage(offset: number, limit: number, recency?: Recency) {
    const evaluations = new Map(this.store.list<Evaluation>("evaluation").map(e => [e.vacancy_id, e]));
    const rank = { recommended: 0, needs_information: 1, not_evaluated: 2, stretch: 3, low_fit: 4, blocked: 5 };
    const time = this.clock();
    let jobs = this.store.marketJobLinks().reverse();
    if (recency) {
      const dates = this.jobDates(), since = time - recency.hours * 3_600_000;
      jobs = jobs.filter(job => !job.canonical_id).map(job => ({ job, at: recencyTime(dates.get(job.id), recency.mode) }))
        .filter(({ at }) => at >= since && at <= time)
        .sort((a, b) => b.at - a.at || a.job.id.localeCompare(b.job.id)).map(({ job }) => job);
    }
    const projected = jobs.map(job => {
      const latest = evaluations.get(job.id);
      const current = latest ? this.evaluation(latest.id) : null;
      return { ...job, current_evaluation: current && !current.stale ? { id: current.id, tier: current.tier, coverage: current.coverage } : null };
    });
    if (!recency) projected.sort((a, b) => Number(!!a.canonical_id) - Number(!!b.canonical_id) || rank[a.current_evaluation?.tier ?? "not_evaluated"] - rank[b.current_evaluation?.tier ?? "not_evaluated"]);
    const selected = projected.slice(offset, offset + limit);
    const all = !recency && selected.length === jobs.length ? new Map(this.store.list<Job>("job").map(job => [job.id, job])) : null;
    const page = selected.map(({ id, current_evaluation }) => {
      const job = all?.get(id) ?? this.store.get<Job>("job", id)!;
      const expired = typeof job.expires_at === "string" && Date.parse(job.expires_at) <= time;
      return { ...job, expired, current_evaluation };
    });
    return { page, total: projected.length };
  }
  private requirementContext(value: unknown) {
    const input = object(value), job = this.job(text(input.vacancy_id, "vacancy_id"));
    if (input.job_observation_id !== job.observation_id) throw new AppError("STALE_POSTING", "La publicación cambió. Vuelve a abrir la vacante y revisa sus requisitos.", 409);
    const profileId = text(input.profile_version, "profile_version");
    if (this.store.list<Profile>("profile").at(-1)?.id !== profileId) throw new AppError("STALE_PROFILE", "El perfil cambió. Vuelve a revisar los requisitos con la versión actual.", 409);
    return { input, job, profile: this.profile(profileId) };
  }
  createRequirementInventory(value: unknown) {
    const { input, job, profile } = this.requirementContext(value);
    const inventory: RequirementInventory = {
      id: id(), vacancy_id: job.id, profile_version: profile.id, job_observation_id: job.observation_id, rules_version: rulesVersion,
      requirements: compareRequirements(profile, job, input.requirements), inventory_status: "pending_review", created_at: now(),
    };
    return this.store.insert("requirement_inventory", inventory, job.id);
  }
  evaluate(value: unknown) {
    const input = object(value);
    if (input.requirements !== undefined || input.requirement_inventory_id === undefined) {
      throw new AppError("USE_SAVED_REQUIREMENTS", "Guarda y revisa la lista de requisitos antes de evaluar. Envía solo el identificador de esa lista.");
    }
    const { job, profile } = this.requirementContext(input);
    const inventory = this.store.get<RequirementInventory>("requirement_inventory", identifier(input.requirement_inventory_id));
    if (!inventory) throw new AppError("INVENTORY_NOT_FOUND", "No se encontró la lista guardada.", 404);
    if (inventory.vacancy_id !== job.id || inventory.profile_version !== profile.id || inventory.job_observation_id !== job.observation_id || inventory.rules_version !== rulesVersion) {
      throw new AppError("STALE_INVENTORY", "La lista guardada no corresponde a la vacante, el perfil o las reglas vigentes. Prepara otra lista antes de evaluar.", 409);
    }
    const eligibleIds = new Set([...eligible(profile, "es").usable, ...eligible(profile, "en").usable].map(claim => claim.id));
    if (inventory.requirements.some(requirement => requirement.claim_id && requirement.evidence_ids.length && !eligibleIds.has(requirement.claim_id))) {
      throw new AppError("STALE_INVENTORY_EVIDENCE", "Cambió la evidencia de la lista guardada. Vuelve a revisar los requisitos.", 409);
    }
    return this.store.insert("evaluation", evaluateInventory(profile, inventory, input), inventory.id);
  }
  evaluation(evaluationId: string) {
    const e = this.store.get<Evaluation>("evaluation", evaluationId);
    if (!e) throw new AppError("EVALUATION_NOT_FOUND", "Evaluación no encontrada.", 404);
    const p = this.profile(e.profile_version), eligibleIds = new Set([...eligible(p, "es").usable, ...eligible(p, "en").usable].map(c => c.id));
    const evidenceChanged = e.results.some(r => ["supported", "partially_supported"].includes(r.outcome) && (!r.claim_id || !eligibleIds.has(r.claim_id)));
    return { ...e, stale: evidenceChanged || this.job(e.vacancy_id).observation_id !== e.job_observation_id || this.store.list<Profile>("profile").at(-1)?.id !== e.profile_version || e.rules_version !== rulesVersion,
      overrides: this.store.list("evaluation_override").filter(o => o.evaluation_id === e.id) };
  }
  overrideEvaluation(evaluationId: string, value: unknown) {
    const e = this.evaluation(evaluationId), input = object(value);
    return this.store.insert("evaluation_override", { id: id(), evaluation_id: e.id, created_at: now(), tier: choice(input.tier, ["recommended", "needs_information", "stretch", "low_fit", "blocked"]), rationale: text(input.rationale, "rationale"), actor: "candidate" }, e.id);
  }
  reviewQuality(evaluationId: string, value: unknown) {
    const evaluation = this.evaluation(evaluationId), input = object(value);
    const corrections = array(input.corrections ?? []).map(value => {
      const c = object(value); if (!evaluation.results.some(r => r.id === c.requirement_id)) throw new AppError("UNKNOWN_REQUIREMENT");
      return { requirement_id: c.requirement_id, correction: text(c.correction, "correction") };
    });
    return this.store.insert("quality_review", { id: id(), evaluation_id: evaluationId, profile_version: evaluation.profile_version, job_observation_id: evaluation.job_observation_id,
      label: choice(input.label, ["relevant_and_actionable", "relevant_not_actionable", "not_relevant", "unknown"]), rationale: text(input.rationale, "rationale"), corrections, actor: "candidate", reviewed_at: now() }, evaluationId);
  }
  previewImport(value: unknown) { return imports.previewImport(this, value); }
  commitImport(previewId: string, inputHash: string, accepted: boolean, classifications?: string[]) { return imports.commitImport(this, previewId, inputHash, accepted, classifications); }
  previewSourceImport(value: unknown) { return sourceImports.previewSourceImport(this, value); }
  commitSourceImport(previewId: string, inputHash: string, accepted: boolean) { return sourceImports.commitSourceImport(this, previewId, inputHash, accepted); }
  packet(value: unknown) { return packets.packet(this, value); }
  previewNotes(value: unknown) { return packets.previewNotes(this, value); }
  acceptNotes(previewId: string, accepted: boolean) { return packets.acceptNotes(this, previewId, accepted); }
  reviewedNotes(jobId: string) { return packets.reviewedNotes(this, jobId); }
  previewRequirements(value: unknown) { return packets.previewRequirements(this, value); }
  acceptRequirements(previewId: string, accepted: boolean) { return packets.acceptRequirements(this, previewId, accepted); }
  application(applicationId: string): Application {
    const a = this.store.get<Application>("application", applicationId);
    if (!a) throw new AppError("APPLICATION_NOT_FOUND", "Postulación no encontrada.", 404);
    return a;
  }
  deliveryChecklist(applicationId: string) {
    const application = this.application(applicationId);
    const saved = this.store.get<{ id: string; items: DeliveryItem[]; job_observation_id: string }>("delivery_checklist", `delivery-${application.id}`);
    const observation = this.job(application.vacancy_id).observation_id;
    return { job_observation_id: observation, reviewed: saved?.job_observation_id === observation, items: saved?.items ?? [] };
  }
  saveDeliveryChecklist(applicationId: string, value: unknown) {
    const input = object(value), current = this.deliveryChecklist(applicationId);
    if (input.job_observation_id !== current.job_observation_id) throw new AppError("STALE_POSTING", "La publicación cambió. Vuelve a abrir la postulación y revisa qué pide.", 409);
    const items: DeliveryItem[] = array(input.items, 20).map(value => {
      const item = object(value);
      if (typeof item.ready !== "boolean") throw new AppError("INVALID_DELIVERY_STATUS", "Indica si cada entregable está listo.");
      return { kind: choice(item.kind, deliveryKinds), description: text(item.description, "entregable", true, 300).trim(), ready: item.ready };
    });
    const record = { id: `delivery-${applicationId}`, job_observation_id: current.job_observation_id, items };
    const previous = this.store.get("delivery_checklist", record.id);
    if (previous) this.store.update("delivery_checklist", record); else this.store.insert("delivery_checklist", record, applicationId);
    return { job_observation_id: record.job_observation_id, reviewed: true, items };
  }
  prepare(jobId: string, initialStage: "saved" | "preparing" = "preparing"): Application {
    const j = this.job(this.canonicalJobId(jobId));
    const applications = this.store.list<Application>("application").filter(a => this.canonicalJobId(a.vacancy_id) === j.id);
    const existing = applications.find(a => a.stage !== "closed_without_submission") ?? applications[0];
    if (existing) {
      if (existing.stage !== "saved" || initialStage === "saved") return existing;
      this.event(existing.id, { type: "preparing", notes: "Comenzó la preparación local.", key: `prepare-${id()}` });
      return this.application(existing.id);
    }
    const a: Application = { id: id(), vacancy_id: j.id, observation_id: j.observation_id,
      stage: initialStage, profile_version: this.store.list<Profile>("profile").at(-1)?.id ?? null,
      created_at: now(), next_action: null, due_at: null };
    return this.store.atomic(() => {
      this.store.insert("application", a, j.id);
      this.event(a.id, { type: initialStage, notes: initialStage === "saved" ? "Clasificada como guardada al importar el historial." : "Comenzó la preparación local.", key: "initial-stage" });
      return a;
    });
  }
  timeline(applicationId: string) { this.application(applicationId); return this.store.list<ApplicationEvent>("event").filter(e => e.application_id === applicationId); }
  effectiveTimeline(applicationId: string) { return effectiveEvents(this.timeline(applicationId)); }
  event(applicationId: string, value: unknown): ApplicationEvent {
    const input = object(value), a = this.application(applicationId), key = text(input.key, "key", false, 200);
    const timeline = this.timeline(a.id), previous = timeline.find(e => e.key === key);
    if (previous) {
      if (previous.input_hash !== hash(input)) throw new AppError("IDEMPOTENCY_CONFLICT", "La clave ya corresponde a otro evento.", 409);
      return previous;
    }
    const type = choice(input.type, [...stages, "note", "download", "open_link", "next_action", "reply", "interview_round", "correction"]);
    if (type === "correction") {
      const events = effectiveEvents(timeline), target = events.find(e => e.id === input.corrects_event_id);
      if (!target) throw new AppError("CORRECTION_TARGET_NOT_FOUND");
      if (!input.notes || !input.occurred_at) throw new AppError("CORRECTION_REASON_REQUIRED");
      if (target.type === "submitted" && events.some(e => ["reply", "interview", "interview_round", "offer", "rejected"].includes(e.type))) throw new AppError("SUBMISSION_HAS_DEPENDENT_RESULTS", "Corrige primero los resultados que dependen de ese envío.");
    }
    if (type === "submitted" && (input.asserted_completed !== true || !input.occurred_at)) throw new AppError("SUBMISSION_ASSERTION_REQUIRED");
    if (["interview", "interview_round", "offer", "rejected", "reply", "withdrawn", "closed_without_submission"].includes(type) && (!input.notes || !input.occurred_at)) throw new AppError("RESULT_REASON_REQUIRED");
    if (["reply", "interview", "interview_round", "offer", "rejected"].includes(type) && !["submitted", "interview", "offer", "rejected"].includes(a.stage)) throw new AppError("SUBMISSION_NOT_RECORDED");
    if (type === "submitted" || type === "closed_without_submission") {
      const hasSubmission = effectiveEvents(timeline).some(e => e.type === "submitted");
      if (type === "submitted" && (hasSubmission || ["submitted", "interview", "offer", "rejected"].includes(a.stage))) {
        throw new AppError("ALREADY_SUBMITTED", "El envío ya está registrado.", 409);
      }
      if (type === "closed_without_submission" && hasSubmission) throw new AppError("INVALID_TRANSITION", "La postulación ya tiene un envío registrado.");
    }
    if (["saved", "preparing", "ready_for_review", "ready_to_submit"].includes(type) && ["submitted", "interview", "offer", "rejected", "withdrawn", "closed_without_submission"].includes(a.stage)) throw new AppError("INVALID_TRANSITION");
    const artifactIds = type === "submitted" ? strings(input.artifact_ids ?? []) : [];
    const submittedArtifacts = artifactIds.map(aid => this.store.get("artifact", aid));
    if (submittedArtifacts.some(artifact => artifact?.application_id !== a.id)) throw new AppError("INVALID_SUBMISSION_ARTIFACT");
    const externalCvVersion = type === "submitted" ? text(input.external_cv_version, "external_cv_version", true, 100).trim().normalize("NFC") : "";
    if (externalCvVersion && submittedArtifacts.some(artifact => artifact?.kind === "cv")) {
      throw new AppError("SUBMISSION_CV_CONFLICT", "Selecciona el CV guardado o indica la versión externa que enviaste.");
    }
    // Preserve the original evidence when re-recording a corrected submission.
    const priorSubmission = type === "submitted" ? timeline.findLast(e => e.type === "submitted") : undefined;
    const match = type === "submitted" && !priorSubmission ? jobMatch(this, a.vacancy_id).match : undefined;
    const submissionMatch = match ? {
      score: match.score, profile_version: match.profile_version, observation_id: match.observation_id,
    } : priorSubmission?.submission_match ?? null;
    const event: ApplicationEvent = {
      id: id(), application_id: a.id, type, key, input_hash: hash(input), actor: "candidate",
      occurred_at: input.occurred_at ? instant(input.occurred_at) : now(), recorded_at: now(),
      notes: text(input.notes, "notes", true), evidence: text(input.evidence, "evidence", true) || null,
      ...(type === "correction" ? { corrects_event_id: text(input.corrects_event_id, "corrects_event_id") } : {}),
      ...(type === "next_action" ? { due_at: input.due_at ? instant(input.due_at) : null } : {}),
      ...(type === "submitted" ? { artifact_ids: [...new Set(artifactIds)], job_observation_id: priorSubmission?.job_observation_id ?? match?.observation_id ?? a.observation_id, profile_version: priorSubmission ? priorSubmission.profile_version ?? null : this.store.list("profile").at(-1)?.id ?? null, submission_match: submissionMatch } : {}),
      ...(externalCvVersion ? { external_cv_version: externalCvVersion } : {}),
    };
    if (type === "next_action") { a.next_action = text(input.notes, "next_action"); a.due_at = input.due_at ? instant(input.due_at) : null; }
    if ((stages as readonly string[]).includes(type)) a.stage = type as Stage;
    if (type === "correction") {
      const remaining = effectiveEvents([...timeline, event]); a.stage = "saved";
      for (const e of remaining) if ((stages as readonly string[]).includes(e.type)) a.stage = e.type as Stage;
      const next = remaining.filter(e => e.type === "next_action").at(-1); a.next_action = next?.notes ?? null; a.due_at = typeof next?.due_at === "string" ? next.due_at : null;
    }
    return this.store.atomic(() => { this.store.update("application", a); return this.store.insert("event", event, a.id); });
  }
  job(jobId: string): Job {
    const job = this.store.get<Job>("job", jobId);
    if (!job) throw new AppError("JOB_NOT_FOUND", "Vacante no encontrada.", 404);
    const expired = typeof job.expires_at === "string" && Date.parse(job.expires_at) <= this.clock();
    return { ...job, expired, language_status: job.language_status ?? (job.source === "manual" ? "candidate_selected" : "pending_review") };
  }
  canonicalJobId(jobId: string): string {
    let current = this.job(jobId); const visited = new Set<string>();
    while (typeof current.canonical_id === "string") {
      if (visited.has(current.id)) throw new AppError("INVALID_ALIAS_CYCLE");
      visited.add(current.id); current = this.job(current.canonical_id);
    }
    return current.id;
  }
  observations(jobId: string) {
    const root = this.canonicalJobId(jobId);
    const children = new Map<string, string[]>();
    for (const { id, canonical_id } of this.store.marketJobLinks()) {
      if (!canonical_id) continue;
      if (!children.has(canonical_id)) children.set(canonical_id, []);
      children.get(canonical_id)!.push(id);
    }
    const ids = [root];
    for (const id of ids) for (const child of children.get(id) ?? []) ids.push(child);
    return this.store.observationsFor(ids);
  }
  reviewJobLanguage(jobId: string, language: unknown): Job {
    const job = this.job(jobId), observation = this.store.get<Observation>("observation", job.observation_id)!;
    const input = { ...object(observation.raw), language: choice(language, ["es", "en"]), language_reviewed: true };
    return this.captureJob(input, job.source !== "manual" && typeof job.source_record_id === "string" && typeof job.fetched_at === "string" ? {
      source: job.source, recordId: job.source_record_id, fetchedAt: job.fetched_at, snapshotId: job.source_snapshot_id, jobId: job.id,
    } : undefined);
  }
  duplicateDecision(primaryId: string, value: unknown) {
    const input = object(value), secondary = this.job(text(input.secondary_id, "secondary_id")), action = choice(input.action, ["merge", "unmerge"]);
    const reason = text(input.reason, "reason"); if (input.confirmed !== true) throw new AppError("CANDIDATE_CONFIRMATION_REQUIRED");
    const primary = this.job(this.canonicalJobId(primaryId));
    if (secondary.id === primary.id) throw new AppError("SAME_VACANCY");
    if (action === "merge") {
      if (this.canonicalJobId(secondary.id) !== secondary.id) throw new AppError("ALREADY_MERGED");
      const applications = this.store.list<Application>("application").filter(a => [primary.id, secondary.id].includes(this.canonicalJobId(a.vacancy_id)) && a.stage !== "closed_without_submission");
      if (applications.length > 1) throw new AppError("APPLICATION_COLLISION", "Hay dos postulaciones con historial activo o enviado. Revisa esos registros antes de fusionar.", 409);
    } else if (secondary.canonical_id !== primary.id) throw new AppError("ALIAS_NOT_IN_GROUP");
    return this.store.atomic(() => {
      this.store.update("job", { ...secondary, canonical_id: action === "merge" ? primary.id : null });
      return this.store.insert("duplicate_decision", { id: id(), primary_id: primary.id, secondary_id: secondary.id, action, reason, actor: "candidate", decided_at: now() });
    });
  }
  possibleDuplicates() {
    const jobs = this.store.duplicateCandidates();
    const pairs: { primary_id: string; secondary_id: string; reason: string; status: "possible_duplicate" }[] = [];
    const groups = new Map<string, typeof jobs>();
    const indexed = jobs.map(job => {
      const key = JSON.stringify([job.company.toLowerCase(), job.title.toLowerCase()]);
      const group = groups.get(key) ?? [];
      groups.set(key, group);
      return { job, group, next: group.push(job) };
    });
    for (const { job: a, group, next } of indexed) {
      for (let i = next; i < group.length; i++) {
        const b = group[i]!;
        if (a.source !== b.source && (!a.location || !b.location || a.location.toLowerCase() === b.location.toLowerCase())) pairs.push({ primary_id: a.id, secondary_id: b.id, reason: "Matching employer/title hints across sources; candidate verification required", status: "possible_duplicate" });
      }
    }
    return pairs;
  }
  captureJob(value: unknown, provenance?: { source: string; recordId: string; fetchedAt: string; snapshotId?: string; jobId?: string }, previous?: Map<string, Job | null>): Job {
    const input = object(value), url = safeUrl(input.url, true), applyUrl = safeUrl(input.apply_url, true), discoveryUrl = safeUrl(input.discovery_url, true);
    const sourceCanonical = url ? canonicalUrl(url) : null, applicationIdentity = applyUrl ? canonicalUrl(applyUrl) : null;
    const requisitionId = text(input.requisition_id ?? input.job_id, "requisition_id", true, 200) || null;
    const requisitionIdentity = requisitionId ? `${(text(input.company, "company", true, 500) || "").trim().toLowerCase()}:${requisitionId}` : null;
    const identity = provenance ? `${provenance.source}:${provenance.recordId}` : sourceCanonical ?? applicationIdentity ?? requisitionIdentity ?? `manual:${id()}`;
    const existing = provenance?.jobId ? this.job(provenance.jobId) : this.store.findMatchingJob(identity, sourceCanonical, applicationIdentity, requisitionIdentity);
    // Remember only the first match, even if another source repeats this vacancy.
    if (existing && previous && !previous.has(existing.id)) previous.set(existing.id, existing);
    if (provenance && existing && existing.fetched_at === provenance.fetchedAt && (existing.input_hash === hash(input) || input.language_reviewed !== true && existing.language_status === "candidate_selected" && existing.text === input.text)) return existing;
    const preserveReviewedLanguage = !!provenance && input.language_reviewed !== true && existing?.language_status === "candidate_selected" && existing.text === input.text;
    const posted = text(input.posted_at, "posted_at", true, 40) || null;
    if (posted && (!/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(posted) || !Number.isFinite(Date.parse(posted)))) throw new AppError("INVALID_DATE");
    const expiresRaw = text(input.expires_at, "expires_at", true, 40) || null;
    if (expiresRaw && (!/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(expiresRaw) || !Number.isFinite(Date.parse(expiresRaw)))) throw new AppError("INVALID_DATE");
    const ashby = !!provenance && ["ashby", "kiwi", "katapult", "latamcent"].includes(provenance.source) && input.publication_basis === "latest";
    const watched = !!provenance && ["greenhouse", "lever", "lever-eu", "workable"].includes(provenance.source);
    const expires = expiresRaw ? instant(expiresRaw) : (ashby || watched) ? existing?.expires_at ?? null : null;
    const verification = (ashby || watched) && (existing?.verification === "closed_observed" || existing?.verification === "unavailable")
      ? existing.verification : provenance ? "observed_in_source" : "unverified";
    const listField = (value: unknown, name: string) => {
      if (value === undefined || value === null) return [];
      return array(value, provenance?.source === "himalayas" ? 300 : 20).map(item => text(item, name, false, 300));
    };
    const result: Job = {
      id: existing?.id ?? id(), observation_id: id(), identity: existing?.identity ?? identity, title: text(input.title, "title", false, 500),
      company: text(input.company, "company", true, 500) || null, url, apply_url: applyUrl,
      text: text(input.text, "text"), language: preserveReviewedLanguage ? existing!.language : choice(input.language, ["es", "en"]),
      language_status: input.language_reviewed !== false && (!provenance || input.language_reviewed === true || preserveReviewedLanguage) ? "candidate_selected" : "pending_review",
      salary: text(input.salary, "salary", true, 1000) || null, location: text(input.location, "location", true, 1000) || null,
      posted_at: posted, publication_precision: !posted ? "unknown" : posted.includes("T") ? "instant" : "date",
      captured_at: new Date(this.clock()).toISOString(), verification, source: provenance?.source ?? "manual", input_hash: hash(input), evaluation_state: "not_evaluated",
      source_url: url, canonical_url: sourceCanonical, discovery_url: discoveryUrl,
      application_identity: applicationIdentity, expires_at: expires,
      requisition_identity: requisitionIdentity,
      location_restrictions: listField(input.location_restrictions, "location_restrictions"),
      timezone_restrictions: listField(input.timezone_restrictions, "timezone_restrictions"),
      attribution: text(input.attribution, "attribution", true, 500) || null,
      ...(provenance ? { source_record_id: provenance.recordId, source_snapshot_id: provenance.snapshotId, fetched_at: provenance.fetchedAt } : {}),
      ...(((!provenance && ["remote", "hybrid", "onsite"].some(mode => mode === input.work_mode)) ||
        provenance && ["himalayas", "caseware", "jeeves"].includes(provenance.source) && input.work_mode) ? { work_mode: choice(input.work_mode, ["remote", "hybrid", "onsite"] as const) } : {}),
      ...(ashby || provenance?.source === "workable" ? { publication_basis: "latest" as const } : {}),
      ...(ashby || watched ? {
        work_mode: input.work_mode === undefined ? undefined : choice(input.work_mode, ["remote", "hybrid", "onsite"] as const),
        colombia_eligibility: choice(input.colombia_eligibility, ["compatible", "incompatible", "unknown"] as const) } : {}),
      canonical_id: existing?.canonical_id ?? null,
    };
    return this.store.atomic(() => {
      if (existing) this.store.update("job", result); else this.store.insert("job", result);
      this.store.insert("observation", { ...result, id: result.observation_id, vacancy_id: result.id, raw: input }, result.id);
      if (!existing) previous?.set(result.id, null);
      return result;
    });
  }
  profile(profileId: string): Profile {
    const p = this.store.get<Profile>("profile", profileId);
    if (!p) throw new AppError("PROFILE_NOT_FOUND", "No se encontró la versión de perfil.", 404);
    // Verify retained excerpts on every use. A moved/tampered file never remains silently usable.
    for (const e of p.evidence) if (e.availability === "retained") {
      try { if (hash(readFileSync(join(this.store.directory, "evidence", e.hash, "excerpt.txt"), "utf8")) !== e.hash) e.availability = "mismatch"; }
      catch { e.availability = "unavailable"; }
    }
    return p;
  }
  eligibleClaims(profileId: string, language: Language) { return eligible(this.profile(profileId), language); }
  createProfile(value: unknown): Profile {
    const input = object(value);
    const evidence: Evidence[] = array(input.evidence).map(value => {
      const e = object(value), excerpt = text(e.excerpt, "excerpt", true);
      return {
        id: identifier(e.id), kind: text(e.kind, "kind", false, 100), reference: text(e.reference, "reference", false, 4000),
        locator: text(e.locator, "locator", false, 1000), excerpt,
        retain_approved: e.retain_approved === true, hash: hash(excerpt),
        availability: e.retain_approved === true && excerpt ? "retained" : "external_only",
      };
    });
    const claims = array(input.claims).map(parseClaim);
    uniqueIds(evidence); uniqueIds(claims);
    if (claims.some(c => c.evidence_ids.some(eid => !evidence.some(e => e.id === eid)))) throw new AppError("UNKNOWN_EVIDENCE");
    const profile: Profile = {
      id: id(), created_at: now(), source_summary: text(input.source_summary, "source_summary"), input_hash: hash(input),
      preferences: object(input.preferences), approved: input.approved === true, claims, evidence,
    };
    for (const e of evidence) if (e.availability === "retained") {
      const directory = join(this.store.directory, "evidence", e.hash);
      mkdirSync(directory, { recursive: true });
      const path = join(directory, "excerpt.txt");
      try { writeFileSync(path, e.excerpt, { flag: "wx" }); }
      catch { if (hash(readFileSync(path, "utf8")) !== e.hash) throw new AppError("EVIDENCE_HASH_MISMATCH"); }
    }
    return this.store.insert("profile", profile);
  }
}
