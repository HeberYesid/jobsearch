export const stages = ["saved", "preparing", "ready_for_review", "ready_to_submit", "submitted", "interview", "offer", "rejected", "withdrawn", "closed_without_submission"] as const;
export type Stage = typeof stages[number];
export const deliveryKinds = ["cv", "cover_letter", "portfolio", "form_answers", "other"] as const;
export type DeliveryItem = { kind: typeof deliveryKinds[number]; description: string; ready: boolean };
export type Application = {
  id: string; vacancy_id: string; observation_id: string; stage: Stage;
  profile_version: string | null; created_at: string; next_action: string | null; due_at: string | null;
  [key: string]: unknown;
};
export type SubmissionMatch = { score: number | null; profile_version: string | null; observation_id: string };

export type ApplicationEvent = {
  id: string; application_id: string; type: string; occurred_at: string; recorded_at: string;
  submission_match?: SubmissionMatch | null;
  actor: "candidate"; notes: string; evidence: string | null; key: string; input_hash: string;
  [key: string]: unknown;
};
export function effectiveEvents(events: ApplicationEvent[]) {
  const corrected = new Set(events.filter(e => e.type === "correction").map(e => e.corrects_event_id));
  return events.filter(e => e.type !== "correction" && !corrected.has(e.id));
}
