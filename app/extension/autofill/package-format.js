export function readPackage(raw) {
  const data = JSON.parse(raw);
  const validText = (value, length) => typeof value === "string" && value.trim().length > 0 && value.length <= length;
  const validVersion = (value) => Number.isSafeInteger(value) && value > 0;
  if (!data || data.schema !== "jobsearch-autofill-v1" || !["es", "en"].includes(data.language) ||
      !validText(data.target, 4096) || !validText(data.vacancy, 1000) ||
      (data.company !== null && typeof data.company !== "string") ||
      (data.cv !== null && !validVersion(data.cv?.version)) ||
      !data.contact || typeof data.contact !== "object" || Array.isArray(data.contact) ||
      !Array.isArray(data.questions)) throw new Error("Formato de paquete inválido.");
  const url = new URL(data.target);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.href !== data.target) {
    throw new Error("URL del paquete inválida.");
  }
  for (const [key, value] of Object.entries(data.contact)) {
    if (!["name", "email", "phone", "linkedin", "github"].includes(key) || !validText(value, 320) || /[\r\n]/.test(value)) {
      throw new Error("Dato de contacto inválido.");
    }
  }
  if (data.questions.some(item => !item || !validText(item.question, 300) ||
      !validText(item.wording, 20_000) || !validVersion(item.version) || typeof item.inCv !== "boolean")) {
    throw new Error("Pregunta o respuesta inválida.");
  }
  return data;
}
