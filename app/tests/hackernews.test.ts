import { expect, test } from "bun:test";
import { normalize } from "../src/acquisition/adapters";

test("Hacker News hiring comments retain comment identity and optional application links", () => {
  const jobs = normalize("hackernews", [
    { id: 123, time: 1794398400, text: "Synthetic Labs | Backend engineer | Remote\nApply: https://jobs.example.test/backend" },
    { id: 124, time: 1794398400, text: "Another company | Backend engineer | Remote" },
  ]);
  expect(jobs[0]).toMatchObject({ source_id: "123", url: "https://news.ycombinator.com/item?id=123", apply_url: "https://jobs.example.test/backend" });
  expect(jobs[1]).toMatchObject({ source_id: "124", apply_url: null });
});

test("application links tolerate separators and strip trailing punctuation", () => {
  for (const prefix of ["Apply here - ", "Apply at: ", "Apply "]) {
    const text = prefix + "https://example.org/jobs/42).,;";
    expect(normalize("hackernews", [{ text }])[0]?.apply_url).toBe("https://example.org/jobs/42");
  }
  expect(normalize("hackernews", [{ text: "Apply" + " ".repeat(10000) + "later" }])[0]?.apply_url).toBeNull();
});
