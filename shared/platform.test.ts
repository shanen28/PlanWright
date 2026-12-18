import { describe, expect, it } from "vitest";
import {
  analyzeTopology, applyOps, emptyScene, mergeScenes, migrateScene, objectBounds, renderPlanSvg,
  resolveRoof, sceneWindow, verifyScene, type Scene, type SceneObject,
} from "./index";

const wall = (id: string, x1: number, y1: number, x2: number, y2: number, levelId = "L0"): SceneObject => ({
  id, levelId, type: "wall", start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.2, height: 2.7,
});
const sceneOf = (...objs: SceneObject[]): Scene => {
  const s = emptyScene();
  for (const o of objs) s.objects[o.id] = o;
  return s;
};
const box = [wall("a", 0, 0, 4, 0), wall("b", 4, 0, 4, 3), wall("c", 4, 3, 0, 3), wall("d", 0, 3, 0, 0)];

describe("migrateScene", () => {
  it("upgrades v1 documents", () => {
    const r = migrateScene({ schemaVersion: 1, levels: [{ id: "L0", name: "G", elevation: 0 }], objects: {} });
    expect(r.ok && r.scene.schemaVersion).toBe(2);
  });
  it("rejects future, missing and malformed versions", () => {
    expect(migrateScene({ schemaVersion: 99 }).ok).toBe(false);
    expect(migrateScene({}).ok).toBe(false);
    expect(migrateScene(null).ok).toBe(false);
    expect(migrateScene({ schemaVersion: 1, levels: [], objects: {} }).ok).toBe(false);
  });
});

describe("catalog rules", () => {
  it("flags unknown materials and catalog items", () => {
    const s = sceneOf({ ...wall("w", 0, 0, 1, 0), material: "unobtainium" } as SceneObject, {
      id: "f", levelId: "L0", type: "furniture", catalogId: "nope", position: { x: 0, y: 0 }, rotationDeg: 0, size: { w: 1, d: 1, h: 1 },
    });
    expect(verifyScene(s).map((i) => i.code).sort()).toEqual(["unknown-catalog", "unknown-material"]);
    expect(verifyScene(sceneOf({ ...wall("w", 0, 0, 1, 0), material: "brick" } as SceneObject))).toEqual([]);
  });
});

describe("applyOps", () => {
  it("adds, updates and removes without mutating the input", () => {
    const base = sceneOf(wall("a", 0, 0, 4, 0));
    const r = applyOps(base, [
      { op: "add", object: wall("b", 4, 0, 4, 3) },
      { op: "update", id: "a", patch: { thickness: 0.3 } },
      { op: "add_level", level: { id: "L1", name: "First", elevation: 3 } },
    ]);
    expect(r.ok).toBe(true);
    expect(Object.keys(r.scene.objects).sort()).toEqual(["a", "b"]);
    expect(r.scene.levels).toHaveLength(2);
    expect(base.objects["a"]).toMatchObject({ thickness: 0.2 });
    expect(Object.keys(base.objects)).toEqual(["a"]);
  });

  it("reports op errors and leaves the scene untouched", () => {
    const base = sceneOf(wall("a", 0, 0, 4, 0));
    const r = applyOps(base, [{ op: "remove", id: "ghost" }, { op: "add", object: wall("a", 0, 0, 1, 0) }, { nope: 1 }]);
    expect(r.ok).toBe(false);
    expect(r.opErrors.map((e) => e.code).sort()).toEqual(["bad-op", "duplicate-id", "unknown-id"]);
    expect(r.scene).toBe(base);
  });

  it("reports only issues the ops introduced", () => {
    const door = (offset: number): SceneObject => ({
      id: "d", levelId: "L0", type: "opening", kind: "door", wallId: "a", offset, width: 0.9, height: 2.1, sill: 0,
    });
    const ok = applyOps(sceneOf(wall("a", 0, 0, 4, 0)), [{ op: "add", object: door(1) }]);
    expect(ok.ok).toBe(true);
    const bad = applyOps(sceneOf(wall("a", 0, 0, 4, 0)), [{ op: "add", object: door(3.8) }]);
    expect(bad.ok).toBe(false);
    expect(bad.newIssues.map((i) => i.code)).toContain("opening-overflow");
  });

  it("removing a wall removes its openings; identity fields cannot be patched", () => {
    const s = sceneOf(wall("a", 0, 0, 4, 0), {
      id: "d", levelId: "L0", type: "opening", kind: "door", wallId: "a", offset: 1, width: 0.9, height: 2.1, sill: 0,
    });
    expect(Object.keys(applyOps(s, [{ op: "remove", id: "a" }]).scene.objects)).toEqual([]);
    const r = applyOps(s, [{ op: "update", id: "a", patch: { id: "zzz", type: "slab", thickness: 0.4 } }]);
    expect(r.scene.objects["a"]).toMatchObject({ id: "a", type: "wall", thickness: 0.4 });
  });

  it("removes levels with their contents but never the last one", () => {
    const s = sceneOf(wall("a", 0, 0, 1, 0), wall("b", 0, 0, 1, 0, "L1"));
    s.levels.push({ id: "L1", name: "F", elevation: 3 });
    expect(Object.keys(applyOps(s, [{ op: "remove_level", id: "L1" }]).scene.objects)).toEqual(["a"]);
    expect(applyOps(emptyScene(), [{ op: "remove_level", id: "L0" }]).opErrors[0]?.code).toBe("last-level");
  });
});

