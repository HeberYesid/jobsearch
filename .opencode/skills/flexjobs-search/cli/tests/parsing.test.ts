import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { cleanHtml, parseDetail, parseJobCards } from "../src/helpers.js"

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")

describe("flexjobs parsing", () => {
  test("parses public cards and leaves missing company null", () => {
    const jobs = parseJobCards(fixture("search.html"))
    expect(jobs).toHaveLength(2)
    expect(jobs[0]).toMatchObject({ title: "Senior Engineer", company: "Example Co", location: "Remote", workMode: "remote" })
    expect(jobs[1].company).toBeNull()
  })

  test("parses detail and cleans html", () => {
    const job = parseDetail(fixture("detail.html"), "https://www.flexjobs.com/remote-jobs/example-engineer")
    expect(job).toMatchObject({ title: "Senior Engineer", description: "Build reliable systems.", applyUrl: "https://www.flexjobs.com/remote-jobs/example-engineer" })
    expect(cleanHtml("<p>Héllo &amp; 你好</p>")).toBe("Héllo & 你好")
  })

  test("malformed markup returns an empty list", () => {
    expect(parseJobCards("<html><li class=job>no title</li></html>")).toEqual([])
  })
})
