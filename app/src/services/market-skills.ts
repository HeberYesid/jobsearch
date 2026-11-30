import { guardPosting } from "./posting-guard";

export const marketCategories = ["technical", "language", "interpersonal"] as const;
export type MarketCategory = typeof marketCategories[number];
export type MarketSkill = { skill: string; label: string; category: MarketCategory };
export type SkillMention = MarketSkill & { phrase: string; excerpt: string; field: "title" | "description" };

type Definition = readonly [skill: string, label: string, ...aliases: string[]];

const vocabulary: Record<MarketCategory, readonly Definition[]> = {
  technical: [
    ["javascript", "JavaScript", "JavaScript", "ECMAScript"],
    ["typescript", "TypeScript", "TypeScript"],
    ["python", "Python", "Python"],
    ["java", "Java", "Java"],
    ["c-sharp", "C#", "C#", "C Sharp"],
    ["cpp", "C++", "C++", "CPP"],
    ["go", "Go", "Golang", "Go language", "Go programming", "lenguaje Go", "programación en Go"],
    ["rust", "Rust", "Rust"],
    ["ruby", "Ruby", "Ruby"],
    ["php", "PHP", "PHP"],
    ["kotlin", "Kotlin", "Kotlin"],
    ["swift", "Swift", "Swift language", "Swift development", "SwiftUI", "desarrollo con Swift"],
    ["scala", "Scala", "Scala"],
    ["sql", "SQL", "SQL", "Structured Query Language"],
    ["html", "HTML", "HTML", "HTML5"],
    ["css", "CSS", "CSS", "CSS3"],
    ["react", "React", "React", "React.js", "ReactJS"],
    ["react-native", "React Native", "React Native"],
    ["angular", "Angular", "Angular", "AngularJS"],
    ["vue", "Vue.js", "Vue.js", "VueJS", "Vue"],
    ["svelte", "Svelte", "Svelte"],
    ["nextjs", "Next.js", "Next.js", "NextJS"],
    ["nuxt", "Nuxt", "Nuxt", "Nuxt.js", "NuxtJS"],
    ["nodejs", "Node.js", "Node.js", "NodeJS", "Node JS"],
    ["express", "Express.js", "Express.js", "ExpressJS"],
    ["nestjs", "NestJS", "NestJS", "Nest.js"],
    ["django", "Django", "Django"],
    ["flask", "Flask", "Flask"],
    ["fastapi", "FastAPI", "FastAPI"],
    ["spring", "Spring", "Spring Boot", "Spring Framework", "Spring MVC"],
    ["dotnet", ".NET", ".NET", "dotnet", "ASP.NET"],
    ["laravel", "Laravel", "Laravel"],
    ["rails", "Ruby on Rails", "Ruby on Rails"],
    ["wordpress", "WordPress", "WordPress"],
    ["aws", "AWS", "AWS", "Amazon Web Services"],
    ["azure", "Azure", "Azure", "Microsoft Azure"],
    ["gcp", "Google Cloud", "GCP", "Google Cloud", "Google Cloud Platform"],
    ["docker", "Docker", "Docker"],
    ["kubernetes", "Kubernetes", "Kubernetes", "K8s"],
    ["terraform", "Terraform", "Terraform"],
    ["linux", "Linux", "Linux"],
    ["git", "Git", "Git"],
    ["github", "GitHub", "GitHub"],
    ["github-actions", "GitHub Actions", "GitHub Actions"],
    ["gitlab", "GitLab", "GitLab"],
    ["jenkins", "Jenkins", "Jenkins"],
    ["postgresql", "PostgreSQL", "PostgreSQL", "Postgres"],
    ["mysql", "MySQL", "MySQL"],
    ["sqlite", "SQLite", "SQLite"],
    ["sql-server", "SQL Server", "SQL Server", "MSSQL"],
    ["mongodb", "MongoDB", "MongoDB", "Mongo DB"],
    ["redis", "Redis", "Redis"],
    ["kafka", "Kafka", "Kafka", "Apache Kafka"],
    ["graphql", "GraphQL", "GraphQL"],
    ["rest-api", "API REST", "REST API", "REST APIs", "RESTful API", "RESTful APIs", "API REST", "APIs REST", "API RESTful", "APIs RESTful", "RESTful"],
    ["microservices", "Microservicios", "microservices", "microservice architecture", "microservicio", "microservicios"],
    ["ci-cd", "CI/CD", "CI/CD", "CI CD", "continuous integration", "continuous delivery", "continuous deployment", "integración continua", "entrega continua", "despliegue continuo"],
    ["unit-testing", "Pruebas unitarias", "unit testing", "unit tests", "pruebas unitarias", "test unitarios"],
    ["automated-testing", "Automatización de pruebas", "automated testing", "test automation", "pruebas automatizadas", "automatización de pruebas"],
    ["playwright", "Playwright", "Playwright"],
    ["selenium", "Selenium", "Selenium"],
    ["jest", "Jest", "Jest"],
    ["cypress", "Cypress", "Cypress"],
    ["power-bi", "Power BI", "Power BI", "PowerBI"],
    ["tableau", "Tableau", "Tableau"],
    ["excel", "Excel", "Microsoft Excel", "MS Excel", "Excel avanzado", "advanced Excel"],
    ["data-analysis", "Análisis de datos", "data analysis", "análisis de datos"],
    ["data-engineering", "Ingeniería de datos", "data engineering", "ingeniería de datos"],
    ["etl", "ETL", "ETL", "extract transform load", "extracción transformación y carga"],
    ["machine-learning", "Machine learning", "machine learning", "aprendizaje automático"],
    ["deep-learning", "Deep learning", "deep learning", "aprendizaje profundo"],
    ["llm", "Modelos de lenguaje (LLM)", "LLM", "LLMs", "large language model", "large language models", "modelos de lenguaje de gran tamaño"],
    ["pytorch", "PyTorch", "PyTorch"],
    ["tensorflow", "TensorFlow", "TensorFlow"],
    ["pandas", "pandas", "pandas"],
    ["scrum", "Scrum", "Scrum"],
    ["kanban", "Kanban", "Kanban"],
    ["figma", "Figma", "Figma"],
    ["tailwind", "Tailwind CSS", "Tailwind CSS", "TailwindCSS", "Tailwind"],
  ],
  language: [
    ["english", "Inglés", "English", "inglés"],
    ["spanish", "Español", "Spanish", "español", "castellano"],
    ["portuguese", "Portugués", "Portuguese", "portugués"],
    ["french", "Francés", "French", "francés"],
    ["german", "Alemán", "German", "alemán"],
    ["italian", "Italiano", "Italian", "italiano"],
    ["mandarin", "Mandarín", "Chinese Mandarin", "Mandarin Chinese", "Mandarin", "chino mandarín"],
    ["japanese", "Japonés", "Japanese", "japonés"],
  ],
  interpersonal: [
    ["communication", "Comunicación", "communication", "comunicación", "communication skills", "written communication", "verbal communication", "effective communication", "clear communication", "habilidades de comunicación", "comunicación escrita", "comunicación verbal", "comunicación efectiva", "comunicación clara", "comunicación asertiva"],
    ["teamwork", "Trabajo en equipo", "teamwork", "team player", "work in a team", "trabajo en equipo", "trabajar en equipo", "colaboración en equipo"],
    ["cross-functional-collaboration", "Colaboración interfuncional", "cross-functional collaboration", "cross functional collaboration", "colaboración interfuncional", "colaboración multidisciplinaria", "colaboración transversal"],
    ["problem-solving", "Resolución de problemas", "problem solving", "problem-solving", "resolución de problemas", "solución de problemas"],
    ["adaptability", "Adaptabilidad", "adaptability", "adaptabilidad", "capacidad de adaptación"],
    ["leadership", "Liderazgo", "leadership", "liderazgo", "team lead", "lead a team", "liderar equipos"],
    ["critical-thinking", "Pensamiento crítico", "critical thinking", "pensamiento crítico"],
    ["time-management", "Gestión del tiempo", "time management", "gestión del tiempo", "manejo del tiempo"],
    ["attention-to-detail", "Atención al detalle", "attention to detail", "atención al detalle", "atención a los detalles"],
    ["active-listening", "Escucha activa", "active listening", "escucha activa"],
    ["stakeholder-management", "Gestión de partes interesadas", "stakeholder management", "gestión de partes interesadas", "gestión de stakeholders"],
    ["mentoring", "Mentoría", "mentorship", "mentoring", "mentoría"],
    ["autonomy", "Autonomía", "work independently", "self-directed", "trabajo autónomo", "trabajar de forma autónoma"],
  ],
};

