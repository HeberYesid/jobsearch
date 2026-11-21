import { afterEach, describe, expect, test } from "bun:test";
import { runSearch } from "../src/commands/search";
import { htmlFetch, parseJobCards, parseJobDetail, jobageToTPR, workTypeFlag } from "../src/helpers";

const originalFetch = globalThis.fetch;
const originalStdoutWrite = process.stdout.write;

function searchCard(id: string, title: string): string {
  return `<li>
    <div data-entity-urn="urn:li:jobPosting:${id}">
      <a class="base-card__full-link" href="https://www.linkedin.com/jobs/view/${id}"></a>
      <h3 class="base-search-card__title">${title}</h3>
    </div>
  </li>`;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.stdout.write = originalStdoutWrite;
});

describe("runSearch", () => {
  test("--limit 0 emits zero results", async () => {
    globalThis.fetch = (async () => new Response(searchCard("123456", "Engineer"))) as typeof fetch;

    let stdout = "";
    process.stdout.write = ((chunk: string | Uint8Array) => {
      stdout += chunk.toString();
      return true;
    }) as typeof process.stdout.write;

    const code = await runSearch({
      location: "Bogotá, Colombia",
      jobage: 9999,
      page: 1,
      limit: 0,
      format: "json",
    });

    expect(code).toBe(0);
    expect(JSON.parse(stdout).results).toHaveLength(0);
  });

  test("parses job cards from HTML", () => {
    const html = searchCard("4426311357", "Senior Backend Engineer");
    const cards = parseJobCards(html);
    expect(cards).toHaveLength(1);
    expect(cards[0].id).toBe("4426311357");
    expect(cards[0].title).toBe("Senior Backend Engineer");
    expect(cards[0].url).toBe("https://www.linkedin.com/jobs/view/4426311357");
  });

  test("malformed cards are skipped", () => {
    const html = `<div data-entity-urn="urn:li:jobPosting:999">no title here</div>`;
    const cards = parseJobCards(html);
    expect(cards).toHaveLength(0);
  });

  test("hidden and invisible card text is removed without losing visible title", () => {
    const cards = parseJobCards(searchCard("4426311357", "<span hidden>Hidden label</span>Visible \u200bBackend"));
    expect(cards.map(card => card.title)).toEqual(["Visible Backend"]);
  });
});

test("preserves paragraph and line breaks in job descriptions", () => {
  const html = '<div class="show-more-less-html__markup"><p>First paragraph</p><p>Second paragraph<br>Next line</p></div>';
  expect(parseJobDetail(html, "4426311357").description).toBe("First paragraph\nSecond paragraph\nNext line");
});

test("rejects redirects without following them", async () => {
  const modes: Array<RequestRedirect | undefined> = [];
  const result = htmlFetch("https://www.linkedin.com/jobs/", {
    fetcher: async (_input, init) => {
      modes.push(init?.redirect);
      return Response.redirect("https://www.linkedin.com/jobs/view/4426311357");
    },
  });
  await expect(result).rejects.toThrow("LinkedIn redirects are not followed");
  expect(modes).toEqual(["manual"]);
});

describe("jobageToTPR", () => {
  test("converts days to seconds string", () => {
    expect(jobageToTPR(7)).toBe("r604800");
    expect(jobageToTPR(30)).toBe("r2592000");
  });

  test("returns null for 0 or 9999+", () => {
    expect(jobageToTPR(0)).toBeNull();
    expect(jobageToTPR(9999)).toBeNull();
  });
});

describe("workTypeFlag", () => {
  test("maps remote/hybrid/onsite", () => {
    expect(workTypeFlag("remote")).toBe("2");
    expect(workTypeFlag("hybrid")).toBe("3");
    expect(workTypeFlag("onsite")).toBe("1");
    expect(workTypeFlag("on-site")).toBe("1");
  });

  test("returns null for undefined/unknown", () => {
    expect(workTypeFlag(undefined)).toBeNull();
    expect(workTypeFlag("unknown")).toBeNull();
  });
});
