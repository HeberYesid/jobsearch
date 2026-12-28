import { AppError, object, safeUrl } from "../contracts";
import { ashbyJobs, colombiaEligibility, parseAshbyBoard } from "./ashby";
import { ashbyBoardPolicy, companyBoard } from "./registry";
import { companyJobs } from "./technical-feeds";
import type { Job } from "../domain/jobs";
import { workableJobs, workablePublicDocs } from "./workable";
import type { SourceJob } from "./adapters";

export type BoardProvider = "ashby" | "greenhouse" | "lever" | "lever-eu" | "workable";
export type BoardSource = { provider: BoardProvider; slug: string };

export function parseWatchedSource(value: unknown) {
  const url = new URL(safeUrl(value)!);
  if (url.origin === "https://jobs.ashbyhq.com") return { provider: "ashby" as const, ...parseAshbyBoard(value) };
  const providers: Record<string, BoardProvider> = {
    "boards.greenhouse.io": "greenhouse", "job-boards.greenhouse.io": "greenhouse",
    "jobs.lever.co": "lever", "jobs.eu.lever.co": "lever-eu",
    "apply.workable.com": "workable",
  };
  const provider = Object.hasOwn(providers, url.hostname) ? providers[url.hostname] : undefined;
  const slug = url.pathname.match(/^\/([a-z\d][a-z\d_-]{0,99})\/?$/i)?.[1];
  if (!provider || !slug || url.origin !== `https://${url.hostname}` || url.search || url.hash) {
    throw new AppError("INVALID_BOARD_URL", "Usa el enlace HTTPS directo al tablero público de Ashby, Greenhouse, Lever o Workable.");
  }
  return { provider, slug: slug.toLowerCase(), url: `${url.origin}/${slug.toLowerCase()}` };
}

export function watchedPolicy({ provider, slug }: BoardSource) {
  if (provider === "ashby") return { ...ashbyBoardPolicy, endpoint: ashbyBoardPolicy.endpoint + encodeURIComponent(slug) };
  if (provider === "workable") return { ...ashbyBoardPolicy, id: provider, name: "Workable", attribution: "Workable",
    endpoint: `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}?details=true`, domains: ["apply.workable.com"],
    policy_url: workablePublicDocs, reviewed_at: "2026-12-27", cache_ms: 21_600_000, board_cooldown_ms: 21_600_000,
    board_daily_attempts: 4, chosen_daily_attempts: 80 };
  const board = companyBoard(provider, provider === "greenhouse" ? "Greenhouse" : "Lever", provider === "greenhouse" ? "Greenhouse" : "Lever", encodeURIComponent(slug), provider === "lever-eu");
  return { ...board, attribution: board.provider, cache_ms: board.cooldown_ms, board_cooldown_ms: board.cooldown_ms,
    board_daily_attempts: board.chosen_daily_attempts, cooldown_ms: ashbyBoardPolicy.cooldown_ms, chosen_daily_attempts: 80 };
}

export function watchedJobs({ provider, slug }: BoardSource, payload: unknown): (SourceJob & { publication_basis?: "latest" })[] {
  if (provider === "ashby") return ashbyJobs(slug, payload);
  if (provider === "workable") return workableJobs(slug, payload);
  if (provider === "greenhouse") {
    const { meta, jobs, next, nextPage, hasMore, partial } = object(payload);
    if (next || nextPage || hasMore || partial || (meta != null && object(meta).total != null && object(meta).total !== (Array.isArray(jobs) ? jobs.length : null))) {
      throw new AppError("BOARD_INCOMPLETE_RESPONSE");
    }
  }
  const seen = new Set<string>();
  return companyJobs(provider === "greenhouse" ? "Greenhouse" : "Lever", slug, payload).map(job => {
    if (seen.has(job.source_id)) throw new AppError("BOARD_DUPLICATE_POSTING");
    seen.add(job.source_id);
    const location = job.location ?? "";
    const mode = (job.work_mode ?? (/\b(?:hybrid|híbrido)\b/i.test(location) ? "hybrid" :
      /\b(?:remote|remoto)\b/i.test(location) ? "remote" : undefined)) as Job["work_mode"];
    return { ...job, source_id: `${slug}:${job.source_id}`, work_mode: mode,
      colombia_eligibility: colombiaEligibility([location], job.text, mode) };
  });
}
