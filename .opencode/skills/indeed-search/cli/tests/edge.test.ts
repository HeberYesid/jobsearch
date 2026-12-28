import { expect, test } from "bun:test"
import { buildSearchUrl, extractEmbeddedJson, isAllowedIndeedHost } from "../src/helpers"

test("search preserves filters, trims whitespace and rejects invalid paging", () => {
  const url = new URL(buildSearchUrl({ location: " Bogotá ", query: " C++ ", remote: "remote", page: 3, jobage: 7 }))
  expect(url.searchParams.get("q")).toBe("C++")
  expect(url.searchParams.get("l")).toBe("Bogotá")
  expect(url.searchParams.get("start")).toBe("20")
  expect(url.searchParams.get("remotejob")).toBe("1")
  expect(() => buildSearchUrl({ location: "Remote", page: 0 })).toThrow()
  expect(() => buildSearchUrl({ location: "Remote", remote: "sometimes" })).toThrow()
  expect(isAllowedIndeedHost(url.href)).toBe(true)
  expect(isAllowedIndeedHost("https://www.indeed.com.example.org/")).toBe(false)
  expect(isAllowedIndeedHost("invalid")).toBe(false)
})

test("recovers nested job data after invalid script fragments with escaped quotes", () => {
  const record = { jobs: [{ title: 'Engineer "{backend}"', skills: ["TS"] }] }
  const other = [{ jobkey: "second" }]
  const html = '<script>window.initial = {bad}; const jobs = ' + JSON.stringify(record) + '; const more = ' + JSON.stringify(other) + '; [}</script>'
  expect(extractEmbeddedJson(html)).toEqual([record, other])
})
