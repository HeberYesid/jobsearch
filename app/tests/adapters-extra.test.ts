import { expect, test } from "bun:test";
import { normalize } from "../src/acquisition/adapters";

test("Hacker News retains comment provenance and separates the application link", () => {
  const [item] = normalize("hackernews", { comments: [{ id: "id/1", text: "A".repeat(180) + "\nApply here: https://example.org/jobs/1." }] });
  expect(item?.title).toHaveLength(160);
  expect(item?.url).toContain("id%2F1");
  expect(item?.apply_url).toBe("https://example.org/jobs/1");
  expect(normalize("hackernews", [{description:"<b>Backend</b>"}])[0]?.title).toBe("Backend");
  for (const bad of [{}, [{}], [{ text: "" }]]) expect(() => normalize("hackernews", bad)).toThrow();
});
test("rejects unrelated portal URLs and invalid records", () => {
  expect(() => normalize("remoteok", [{ position:"Dev", id:"a", url:"https://example.org/a" }])).toThrow();
  expect(() => normalize("remotive", {jobs:[{title:"Dev",description:"job",id:2,url:"https://example.org"}]})).toThrow();
  expect(normalize("remotive", {jobs:[{title:"Dev",description:"job",id:2,url:"https://remotive.com/jobs/2",company_name:"Test",publication_date:"2026-01-01",candidate_required_location:"Anywhere"}]})[0]?.source_id).toBe("2");
});
