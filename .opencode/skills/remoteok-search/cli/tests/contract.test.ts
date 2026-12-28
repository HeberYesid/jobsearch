import { portalTests } from "../../../../../tools/cli_contract";
import { main } from "../src/cli";
const body = JSON.stringify([{ legal: "attribution" }, {
  id: "123456", slug: "data-engineer", position: "Data Engineer", company: "Acme",
  date: new Date().toISOString(), epoch: Math.floor(Date.now()/1000), location: "CO",
  salary_min: 1000, salary_max: 2000, tags: ["Go"], description: "<p>Build APIs</p>"
}]);
portalTests(main, { id: "123456", search: body, detail: body, flags: ["--jobage", "7", "--tags", "go"] });
