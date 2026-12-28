// Keep the published wording, including currency and period when present.
export function boardSalary(value: unknown, description: string): string | null {
  if (typeof value === "string" && value.trim()) return value.trim().slice(0, 280);
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    const bounds = [row.salary_from ?? row.min, row.salary_to ?? row.max]
      .filter(v => typeof v === "number" && Number.isFinite(v));
    if (bounds.length) return [row.salary_currency ?? row.currency, [...new Set(bounds)].join("–"),
      row.interval].filter(v => typeof v === "string" && v.trim()).join(" ").slice(0, 280);
  }
  return description.match(/^[ \t]*(?:salary range|salary|salario|rango salarial)[ \t]*:[ \t]*(\S[^\n]{0,249})/imu)?.[1]?.trim() || null;
}
