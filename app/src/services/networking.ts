import { AppError, choice, id, identifier, instant, safeUrl, text } from "../contracts";
import type { Application } from "../domain/applications";
import type { Job } from "../domain/jobs";
import { referralStates, type Conversation, type NetworkingContact, type NetworkingOverview } from "../domain/networking";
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
    const contacts = w.store.list<NetworkingContact>(contactKind).map(contact => ({
      ...contact,
      vacancy_id: contact.vacancy_id ? w.canonicalJobId(contact.vacancy_id) : null,
    })).filter(contact => !scope || contact.vacancy_id === scope.id ||
      (!contact.vacancy_id && !!scope.company && companyKey(contact.company) === companyKey(scope.company)));
    const included = new Set(contacts.map(contact => contact.id));
    const conversations = w.store.list<Conversation>(conversationKind)
      .filter(entry => included.has(entry.contact_id))
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
    return {
      contacts, conversations, vacancies, applications,
      scope: scope && { id: scope.id, company: scope.company, title: scope.title },
    };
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
    const contact: NetworkingContact = {
      id: existing?.id ?? id(),
      name: text(input.name, "nombre", false, 150).trim(),
      company: (linkedVacancy && w.job(linkedVacancy).company) || text(input.company, "empresa", false, 200).trim(),
      role: text(input.role, "cargo", true, 150).trim(),
      profile_url: safeUrl(input.profile_url, true),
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
