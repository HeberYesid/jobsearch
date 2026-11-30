export const displayTime = (value: string | null) => value ? new Date(value).toLocaleString("es-CO", { timeZone: "America/Bogota" }) : "Sin definir";

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node;
}

export function disclosure(caption: string, ...contents: Node[]) {
  const details = el("details");
  details.append(el("summary", caption), ...contents);
  return details;
}

export function action(text: string, run: () => void) {
  const button = el("button", text);
  button.type = "button";
  button.addEventListener("click", run);
  return button;
}

export function marketError(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? `${fallback} ${error.message}` : fallback;
}
