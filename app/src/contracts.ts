import { createHash, randomUUID } from "node:crypto";
export class AppError extends Error {
  constructor(readonly code: string, message: string = code, readonly status = 400) { super(message); }
}
export const id = () => randomUUID();
export const now = () => new Date().toISOString();
export const hash = (value: unknown) => createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex");
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AppError("INVALID_OBJECT");
  return value as Record<string, unknown>;
}
export function text(value: unknown, field: string, optional = false, max = 100_000): string {
  if (optional && (value === undefined || value === null || value === "")) return "";
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new AppError("INVALID_FIELD", `Revisa el campo ${field}.`);
  return value;
}
export function choice<T extends string>(value: unknown, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) throw new AppError("INVALID_CHOICE");
  return value as T;
}
export function array(value: unknown, max = 1000): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new AppError("INVALID_ARRAY");
  return value;
}
export function strings(value: unknown): string[] { return array(value).map(v => text(v, "reference", false, 300)); }
export function identifier(value: unknown): string {
  const s = text(value, "id", false, 100);
  if (!/^[a-zA-Z0-9_-]+$/.test(s)) throw new AppError("INVALID_ID");
  return s;
}
export function instant(value: unknown): string {
  const s = text(value, "time", false, 40);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(s) || !Number.isFinite(Date.parse(s))) throw new AppError("INVALID_TIME");
  return new Date(s).toISOString();
}
export function safeUrl(value: unknown, optional = false): string | null {
  const raw = text(value, "URL", optional, 4000);
  if (!raw) return null;
  let url: URL;
  try { url = new URL(raw); } catch { throw new AppError("INVALID_URL"); }
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new AppError("INVALID_URL");
  return raw;
}
