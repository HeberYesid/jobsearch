import { expect, spyOn, test } from "bun:test";
import {
  cleanFeedHtml, runPortal, searchLimits, cleanHtml, detailOptions, fetchPortal, parseFlags, parseIntFlag,
  parseLocationFlags, searchNumbers, withoutTrailingSlashes,
} from "../../tools/portal-runtime";

test("repeated filters preserve order without consuming positional arguments", () => {
  const flags = parseFlags(["detail", "42", "--tag", "go", "--tag", "ts", "--tag", "-l", "EU", "--format", "plain"], "tag", true);
  expect(flags.tag).toEqual(["go", "ts"]);
  expect(flags.location).toBe("EU");
  expect(detailOptions(flags, "missing id")).toEqual({ id: "42", format: "plain" });
  expect(detailOptions(parseFlags(["detail", "1"]), "missing")).toEqual({ id: "1", format: "json" });
  expect(parseIntFlag("page", "11")).toBe(11);
});

test("location flags support aliases, inline values and bounded pagination", () => {
  const flags = parseLocationFlags(["search", "-l=New York", "-q", "C++", "--page=0", "-n", "12", "--help"]);
  expect(flags).toMatchObject({ _: ["search"], location: "New York", query: "C++", help: true });
  expect(searchNumbers(flags)).toEqual({ jobage: 9999, page: 1, limit: 12 });
  expect(searchNumbers(parseLocationFlags(["--jobage", "7"]))).toEqual({ jobage: 7, page: 1, limit: undefined });
});

test("description normalization handles malformed markup and entities", () => {
  expect(cleanHtml("a<br /> b &amp; &#65; &#x42; &#x110000;")).toBe("a\nb & A B");
  expect(cleanHtml("<p> </p>")).toBeNull();
  expect(cleanHtml(null)).toBeNull();
  expect(cleanHtml("<".repeat(50000))).toHaveLength(50000);
  expect(withoutTrailingSlashes("https://example.org/path///")).toBe("https://example.org/path");
});

test("portal requests reject invalid endpoints and retry only temporary failures", async () => {
  const request = (url = "https://example.org") => fetchPortal(url, "fixture", "test-agent");
  const fetchMock = spyOn(globalThis, "fetch");
  try {
    await expect(request("invalid")).rejects.toThrow("invalid request URL");
    await expect(request("http://example.org")).rejects.toThrow("HTTPS");
    await expect(request("https://user@example.org")).rejects.toThrow("credentials");
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response("ok"))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockRejectedValueOnce(new Error("offline"));
    expect(await request()).toBe("ok");
    await expect(request()).rejects.toThrow("404");
    await expect(request()).rejects.toThrow("offline");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  } finally {
    fetchMock.mockRestore();
  }
});

test("feed markup preserves case-sensitive entities and paragraph boundaries", () => {
  expect(cleanFeedHtml("a<br> &AMP; &amp; &#65; &#x42; &#x110000;")).toBe("a\n&AMP; & A B");
  expect(cleanFeedHtml("<p>first</p>second")).toBe("first\nsecond");
  expect(cleanFeedHtml(null)).toBeNull();
});

test("portal dispatch preserves the selected operation, format and exit code", async () => {
  const invoke = (...args: string[]) => runPortal(parseLocationFlags(args), "usage", "missing id",
    ({ id, format }) => Promise.resolve(id === "42" && format === "plain" ? 7 : 1),
    (format) => ({ table: 2, plain: 3, json: 4 })[format]);
  expect(await invoke("detail", "42", "--format=plain")).toBe(7);
  expect(await invoke("search", "--format=table")).toBe(2);
  expect(await invoke("search", "--format=plain")).toBe(3);
  expect(await invoke("search", "--format=invalid")).toBe(4);
  const out = spyOn(process.stdout, "write").mockReturnValue(true);
  const err = spyOn(process.stderr, "write").mockReturnValue(true);
  try {
    expect(await invoke()).toBe(1);
    expect(await invoke("search", "--help")).toBe(0);
    expect(out).toHaveBeenCalledWith("usage");
    expect(await invoke("detail")).toBe(1);
    expect(err).toHaveBeenCalledWith(expect.stringContaining("NO_ID"));
    expect(await invoke("other")).toBe(1);
    expect(err).toHaveBeenCalledWith(expect.stringContaining("BAD_CMD"));
    expect(searchLimits(parseLocationFlags(["--jobage=bad"]))).toBeNull();
    expect(searchLimits(parseLocationFlags(["--limit=bad"]))).toBeNull();
  } finally {
    out.mockRestore();
    err.mockRestore();
  }
  expect(searchLimits(parseLocationFlags([]))).toEqual({ jobage: undefined, limit: undefined });
  expect(searchLimits(parseLocationFlags(["--jobage=3", "-n=10"]))).toEqual({ jobage: 3, limit: 10 });
});
