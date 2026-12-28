import { expect, test } from "bun:test"
import { SEARCH_URL, htmlFetch, normalizeLinkedInId } from "../src/helpers"

test("accepts job IDs and URLs only from the supported host", () => {
  for (const value of [" 123456789 ", "urn:li:jobPosting:123456789", "https://www.linkedin.com/jobs/view/123456789"]) {
    expect(normalizeLinkedInId(value)).toBe("123456789")
  }
  expect(normalizeLinkedInId("https://example.org/jobs/view/123456789")).toBeNull()
  expect(normalizeLinkedInId("invalid")).toBeNull()
})

test("bounds retry delays and stops on a non-retryable response", async () => {
  const waits: number[] = []
  const replies = [new Response("", { status: 429, headers: { "Retry-After": "45" } }),
    new Response("", { status: 503, headers: { "Retry-After": "Fri, 01 Jan 2100 00:00:00 GMT" } }),
    new Response("ok")]
  const sleeper = async (ms: number) => { waits.push(ms) }
  expect(await htmlFetch(SEARCH_URL, { maxDelayMs: 100, sleeper, fetcher: async () => replies.shift()! })).toBe("ok")
  expect(waits).toEqual([100, 100])
  await expect(htmlFetch(SEARCH_URL, { sleeper, fetcher: async () => new Response("", { status: 400 }) })).rejects.toThrow("400")
  await expect(htmlFetch(SEARCH_URL, { maxRetries: 0, sleeper, fetcher: async () => new Response("", { status: 503 }) })).rejects.toThrow("503")
  expect(waits).toHaveLength(2)
})
