import { AppError, choice, id, identifier, instant, safeUrl, text } from "../contracts";
import { effectiveEvents, type Application, type ApplicationEvent } from "../domain/applications";
import type { Job } from "../domain/jobs";
import { referralStates, type Conversation, type NetworkingContact, type NetworkingOverview, type NetworkingReminder } from "../domain/networking";
import { eligible } from "../domain/profile";
import { matchingProfile } from "./automatic-matching";
import type { Workspace } from "./workspace";

const contactKind = "networking_contact";
const conversationKind = "networking_conversation";
const companyKey = (company: string) => company.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export class Networking {
  constructor(private readonly workspace: Workspace) {}

  overview(vacancyId: string | null): NetworkingOverview {
    const w = this.workspace;
    const scope = vacancyId === null ? null : w.job(w.canonicalJobId(identifier(vacancyId)));
    // Canonicalize for display and filtering while preserving original links in storage.
    const applications = w.store.list<Application>("application").map(a => ({
      id: a.id, vacancy_id: w.canonicalJobId(a.vacancy_id), stage: a.stage,
    }));
    const vacancies = w.store.list<Job>("job").filter(j => !j.canonical_id).map(({ id, company, title }) => ({ id, company, title }));
    const allContacts = w.store.list<NetworkingContact>(contactKind).map(contact => ({
      ...contact,
      vacancy_id: contact.vacancy_id ? w.canonicalJobId(contact.vacancy_id) : null,
    }));
    const sameCompany = (contact: NetworkingContact) => !!scope?.company && companyKey(contact.company) === companyKey(scope.company);
    const contacts = allContacts.filter(contact => !scope || contact.vacancy_id === scope.id || sameCompany(contact));
    const suggestions = scope ? contacts.map(contact => ({
      contact_id: contact.id, reason: contact.vacancy_id === scope.id ? "vacancy" as const : "company" as const,
    })).sort((a, b) => Number(b.reason === "vacancy") - Number(a.reason === "vacancy")) : [];
    const included = new Set(contacts.map(contact => contact.id));
    const conversations = w.store.list<Conversation>(conversationKind)
      .filter(entry => included.has(entry.contact_id))
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
    const profile = matchingProfile(w);
    const claimsFor = (language: "es" | "en") => profile ? eligible(profile, language).usable
      .filter(claim => ["skill", "project"].includes(claim.category))
      .map(claim => ({ id: claim.id, wording: claim.variants[language]! })) : [];
    return {
      contacts, conversations, vacancies, applications, suggestions,
      conversion: this.conversion(scope ? contacts.filter(contact => contact.vacancy_id === scope.id) : contacts),
      draft_claims: { es: claimsFor("es"), en: claimsFor("en") },
      scope: scope && { id: scope.id, company: scope.company, title: scope.title },
    };
  }

  reminders(asOf = Date.now()): NetworkingReminder[] {
    const limit = asOf + 7 * 86_400_000;
    return this.workspace.store.list<NetworkingContact>(contactKind)
      .flatMap(({ id, name, company, next_step, reminder_at }) => reminder_at && Date.parse(reminder_at) <= limit
        ? [{ id, name, company, next_step, reminder_at, overdue: Date.parse(reminder_at) <= asOf }] : [])
      .sort((a, b) => a.reminder_at.localeCompare(b.reminder_at) || a.id.localeCompare(b.id));
  }

  private conversion(contacts: NetworkingContact[]): NetworkingOverview["conversion"] {
    const linked = contacts.filter(contact => contact.application_id &&
      this.workspace.store.get<Application>("application", contact.application_id));
    const asOf = new Date().toISOString();
    const events = effectiveEvents(this.workspace.store.list<ApplicationEvent>("event").filter(event => event.occurred_at <= asOf));
    const submissions = new Map<string, string>();
    for (const event of events) {
      if (event.type !== "submitted") continue;
      const earlier = submissions.get(event.application_id);
      if (!earlier || event.occurred_at < earlier) submissions.set(event.application_id, event.occurred_at);
    }
    const interviewed = new Set(events.filter(event => {
      const submitted = submissions.get(event.application_id);
      return submitted && event.occurred_at >= submitted && ["interview", "interview_round"].includes(event.type);
    }).map(event => event.application_id));
    const submitted = linked.filter(contact => submissions.has(contact.application_id!)).length;
    const interviewed_ids = linked.filter(contact => interviewed.has(contact.application_id!)).map(contact => contact.id);
    return { linked: linked.length, submitted, interviewed: interviewed_ids.length,
      rate: submitted ? interviewed_ids.length / submitted : null, interviewed_ids };
  }

  private contact(contactId: unknown) {
    const contact = this.workspace.store.get<NetworkingContact>(contactKind, identifier(contactId));
    if (!contact) throw new AppError("NETWORKING_CONTACT_NOT_FOUND", "No se encontró el contacto.", 404);
    return contact;
  }

  save(input: Record<string, unknown>) {
    const w = this.workspace;
    const existing = input.id === undefined ? null : this.contact(input.id);
    const applicationId = input.application_id == null || input.application_id === "" ? null : identifier(input.application_id);
    const vacancyId = input.vacancy_id == null || input.vacancy_id === "" ? null : identifier(input.vacancy_id);
    const application = applicationId ? w.application(applicationId) : null;
    const applicationVacancy = application ? w.canonicalJobId(application.vacancy_id) : null;
    const canonicalVacancy = vacancyId ? w.canonicalJobId(vacancyId) : null;
    if (applicationVacancy && canonicalVacancy && applicationVacancy !== canonicalVacancy) {
      throw new AppError("NETWORKING_LINK_MISMATCH", "La postulación debe pertenecer a la vacante seleccionada.");
    }
    const linkedVacancy = canonicalVacancy ?? applicationVacancy;
    const nextStep = text(input.next_step, "siguiente paso", true, 500).trim();
    const reminder = text(input.reminder_at, "recordatorio", true, 40);
    if (reminder && !nextStep) throw new AppError("NETWORKING_REMINDER_STEP", "Indica un siguiente paso para el recordatorio.");
    const sourceUrl = safeUrl(input.source_url, true);
    const excerpt = text(input.source_excerpt, "fragmento público", true, 1000).trim();
    if (!!sourceUrl !== !!excerpt) throw new AppError("NETWORKING_SOURCE_INCOMPLETE", "Indica el enlace y el fragmento de la fuente pública.");
    const publicSource = input.source_url === undefined && input.source_excerpt === undefined ? existing?.public_source :
      sourceUrl ? { url: sourceUrl, excerpt } : null;
    const contact: NetworkingContact = {
      id: existing?.id ?? id(),
      name: text(input.name, "nombre", false, 150).trim(),
      company: (linkedVacancy && w.job(linkedVacancy).company) || text(input.company, "empresa", false, 200).trim(),
      role: text(input.role, "cargo", true, 150).trim(),
      profile_url: safeUrl(input.profile_url, true),
      ...(publicSource !== undefined ? { public_source: publicSource } : {}),
      vacancy_id: application?.vacancy_id ?? (
        existing?.vacancy_id && vacancyId === w.canonicalJobId(existing.vacancy_id) ? existing.vacancy_id : vacancyId
      ),
      application_id: applicationId,
      referral: choice(input.referral, referralStates),
      next_step: nextStep,
      reminder_at: reminder ? instant(reminder) : null,
    };
    return existing ? w.store.update(contactKind, contact) : w.store.insert(contactKind, contact);
  }

  log(contactId: string, input: Record<string, unknown>) {
    const contact = this.contact(contactId);
    return this.workspace.store.insert<Conversation>(conversationKind, {
      id: id(), contact_id: contact.id, occurred_at: instant(input.occurred_at),
      notes: text(input.notes, "conversación", false, 5000).trim(),
    }, contact.id);
  }
}
