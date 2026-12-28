import { expect, test } from "bun:test"
import { extractNextData, extractJobRecords, parseJobDetail } from "../src/helpers"

const record = {
  jobListingId: "135792468", title: 'Engineer "{API}"', company: "Example",
  baseSalary: { currency: "USD", value: { minValue: 1200, maxValue: 2500, unitText: "MONTH" } },
  remote: "hybrid", skills: ["TypeScript", "Bun"], description: "Build APIs",
}

test("extracts nested streamed JSON and independent boot data despite malformed fragments", () => {
  const stream = JSON.stringify('0:{bad} ' + JSON.stringify([record]) + ' 1:{broken')
  const html = '<script>self.__next_f.push([1,' + stream + '])</script><script>window.__STATE__ = ' + JSON.stringify(record) + '</script>'
  const values = extractNextData(html)
  expect(values).toContainEqual([record])
  expect(values).toContainEqual(record)
  expect(extractNextData('<script type="application/json">{invalid}</script>')).toEqual([])
})

test("preserves structured salary and skills when the DOM has only partial information", () => {
  const html = '<script type="application/json">' + JSON.stringify([record]) + '</script><h1>Engineer</h1>'
  const detail = parseJobDetail(html, record.jobListingId)
  expect(detail).toMatchObject({ title: record.title, company: "Example", salary: "USD 1200 - 2500 /MONTH", remote: "hybrid" })
  expect(detail.skills).toEqual(record.skills)
  const variants = extractJobRecords([{ ...record, remote: "3", baseSalary: { minimumValue: 100, maximumValue: 200 } }])
  expect(variants[0]).toMatchObject({ remote: "onsite", salary: "100 - 200" })
})
