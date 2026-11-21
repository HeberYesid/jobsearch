export type Theme = "system" | "light" | "dark";
export const themeKey = "jobsearch-theme";
export function parseTheme(value: string | null): Theme {
  return value === "light" || value === "dark" ? value : "system";
}

export function initializeTheme() {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')!;
  const choice = document.querySelector<HTMLSelectElement>("#theme-choice")!;
  const system = matchMedia("(prefers-color-scheme: dark)");
  let current = parseTheme(meta.content);
  const apply = (theme: Theme) => {
    current = theme;
    choice.value = theme;
    meta.content = theme === "system" ? "light dark" : theme;
    const dark = theme === "dark" || (theme === "system" && system.matches);
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = dark ? "#141922" : "#f5f6f8";
    choice.options[0]!.textContent = `Automático (${system.matches ? "oscuro" : "claro"})`;
  };
  choice.addEventListener("change", () => {
    const theme = parseTheme(choice.value);
    apply(theme);
    try { if (theme === "system") localStorage.removeItem(themeKey); else localStorage.setItem(themeKey, theme); } catch { /* La selección sigue funcionando sin persistencia. */ }
  });
  system.addEventListener("change", () => apply(current));
  window.addEventListener("storage", event => {
    if (event.key === themeKey || event.key === null) apply(parseTheme(event.newValue));
  });
  apply(current);
}
