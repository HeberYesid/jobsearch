import { portalTests } from "../../../../../tools/cli_contract";
import { main } from "../src/cli";
const job = { public_slug: "data-engineer", external_id: "1", url: "https://freehire.dev/jobs/data-engineer",
  title: "Data Engineer", company: "Acme", location: "Remote", description: "Build APIs", skills: ["Go"],
  regions: ["latam"], countries: ["CO"], cities: [], enrichment: {}, posted_at: "2026-07-01T00:00:00Z" };
portalTests(main, { id: job.public_slug, search: JSON.stringify({ data: [job], meta: { total: 1 } }),
  detail: JSON.stringify({ data: job }), flags: ["--facet", "skill=Go", "--region", "latam", "--jobage", "7"] });
