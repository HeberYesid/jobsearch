export const occupationalScopes = {
  software_development: "Desarrollo de software",
  it_support: "Soporte IT",
  data_analytics: "Análisis de datos",
  quality_assurance: "Pruebas y calidad de software",
  it_infrastructure: "Infraestructura y operaciones IT",
  design: "Diseño",
} as const;

export type OccupationalScope = keyof typeof occupationalScopes;
export const occupationalScopeIds = Object.keys(occupationalScopes) as OccupationalScope[];
