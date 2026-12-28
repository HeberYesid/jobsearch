import { portalTests } from "../../../../../tools/cli_contract";
import { main } from "../src/cli";
portalTests(main, { id: "https://www.flexjobs.com/remote-jobs/example-engineer",
  search: await Bun.file(new URL("./fixtures/search.html", import.meta.url)).text(),
  detail: await Bun.file(new URL("./fixtures/detail.html", import.meta.url)).text() });
