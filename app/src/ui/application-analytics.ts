import type { applicationAnalytics } from "../services/application-analytics";
import { action, disclosure, displayTime, el } from "./elements";

type Analytics = ReturnType<typeof applicationAnalytics>;
type Summary = Analytics["overall"];

const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

function table(caption: string, rows: (Summary & { label: string })[]) {
  const table = el("table");
  table.append(el("caption", caption));
  const head = el("thead"), headings = el("tr"), body = el("tbody");
  for (const label of ["Grupo", "Envíos", "Ventana completa", "Entrevistas", "Mediana hasta respuesta"]) {
    const cell = el("th", label);
    cell.scope = "col";
    headings.append(cell);
  }
  head.append(headings);
  table.append(head, body);
  for (const row of rows) {
    const line = el("tr"), name = el("th", row.label);
    name.scope = "row";
    line.append(name);
    const rate = row.interview_rate;
    const fraction = `${rate.numerator}/${rate.denominator}`;
    const interviews = !rate.denominator ? "Sin muestra" : rate.percent === null ? `${fraction} · muestra pequeña` : `${fraction} · ${number.format(rate.percent)} %`;
    const response = !row.replies ? "Sin respuestas" : row.median_response_days === null ? "Muestra pequeña" : `${number.format(row.median_response_days)} días`;
    for (const value of [row.submitted, row.mature, interviews, `${response} (${row.replies} respuestas)`]) line.append(el("td", String(value)));
    body.append(line);
  }
  return table;
}

export function analyticsView(report: Analytics, openMarket: (month: string) => void, openApplications: () => void) {
  const panel = el("section");
  panel.append(el("h2", "Entrevistas y tiempos de respuesta"),
    el("p", `Cada envío cuenta una vez. Las tasas incluyen los envíos con ${report.maturity_days} días de observación y resultados dentro de esa ventana. La mediana usa solo primeras respuestas registradas en la ventana. Se requiere una muestra de ${report.minimum_sample} para mostrar un porcentaje o una mediana.`),
    el("p", "Las diferencias entre grupos describen tus registros. Cada grupo puede mezclar empresas y perfiles de vacante distintos."),
    table("Cohorte seleccionada", [{ label: "Total", ...report.overall }]));
  const captions = { source: "Por fuente de la vacante", family: "Por familia de cargo", language: "Por idioma de la vacante", cv: "Por CV declarado en el envío" };
  for (const key of Object.keys(captions) as (keyof typeof captions)[]) {
    const rows = report.segments[key];
    panel.append(disclosure(captions[key], rows.length ? table(captions[key], rows) : el("p", "Todavía no hay envíos en esta cohorte.")));
  }

  const week = report.weekly, market = week.market;
  const weekly = el("section");
  weekly.append(el("h2", "Informe semanal"),
    el("p", `Envíos nuevos en los últimos siete días de la cohorte: ${week.recent_submissions}. Desde ${displayTime(week.from_exclusive)} hasta ${displayTime(report.as_of)}.`),
    el("p", `Envíos que cumplieron la ventana esta semana: remitidos después de ${displayTime(week.mature_from_exclusive)} y hasta ${displayTime(week.mature_to)}.`),
    table("Envíos que cumplieron la ventana esta semana", [{ label: "Total", ...week.newly_mature }]));
  const recommendations = el("ul");
  for (const item of week.recommendations) recommendations.append(el("li", item));
  weekly.append(el("h3", "Próximos pasos"), recommendations);
  if (week.follow_up.length) {
    const followUp = el("ul");
    for (const item of week.follow_up) followUp.append(el("li", `${item.role} · ${displayTime(item.submitted_at)}`));
    weekly.append(disclosure("Envíos para revisar", followUp, action("Abrir Postulaciones", openApplications)));
  }
  weekly.append(el("h3", "Habilidades para revisar en Mercado"),
    el("p", `${market.month} · ${market.total} vacantes en la muestra local.${market.partial ? " Mes parcial." : ""} Las menciones dan contexto para explorar habilidades del perfil.`));
  if (!market.profile_available) weekly.append(el("p", "Aprueba un perfil con evidencia utilizable para identificar habilidades sin registrar."));
  else if (!market.gaps.length) weekly.append(el("p", "El top de habilidades técnicas de esta muestra no contiene brechas registrables."));
  else {
    const gaps = el("ul");
    for (const gap of market.gaps) gaps.append(el("li", `${gap.label} · ${gap.count}/${market.total} vacantes`));
    weekly.append(gaps);
  }
  weekly.append(action("Consultar muestra y brechas en Mercado", () => openMarket(market.month)));
  panel.append(weekly);
  return panel;
}
