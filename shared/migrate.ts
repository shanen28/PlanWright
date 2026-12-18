import { SCHEMA_VERSION, Scene } from "./types/scene";

/** One step per version bump: migrations[n] upgrades a version-n document to n+1. */
const migrations: Record<number, (doc: Record<string, unknown>) => Record<string, unknown>> = {
  // v1 → v2: added optional `material` fields and the `furniture` object type; nothing to rewrite.
  1: (doc) => ({ ...doc, schemaVersion: 2 }),
};

export type MigrateResult = { ok: true; scene: Scene; from: number } | { ok: false; error: string };

/** Upgrades any supported older document to the current schema and validates it. */
export function migrateScene(input: unknown): MigrateResult {
  if (typeof input !== "object" || input === null) return { ok: false, error: "scene must be an object" };
  let doc = input as Record<string, unknown>;
  const from = doc.schemaVersion;
  if (typeof from !== "number" || !Number.isInteger(from)) return { ok: false, error: "missing schemaVersion" };
  if (from > SCHEMA_VERSION) return { ok: false, error: `scene is from a newer schema (v${from})` };
  for (let v = from; v < SCHEMA_VERSION; v++) {
    const step = migrations[v];
    if (!step) return { ok: false, error: `no migration from v${v}` };
    doc = step(doc);
  }
  const parsed = Scene.safeParse(doc);
  return parsed.success
    ? { ok: true, scene: parsed.data, from }
    : { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}
