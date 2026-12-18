import type { Level, Scene, SceneObject } from "../types/scene";

export interface Conflict {
  kind: "object" | "level";
  id: string;
  /** Which side's value was kept in the merged scene. */
  kept: "ours";
}

export interface MergeResult {
  scene: Scene;
  conflicts: Conflict[];
}

/** Deterministic JSON (sorted keys) so structurally equal values compare equal. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}
const same = (a: unknown, b: unknown) => stable(a) === stable(b);

/** Three-way merge of one keyed collection; `undefined` means absent. */
function mergeMap<T>(base: Record<string, T>, ours: Record<string, T>, theirs: Record<string, T>, kind: Conflict["kind"]) {
  const out: Record<string, T> = {};
  const conflicts: Conflict[] = [];
  for (const id of new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])) {
    const b = base[id], o = ours[id], t = theirs[id];
    let pick: T | undefined;
    if (same(o, t)) pick = o;
    else if (same(o, b)) pick = t; // only they changed it
    else if (same(t, b)) pick = o; // only we changed it
    else { pick = o; conflicts.push({ kind, id, kept: "ours" }); } // both changed differently
    if (pick !== undefined) out[id] = pick;
  }
  return { out, conflicts };
}

/**
 * Object-level three-way merge: an object changed on one side takes that change; changed differently
 * on both sides is a conflict and our version wins. Finer-grained (per-field) merging is not attempted.
 * The merged result is not verified; run it through the verifier before accepting it.
 */
export function mergeScenes(base: Scene, ours: Scene, theirs: Scene): MergeResult {
  const byId = (ls: readonly Level[]) => Object.fromEntries(ls.map((l) => [l.id, l]));
  const objs = mergeMap<SceneObject>(base.objects, ours.objects, theirs.objects, "object");
  const lvls = mergeMap<Level>(byId(base.levels), byId(ours.levels), byId(theirs.levels), "level");
  const levels = Object.values(lvls.out);
  return {
    scene: { ...ours, levels: levels.length ? levels : ours.levels, objects: objs.out },
    conflicts: [...objs.conflicts, ...lvls.conflicts],
  };
}
