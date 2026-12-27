import { portalTests } from "../../../../../tools/cli_contract";
import { main } from "../src/cli";
portalTests(main, { location: "Remote", id: "123456789", flags: ["--remote", "remote", "--jobage", "7", "--page", "2"],
  search: '<li><div data-entity-urn="urn:li:jobPosting:123456789"><a class="base-card__full-link" href="https://www.linkedin.com/jobs/view/123456789"></a><h3 class="base-search-card__title">Data Engineer</h3></div></li>',
  detail: '<h1 class="topcard__title">Data Engineer</h1><div class="show-more-less-html__markup"><p>Build APIs</p></div>' });
