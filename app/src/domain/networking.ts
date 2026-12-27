export const referralStates = ["none", "requested", "offered", "confirmed", "declined"] as const;
export const outreachKinds = ["introduction", "follow_up", "referral"] as const;

export type NetworkingContact = {
  id: string;
  name: string;
  company: string;
  role: string;
  profile_url: string | null;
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
};
