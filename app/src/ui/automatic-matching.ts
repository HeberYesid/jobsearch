import type { AutoMatch, AutoRequirement } from "../domain/automatic-matching";
import type { MatchDisposition } from "../services/automatic-matching";
import { disclosure, el } from "./elements";

const priorities = { required: "Obligatorio", preferred: "Deseable", unclear: "Prioridad por confirmar" };
const outcomes = { supported: "Sustentado", gap: "Brecha", unknown: "Por confirmar" };
const sources = { text: "Texto", title: "Título", location: "Ubicación", work_mode: "Modalidad", colombia_eligibility: "Elegibilidad Colombia" };

function requirementRow(row: AutoRequirement) {
  const item = el("li");
  item.append(el("strong", `${row.label} · ${priorities[row.priority]} · ${row.blocker ? "Incompatible" : outcomes[row.outcome]}`),
    el("blockquote", row.citation.quote),
    el("p", `Fuente: ${sources[row.citation.field]}. ${row.reason}`));
  if (row.evidence) item.append(el("p", `Perfil aprobado: “${row.evidence.wording}”. ${row.evidence.references.join(" · ")}`));
  return item;
}

export function matchingPanel(match: AutoMatch, disposition: MatchDisposition,
  onDecision: (value: MatchDisposition) => Promise<void>) {
  const panel = el("section");
  panel.append(el("h3", "Coincidencia automática"),
    el("p", match.profile_version
      ? `${match.blocked ? "Incompatibilidad detectada. " : ""}${match.score === null ? "Sin puntaje." : `${match.score}/100 sustentados.`} ${match.coverage.known}/${match.coverage.total} resueltos · ${match.coverage.unknown} por confirmar.`
      : "Aprueba la versión actual de tu perfil para calcular el puntaje."),
    el("p", "Estimación local pendiente de revisión humana."));
  if (match.score_range && match.weighted_coverage.unknown) {
    panel.append(el("p", `Rango según requisitos pendientes: ${match.score_range.minimum}–${match.score_range.maximum}/100. Peso pendiente: ${match.weighted_coverage.unknown}/${match.weighted_coverage.total}.`));
  }
  if (match.requirements.length) {
    const rows = el("ul");
    rows.append(...match.requirements.map(requirementRow));
    panel.append(disclosure("Citas y evidencia de la coincidencia", rows));
  }
  const actions = el("div", undefined, "detail-actions");
  const state = el("p");
  state.setAttribute("role", "status");
  state.textContent = { saved: "Guardada para revisar.", dismissed: "Descartada de Hoy.", undecided: "" }[disposition];
  for (const [value, label] of [
    ["saved", "Guardar para revisar"], ["dismissed", "Descartar de Hoy"], ["undecided", "Quitar decisión"],
  ] as const) {
    if (disposition === value) continue;
    const button = el("button", label);
    button.type = "button";
    button.addEventListener("click", async () => {
      for (const control of actions.querySelectorAll("button")) control.disabled = true;
      try { await onDecision(value); }
      catch (error) { state.textContent = error instanceof Error ? error.message : "No se pudo actualizar la decisión."; }
      finally { for (const control of actions.querySelectorAll("button")) control.disabled = false; }
    });
    actions.append(button);
  }
  panel.append(state, actions);
  return panel;
}
