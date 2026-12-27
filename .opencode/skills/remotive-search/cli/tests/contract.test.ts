import { portalTests } from "../../../../../tools/cli_contract";
import { main } from "../src/cli";
const body = JSON.stringify({ jobs: [{ id: 123456, title: "Data Engineer", company_name: "Acme",
  url: "https://example.org/jobs/123456", publication_date: new Date().toISOString(),
  tags: ["Go"], category: "software-dev", salary: "$2000", candidate_required_location: "CO",
  description: "<p>Build APIs</p>" }] });
portalTests(main, { id: "123456", search: body, detail: body, flags: ["--jobage", "7"] });
