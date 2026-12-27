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

function evolution(report: Analytics) {
  const panel = el("section"), controls = el("fieldset");
  controls.append(el("legend", "Configurar gráfico"));
  const period = el("select"), metric = el("select");
  period.add(new Option("Semanal", "week"));
  period.add(new Option("Mensual", "month"));
  metric.add(new Option("Envíos", "sent"));
  metric.add(new Option("Tasa de entrevistas", "rate"));
  const periodLabel = el("label", "Frecuencia "), metricLabel = el("label", "Métrica ");
  periodLabel.append(period);
  metricLabel.append(metric);
  controls.append(periodLabel, metricLabel);
  const graph = el("div"), status = el("p");
  status.setAttribute("role", "status");
  function render() {
    const periods = report.periods[period.value === "month" ? "month" : "week"];
    const rate = metric.value === "rate";
    const maximum = rate ? 100 : Math.max(1, ...periods.map(row => row.submitted));
    const list = el("ul", undefined, "analytics-bars");
    for (const row of periods) {
      const value = rate ? row.observation_complete ? row.interview_rate.percent : null : row.submitted;
      const description = value === null
        ? row.observation_complete ? "Muestra insuficiente" : "Seguimiento en curso"
        : `${number.format(value)}${rate ? " %" : " envíos"}`;
      const item = el("li", `${row.label} · ${description}`);
      if (value !== null) {
        const bar = el("span", undefined, "analytics-bar");
        bar.setAttribute("aria-hidden", "true");
        bar.style.inlineSize = `${value / maximum * 100}%`;
        item.append(bar);
      }
      list.append(item);
    }
    const comparable = periods.filter(row => !rate || row.observation_complete && row.interview_rate.percent !== null);
    const [previous, current] = comparable.slice(-2);
    status.textContent = previous && current
      ? `${previous.label} frente a ${current.label}. Cambio: ${number.format(rate ? current.interview_rate.percent! - previous.interview_rate.percent! : current.submitted - previous.submitted)} ${rate ? "puntos porcentuales" : "envíos"}.`
      : "Se requieren dos periodos comparables para calcular el cambio.";
    graph.replaceChildren(periods.length ? list : el("p", "El filtro no contiene periodos completos."));
    if (periods.length) graph.append(table("Datos por periodo", periods.map(row => row.observation_complete ? row : {
      ...row, label: row.label + " · seguimiento en curso",
      interview_rate: { ...row.interview_rate, percent: null }, median_response_days: null,
    })));
  }
  period.addEventListener("change", render);
  metric.addEventListener("change", render);
  render();
  panel.append(el("h3", "Evolución de postulaciones"),
    el("p", "Hasta ocho semanas de lunes a domingo o meses calendario completos en Bogotá. Las tasas del gráfico requieren seguimiento completo para todo el periodo."), controls, status, graph);
  return panel;
}

export function analyticsView(report: Analytics, openMarket: (month: string) => void, openApplications: () => void) {
  const panel = el("section");
  panel.append(el("h2", "Entrevistas y tiempos de respuesta"),
    el("p", `Cada envío cuenta una vez. Las tasas incluyen los envíos con ${report.maturity_days} días de observación y resultados dentro de esa ventana. La mediana usa solo primeras respuestas registradas en la ventana. Se requiere una muestra de ${report.minimum_sample} para mostrar un porcentaje o una mediana.`),
    el("p", "Las diferencias entre grupos describen tus registros. Cada grupo puede mezclar empresas y perfiles de vacante distintos."),
    table("Cohorte seleccionada", [{ label: "Total", ...report.overall }]));
  panel.append(evolution(report));
  const captions = { technologies: "Por tecnología mencionada", modality: "Por modalidad", matching: "Por compatibilidad al registrar el envío", source: "Por fuente de la vacante", family: "Por familia de cargo", language: "Por idioma de la vacante", cv: "Por CV declarado en el envío" };
  for (const key of Object.keys(captions) as (keyof typeof captions)[]) {
    const rows = report.segments[key];
    panel.append(disclosure(captions[key], rows.length ? table(captions[key], rows) : el("p", "Todavía no hay envíos en esta cohorte.")));
  }

  panel.append(el("p", "Un envío puede aparecer en varias tecnologías. La compatibilidad usa el puntaje guardado con el envío."));
  const evidence = el("ul");
  for (const { action, higher, lower, difference_points } of report.comparisons) {
    const describe = (row: typeof higher) => `${row.label} (${row.interview_rate.numerator}/${row.interview_rate.denominator})`;
    evidence.append(el("li", `${action} Entrevistas observadas: ${describe(higher)} frente a ${describe(lower)}. Diferencia de ${number.format(difference_points)} puntos porcentuales.`));
  }
  panel.append(el("h3", "Recomendaciones basadas en tus resultados"),
    report.comparisons.length ? evidence : el("p", `Registra más resultados. El informe compara grupos conocidos con al menos ${report.minimum_sample} envíos maduros por grupo y una diferencia de 10 puntos porcentuales o más.`));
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
