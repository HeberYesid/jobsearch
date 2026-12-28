import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { AppError, hash, id, identifier, now } from "../contracts";
import { Store } from "./database";
import { Workspace } from "../services/workspace";
import type { Profile } from "../domain/profile";
import type { Artifact } from "../services/documents";
import type { RenderReport } from "../services/pdf";

type Manifest = { id: string; created_at: string; counts: Record<string, number>; hashes: Record<string, string> };
function inventory(root: string, sub = ""): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const name of readdirSync(join(root, sub))) {
    const path = join(root, sub, name), stat = lstatSync(path);
    if (stat.isSymbolicLink()) throw new AppError("BACKUP_SYMLINK_REJECTED");
    if (stat.isDirectory()) Object.assign(hashes, inventory(root, join(sub, name)));
    else if (stat.isFile()) hashes[relative(root, path).replaceAll("\\", "/")] = new Bun.CryptoHasher("sha256").update(readFileSync(path)).digest("hex");
  }
  return hashes;
}
export function createBackup(store: Store, backupRoot: string): Manifest {
  const backupId = id(), destination = join(backupRoot, backupId), data = join(destination, "data");
  const counts = store.counts();
  mkdirSync(destination, { recursive: true });
  store.offlineSnapshot(() => {
    cpSync(store.directory, data, { recursive: true, filter: path => {
      if (lstatSync(path).isSymbolicLink()) throw new AppError("BACKUP_SYMLINK_REJECTED");
      return !["owner.lock", "app.sqlite-wal", "app.sqlite-shm"].includes(relative(store.directory, path));
    } });
  });
  const manifest = { id: backupId, created_at: now(), counts, hashes: inventory(data) };
  writeFileSync(join(destination, "manifest.json"), JSON.stringify(manifest, null, 2), { flag: "wx" });
  return manifest;
}
export function verifyBackup(backupRoot: string, backupId: string) {
  identifier(backupId);
  const backup = join(backupRoot, backupId), data = join(backup, "data");
  if (!existsSync(join(backup, "manifest.json"))) throw new AppError("BACKUP_NOT_FOUND");
  const manifest = JSON.parse(readFileSync(join(backup, "manifest.json"), "utf8")) as Manifest;
  const actual = inventory(data);
  if (hash(Object.entries(actual).sort(([a], [b]) => a.localeCompare(b))) !== hash(Object.entries(manifest.hashes).sort(([a], [b]) => a.localeCompare(b)))) throw new AppError("BACKUP_HASH_MISMATCH");
  const restored = join(backupRoot, `verification-${id()}`);
  cpSync(data, restored, { recursive: true });
  let store: Store | undefined;
  try {
    store = new Store(restored);
    const w = new Workspace(store), counts = store.counts();
    const profiles = store.list<Profile>("profile").map(p => w.profile(p.id));
    const retainedValid = profiles.every(p => p.evidence.every(e => e.availability === "retained" || !e.retain_approved));
    if (hash(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))) !== hash(Object.entries(manifest.counts).sort(([a], [b]) => a.localeCompare(b)))) throw new AppError("BACKUP_COUNT_MISMATCH");
    const artifactIssues: { id: string; code: string }[] = [];
    const verifyFile = (id: string, path: string, expected: string, binary: boolean) => {
      const file = resolve(restored, path), rel = relative(restored, file);
      if (isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`)) { artifactIssues.push({ id, code: "ARTIFACT_PATH_REJECTED" }); return; }
      try {
        const data = readFileSync(file), actual = binary ? new Bun.CryptoHasher("sha256").update(data).digest("hex") : hash(data.toString("utf8"));
        if (actual !== expected) artifactIssues.push({ id, code: "ARTIFACT_HASH_MISMATCH" });
      } catch { artifactIssues.push({ id, code: "ARTIFACT_UNAVAILABLE" }); }
    };
    for (const a of store.list<Artifact>("artifact")) verifyFile(a.id, a.relative_path, a.file_hash, false);
    for (const r of store.list<RenderReport>("artifact_render")) if (r.pdf_relative_path && r.pdf_hash) verifyFile(r.id, r.pdf_relative_path, r.pdf_hash, true);
    return { hashes_valid: true, counts, retained_evidence_valid: retainedValid, artifacts_valid: artifactIssues.length === 0, artifact_issues: artifactIssues,
      external_only_evidence: profiles.flatMap(p => p.evidence).filter(e => e.availability === "external_only").map(e => ({ id: e.id, availability: "unavailable_external_source_not_restored" })) };
  } finally { store?.close(); rmSync(restored, { recursive: true, force: true }); }
}
