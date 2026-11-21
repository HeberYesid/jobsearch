import type { Workspace } from "./workspace";

export type ReportModel = {
  generated_at: string;
  counts: Record<string, number>;
  jobs: unknown[];
  applications: unknown[];
  searches: unknown[];
  ranks: unknown[];
};

export function reportModel(workspace: Workspace): ReportModel {
  const counts = workspace.store.counts();
  return {
    generated_at: new Date().toISOString(),
    counts,
    jobs: workspace.jobs(),
    applications: workspace.store.list("application"),
    searches: workspace.store.list("search_run").slice(-50),
    ranks: workspace.store.list("rank").slice(-50),
  };
}

function escape(value: unknown): string {
  return String(value ?? "").replace(/[&<>\"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

export function renderReportHtml(model: ReportModel): string {
  const rows = Object.entries(model.counts).map(([key, value]) => `<tr><th scope="row">${escape(key)}</th><td>${value}</td></tr>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Job search report</title><style>body{font:16px system-ui,sans-serif;max-width:70rem;margin:2rem auto;padding:0 1rem;color:#17202a}table{border-collapse:collapse}th,td{border:1px solid #ccd;padding:.45rem .7rem;text-align:left}code{word-break:break-word}</style></head><body><h1>Job search report</h1><p>Generated ${escape(model.generated_at)}. This is a descriptive local report; it does not prove causality or submission.</p><table><caption>Record counts</caption><thead><tr><th>Kind</th><th>Count</th></tr></thead><tbody>${rows}</tbody></table><h2>Data snapshot</h2><pre>${escape(JSON.stringify({ jobs: model.jobs, applications: model.applications, searches: model.searches, ranks: model.ranks }, null, 2))}</pre></body></html>`;
}
