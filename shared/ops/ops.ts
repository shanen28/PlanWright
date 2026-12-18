import { z } from "zod";
import { Level, Scene, SceneObject } from "../types/scene";
import { verifyScene, type Issue } from "../verify/verify";

/** The only way anything (editor, agent, merge) changes a scene: a list of these. */
export const Op = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add"), object: SceneObject }),
  z.object({ op: z.literal("update"), id: z.string(), patch: z.record(z.string(), z.unknown()) }),
  z.object({ op: z.literal("remove"), id: z.string() }),
  z.object({ op: z.literal("add_level"), level: Level }),
  z.object({ op: z.literal("update_level"), id: z.string(), patch: z.record(z.string(), z.unknown()) }),
  z.object({ op: z.literal("remove_level"), id: z.string() }),
]);
export type Op = z.infer<typeof Op>;

export interface ApplyResult {
  /** Scene after applying every op that could be applied (the input scene if any op failed). */
  scene: Scene;
  /** Problems with the ops themselves (unknown ids, duplicates, bad shape). */
  opErrors: Issue[];
  /** Verifier issues in the resulting scene. */
  issues: Issue[];
  /** Issues present after the ops that were not present before them. */
  newIssues: Issue[];
  ok: boolean;
}

const key = (i: Issue) => `${i.code}|${i.objectId ?? ""}|${i.message}`;

/** Pure and non-mutating: the basis of the verifier's /dry-run and of undoable edits. */
export function applyOps(scene: Scene, ops: readonly unknown[]): ApplyResult {
  const opErrors: Issue[] = [];
  let levels = [...scene.levels];
  let objects: Scene["objects"] = { ...scene.objects };

  ops.forEach((raw, i) => {
    const parsed = Op.safeParse(raw);
    if (!parsed.success) {
      opErrors.push({ code: "bad-op", message: `op ${i}: ${parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ")}` });
      return;
    }
    const op = parsed.data;
    const fail = (code: string, message: string, objectId?: string) =>
      opErrors.push({ code, message: `op ${i}: ${message}`, ...(objectId ? { objectId } : {}) });

    switch (op.op) {
      case "add":
        if (objects[op.object.id]) fail("duplicate-id", `object ${op.object.id} already exists`, op.object.id);
        else objects = { ...objects, [op.object.id]: op.object };
        break;
      case "update": {
        const cur = objects[op.id];
        if (!cur) return fail("unknown-id", `object ${op.id} not found`, op.id);
        const { id: _i, type: _t, ...patch } = op.patch as Record<string, unknown>; // identity is immutable
        objects = { ...objects, [op.id]: { ...cur, ...patch } as SceneObject };
        break;
      }
      case "remove": {
        if (!objects[op.id]) return fail("unknown-id", `object ${op.id} not found`, op.id);
        const next = { ...objects };
        delete next[op.id];
        for (const o of Object.values(next)) if (o.type === "opening" && o.wallId === op.id) delete next[o.id]; // openings die with their wall
        objects = next;
        break;
      }
      case "add_level":
        if (levels.some((l) => l.id === op.level.id)) fail("duplicate-id", `level ${op.level.id} already exists`);
        else levels = [...levels, op.level];
        break;
      case "update_level": {
        if (!levels.some((l) => l.id === op.id)) return fail("unknown-id", `level ${op.id} not found`);
        const { id: _i, ...patch } = op.patch as Record<string, unknown>;
        levels = levels.map((l) => (l.id === op.id ? ({ ...l, ...patch } as Level) : l));
        break;
      }
      case "remove_level": {
        if (!levels.some((l) => l.id === op.id)) return fail("unknown-id", `level ${op.id} not found`);
        if (levels.length === 1) return fail("last-level", "cannot remove the last level");
        levels = levels.filter((l) => l.id !== op.id);
        objects = Object.fromEntries(Object.entries(objects).filter(([, o]) => o.levelId !== op.id));
        break;
      }
    }
  });

  const before = new Set(verifyScene(scene).map(key));
  if (opErrors.length > 0) {
    return { scene, opErrors, issues: [], newIssues: [], ok: false };
  }
  const next: Scene = { ...scene, levels, objects };
  const issues = verifyScene(next);
  const newIssues = issues.filter((x) => !before.has(key(x)));
  return { scene: next, opErrors, issues, newIssues, ok: newIssues.length === 0 };
}
