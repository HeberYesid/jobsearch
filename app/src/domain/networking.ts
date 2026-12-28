export const referralStates = ["none", "requested", "offered", "confirmed", "declined"] as const;
export const outreachKinds = ["introduction", "follow_up", "referral"] as const;

export type NetworkingContact = {
  id: string;
  name: string;
  company: string;
  role: string;
  profile_url: string | null;
  public_source?: { url: string; excerpt: string } | null;
  vacancy_id: string | null;
  application_id: string | null;
  referral: typeof referralStates[number];
  next_step: string;
  reminder_at: string | null;
};

export type Conversation = {
  id: string;
  contact_id: string;
  occurred_at: string;
  notes: string;
};

export type NetworkingOverview = {
  contacts: NetworkingContact[];
  conversations: Conversation[];
  vacancies: { id: string; company: string | null; title: string }[];
  applications: { id: string; vacancy_id: string; stage: string }[];
  scope: { id: string; company: string | null; title: string } | null;
  suggestions: { contact_id: string; reason: "vacancy" | "company" }[];
  conversion: { linked: number; submitted: number; interviewed: number; rate: number | null; interviewed_ids: string[] };
  draft_claims: Record<"es" | "en", { id: string; wording: string }[]>;
};

export type NetworkingReminder = {
  id: string; name: string; company: string; next_step: string; reminder_at: string; overdue: boolean;
};
