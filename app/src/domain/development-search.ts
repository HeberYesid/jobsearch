// Titles vary between employers even when the work is the same.
const families = {
  "fullstack": ["full stack", "fullstack"],
  "backend": ["back end", "backend"],
  "frontend": ["front end", "frontend"],
  "AI engineer": ["ai engineer", "applied ai", "ai software", "ingeniero de ia", "ingeniera de ia", "inteligencia artificial", "ingeniero ia", "ingeniera ia"],
  "desarrollador": ["desarrollador", "desarrolladora", "developer", "software development", "desarrollo de software", "desarrollo web", "ingeniero de desarrollo", "ingeniera de desarrollo"],
  "programador": ["programador", "programadora", "programmer", "analista programador", "programación"],
  "practicante desarrollador": ["software intern", "engineering intern", "practicante de desarrollo", "aprendiz de desarrollo", "pasante de desarrollo", "trainee developer", "prácticas de desarrollo", "practicante de sistemas"],
  "desarrollador junior": ["junior developer", "junior software", "developer jr", "entry level developer", "new grad software"],
  "software engineer": ["software engineer", "ingeniero de software", "ingeniera de software", "software engineering"],
  "machine learning": ["machine learning", "aprendizaje automático", "ml engineer", "ai ml", "ml platform", "ml infrastructure"],
  "data engineer": ["data engineer", "data engineering", "ingeniero de datos", "ingeniera de datos", "ingeniería de datos"],
  "MLOps": ["mlops", "ml ops", "llmops"],
  "LLM": ["llm", "llms", "generative ai", "genai", "ia generativa", "large language model", "nlp engineer", "rag engineer"],
  "platform engineer": ["platform engineer", "ingeniero de plataforma", "ingeniera de plataforma", "infrastructure engineer"],
  "product engineer": ["product engineer", "founding engineer", "forward deployed engineer"],
  "research engineer": ["research engineer", "applied scientist", "deep learning", "computer vision"],
  "mobile engineer": ["mobile engineer", "android engineer", "ios engineer"],
  "web engineer": ["web engineer", "web development", "ingeniería web"],
} as const;
export const developmentKeywords = Object.keys(families);

export function searchableText(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[\s‐‑–—/\-]+/g, " ").trim();
}

export function keywordMatcher(keywords: string[]) {
  const terms = keywords.map(searchableText).filter(Boolean);
  const broad = developmentKeywords.every(term => terms.includes(searchableText(term)));
  const aliases = new Map(Object.entries(families).map(([key, values]) => [searchableText(key), values.map(searchableText)]));
  const expanded = [...new Set(terms.flatMap(term => [term, ...(aliases.get(term) ?? [])]))];
  return (title: string, description: string) => {
    const heading = searchableText(title);
    if (!broad) {
      const full = heading + " " + searchableText(description);
      return terms.some(term => full.includes(term)) || expanded.some(term => heading.includes(term));
    }
    if (/\b(business develop(?:er|ment)|desarrollador[a]? (?:comercial|de negocios)|real estate developer)\b/.test(heading)) return false;
    if (expanded.some(term => heading.includes(term))) return true;
    // Includes titles such as “Practicante SENA” or “Solutions Engineer” only with evidence of technical work.
    return /\b(practicante|aprendiz|pasante|intern|trainee|ingenier[oa]|engineers?)\b/.test(heading)
      && /\b(programaci[oó]n|desarrollo de software|software development|escribir c[oó]digo|write code|desarrollo web|rag|llms?|inference|inferencia|model evaluation|pytorch|typescript)\b/i.test(description);
  };
}