describe("mergeScenes", () => {
  const base = sceneOf(wall("a", 0, 0, 4, 0), wall("b", 0, 0, 0, 3));

  it("takes non-overlapping changes from both sides", () => {
    const ours = applyOps(base, [{ op: "update", id: "a", patch: { thickness: 0.3 } }]).scene;
    const theirs = applyOps(base, [{ op: "add", object: wall("c", 9, 9, 10, 9) }, { op: "remove", id: "b" }]).scene;
    const m = mergeScenes(base, ours, theirs);
    expect(m.conflicts).toEqual([]);
    expect(Object.keys(m.scene.objects).sort()).toEqual(["a", "c"]);
    expect(m.scene.objects["a"]).toMatchObject({ thickness: 0.3 });
  });

  it("keeps ours and reports a conflict when both change the same object differently", () => {
    const ours = applyOps(base, [{ op: "update", id: "a", patch: { height: 3 } }]).scene;
    const theirs = applyOps(base, [{ op: "update", id: "a", patch: { height: 4 } }]).scene;
    const m = mergeScenes(base, ours, theirs);
    expect(m.conflicts).toEqual([{ kind: "object", id: "a", kept: "ours" }]);
    expect(m.scene.objects["a"]).toMatchObject({ height: 3 });
  });

  it("is not a conflict when both sides make the identical change", () => {
    const edit = applyOps(base, [{ op: "update", id: "a", patch: { height: 3 } }]).scene;
    expect(mergeScenes(base, edit, edit).conflicts).toEqual([]);
  });
});

describe("analysis", () => {
  it("finds a closed loop and no dead ends in a rectangle of walls", () => {
    const t = analyzeTopology(sceneOf(...box), "L0");
    expect(t.closedLoops).toHaveLength(1);
    expect(t.deadEnds).toEqual([]);
    expect(t.nodes).toHaveLength(4);
  });

  it("reports dead ends when a corner is left open", () => {
    const t = analyzeTopology(sceneOf(...box.slice(0, 3)), "L0");
    expect(t.closedLoops).toEqual([]);
    expect(t.deadEnds).toHaveLength(2);
  });

  it("queries a plan-view window, including openings of included walls", () => {
    const s = sceneOf(...box, wall("far", 50, 50, 54, 50), {
      id: "d", levelId: "L0", type: "opening", kind: "door", wallId: "a", offset: 1, width: 0.9, height: 2.1, sill: 0,
    });
    const ids = sceneWindow(s, { min: { x: -1, y: -1 }, max: { x: 5, y: 4 } }).map((o) => o.id).sort();
    expect(ids).toEqual(["a", "b", "c", "d"]);
    expect(objectBounds(box[0]!)).toEqual({ min: { x: -0.1, y: -0.1 }, max: { x: 4.1, y: 0.1 } });
  });

  it("renders a plan SVG with every object", () => {
    const svg = renderPlanSvg(sceneOf(...box), "L0");
    expect(svg.startsWith("<svg")).toBe(true);
    for (const id of ["a", "b", "c", "d"]) expect(svg).toContain(`data-id="${id}"`);
  });
});

describe("resolveRoof", () => {
  it("makes a gable along the longer side with the right ridge height", () => {
    const r = resolveRoof([{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 4 }, { x: 0, y: 4 }], 30);
    expect(r.ridgeHeight).toBeCloseTo(2 * Math.tan(Math.PI / 6), 6);
    expect(r.triangles).toHaveLength(6);
    const [a, b] = r.ridge;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(8, 6);
  });

  it("orients triangles outward (sloped faces point up)", () => {
    const r = resolveRoof([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 8 }, { x: 0, y: 8 }], 35);
    for (const [p, q, s] of r.triangles.slice(0, 4)) {
      const nz = (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x);
      expect(nz).toBeGreaterThan(0);
    }
  });
});
