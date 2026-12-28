import { portalTests } from "../../../../../tools/cli_contract";
import { main } from "../src/cli";
const id = "data-engineer";
const body = JSON.stringify({ data: [{ id, links: { public_url: "https://example.org/jobs/" + id },
  attributes: { title: "Data Engineer", description: "<p>Build APIs</p>", description_headline: "Work remotely",
    countries: ["CO"], category_name: "Data", min_salary: 1000, max_salary: 2000,
    remote: true, remote_modality: "fully_remote", published_at: Math.floor(Date.now()/1000),
    company: { data: { id: 1 } }, tags: { data: [{ id: 3 }] }, perks: [] } }],
  meta: { page: 1, per_page: 1, total_pages: 1 } });
portalTests(main, { id, search: body, detail: body, flags: ["--jobage", "7", "--modality", "remote"],
  company: JSON.stringify({ data: { attributes: { name: "Acme" } } }) });