export function foldMarketText(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function phrasePattern(phrase: string): string {
  return foldMarketText(phrase).split(" ")
    .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
}

const catalog = marketCategories.flatMap(category => vocabulary[category].map(([skill, label, ...aliases]) => ({ skill, label, category, aliases })));
const glossary = new Map(catalog.map(({ skill, label, category }) => [skill, { skill, label, category }]));
const aliases = new Map(catalog.flatMap(skill => skill.aliases.map(alias => [foldMarketText(alias), glossary.get(skill.skill)!] as const)));
const matcher = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${[...aliases.keys()]
  .sort((a, b) => b.length - a.length).map(phrasePattern).join("|")})(?![\\p{L}\\p{N}_])`, "gu");

export function findMarketSkill(value: string): MarketSkill | undefined {
  const normalized = foldMarketText(value.trim());
  return glossary.get(normalized) ?? aliases.get(normalized);
}

/** Evidence is an exact substring of the cleaned title or description. */
export function extractMarketSkills(title: string, description: string): SkillMention[] {
  const skills = new Map<string, SkillMention>();
  for (const [field, value] of [["title", title], ["description", description]] as const) {
    for (const line of guardPosting(value).cleanedText.split(/\r?\n/)) {
      // Keep offsets in the original text so matches preserve accents and capitalization.
      let folded = "";
      const starts: number[] = [], ends: number[] = [];
      for (const character of line.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
        const replacement = foldMarketText(character[0]);
        for (let i = 0; i < replacement.length; i++) {
          starts.push(character.index);
          ends.push(character.index + character[0].length);
        }
        folded += replacement;
      }
      folded = folded.replace(/https?:\/\/[^\s)<>]+/gi, url => " ".repeat(url.length));
      for (const match of folded.matchAll(matcher)) {
        const skill = aliases.get(match[0].replace(/\s+/g, " "))!;
        if (skills.has(skill.skill)) continue;
        const start = starts[match.index]!, end = ends[match.index + match[0].length - 1]!;
        const before = line.slice(Math.max(0, start - 200), start);
        const after = line.slice(end, end + 200);
        // Mantén la oración del anuncio. Un punto interior de Node.js o .NET no es un separador.
        const preceding = [...before.matchAll(/[.!?](?=\s)/gu)].at(-1);
        const ending = /[.!?](?=\s|$)/u.exec(after);
        const left = preceding ? before.slice(preceding.index + 1) : before;
        const excerpt = `${left}${line.slice(start, end)}${ending ? after.slice(0, ending.index + 1) : after}`.trim();
        skills.set(skill.skill, { ...skill, phrase: line.slice(start, end), excerpt, field });
      }
    }
  }
  return [...skills.values()];
}
