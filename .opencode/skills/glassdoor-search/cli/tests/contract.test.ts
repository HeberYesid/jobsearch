import { portalTests } from "../../../../../tools/cli_contract";
import { main } from "../src/cli";
portalTests(main, { location: "Remote", id: "135792468",
  search: await Bun.file(new URL("../fixtures/embedded-json.html", import.meta.url)).text(),
  detail: await Bun.file(new URL("../fixtures/detail-dom.html", import.meta.url)).text(),
  flags: ["--remote", "remote", "--jobage", "7", "--page", "2"] });
