import { expect, test } from "@playwright/test";
// @ts-expect-error The unpacked extension ships directly executable JavaScript.
import { inspectForm } from "../extension/autofill/form.js";

test("previews without filling and only fills selected, unchanged contact fields", async ({ page }) => {
  const target = "http://127.0.0.1:3219/synthetic";
  await page.route(target, route => route.fulfill({
    contentType: "text/html",
    body: `<form onsubmit="throw new Error('Unexpected submission')">
      <label>Full name <input id="name" autocomplete="name"></label>
      <label>Email <input id="email" type="email"></label>
      <label>Phone <input id="phone" type="tel" value="existing"></label>
      <label>National ID <input id="identity"></label>
      <label>CV <input id="cv" type="file"></label>
      <button>Submit</button></form>`,
  }));
  await page.goto(target);
  const run = (operation: string, keys: string[], values = {}) => page.evaluate(
    ({ source, target, operation, keys, values }) => (0, eval)(`(${source})`)(target, "en", keys, operation, "test-preview", values),
    { source: inspectForm.toString(), target, operation, keys, values },
  );
  const keys = ["name", "email", "phone"];
  expect(await run("preview", keys)).toEqual([{ key: "name", label: "Full name" }, { key: "email", label: "Email" }]);
  await expect(page.locator("#name")).toHaveValue("");
  await page.locator("#email").evaluate(input => input.replaceWith(input.cloneNode()));
  expect(await run("apply", ["name", "email"], { name: "Example Person", email: "test@example.invalid" })).toEqual(["name"]);
  await expect(page.locator("#name")).toHaveValue("Example Person");
  await expect(page.locator("#email")).toHaveValue("");
  await expect(page.locator("#phone")).toHaveValue("existing");
  await expect(page.locator("#identity")).toHaveValue("");
  await expect(page.locator("#cv")).toHaveValue("");
});
