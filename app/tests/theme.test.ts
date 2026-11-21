import { expect, test } from "bun:test";
import { parseTheme } from "../src/ui/theme";

test("la apariencia solo acepta temas explícitos válidos y usa el sistema por defecto", () => {
  expect(parseTheme("dark")).toBe("dark");
  expect(parseTheme("light")).toBe("light");
  for (const value of [null, "system", "", "invalid", "DARK"]) expect(parseTheme(value)).toBe("system");
});
