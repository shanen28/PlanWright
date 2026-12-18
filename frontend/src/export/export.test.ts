import { beforeAll, describe, expect, it } from "vitest";
import { Box3, Mesh, Vector3 } from "three";
import { emptyScene, type Scene, type SceneObject } from "@planwright/shared";
import { buildExportScene } from "./buildExportScene";
import { exportScene, hasExportableGeometry } from "./exporters";

// GLTFExporter reads blobs with FileReader, which Node lacks.
beforeAll(() => {
  if (typeof FileReader !== "undefined") return;
  class NodeFileReader {
    result: ArrayBuffer | null = null;
    onloadend: null | (() => void) = null;
    readAsArrayBuffer(blob: Blob) {
      void blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.(); });
    }
    readAsDataURL(blob: Blob) {
      void blob.arrayBuffer().then((b) => {
        this.result = `data:${blob.type};base64,${Buffer.from(b).toString("base64")}` as unknown as ArrayBuffer;
        this.onloadend?.();
      });
    }
  }
  (globalThis as unknown as { FileReader: unknown }).FileReader = NodeFileReader;
});

const wall: SceneObject = {
  id: "w1", levelId: "L0", type: "wall", start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2, height: 2.7,
};
const opening = (id: string, kind: "door" | "window", offset: number, width: number, height: number, sill: number): SceneObject => ({
  id, levelId: "L0", type: "opening", kind, wallId: "w1", offset, width, height, sill,
});

function sceneWith(...objs: SceneObject[]): Scene {
  const s = emptyScene();
  for (const o of objs) s.objects[o.id] = o;
  return s;
}

/** Enclosed volume of all meshes via signed tetrahedra, in world space. */
function volume(root: ReturnType<typeof buildExportScene>): number {
  let v = 0;
  root.traverse((n) => {
    if (!(n instanceof Mesh)) return;
    const g = n.geometry.index ? n.geometry.toNonIndexed() : n.geometry;
    const p = g.getAttribute("position");
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld);
      b.fromBufferAttribute(p, i + 1).applyMatrix4(n.matrixWorld);
      c.fromBufferAttribute(p, i + 2).applyMatrix4(n.matrixWorld);
      v += a.dot(b.clone().cross(c)) / 6;
    }
  });
  return Math.abs(v);
}

describe("buildExportScene", () => {
  it("exports a plain wall as a solid of the right volume", () => {
    expect(volume(buildExportScene(sceneWith(wall)))).toBeCloseTo(4 * 2.7 * 0.2, 4);
  });

  it("cuts a door (notch) and a window (hole) out of the wall", () => {
    const s = sceneWith(wall, opening("d1", "door", 0.5, 0.9, 2.1, 0), opening("n1", "window", 2, 1.2, 1.2, 0.9));
    const expected = 4 * 2.7 * 0.2 - 0.9 * 2.1 * 0.2 - 1.2 * 1.2 * 0.2;
    expect(volume(buildExportScene(s))).toBeCloseTo(expected, 4);
  });

  it("handles a door flush with the wall end", () => {
    const s = sceneWith(wall, opening("d1", "door", 0, 0.9, 2.1, 0));
    expect(volume(buildExportScene(s))).toBeCloseTo(4 * 2.7 * 0.2 - 0.9 * 2.1 * 0.2, 4);
  });

  it("places walls along plan y on world -z, at level elevation", () => {
    const along: SceneObject = { ...wall, start: { x: 0, y: 0 }, end: { x: 0, y: 4 } };
    const s = sceneWith(along);
    s.levels.push({ id: "L1", name: "First", elevation: 3 });
    s.objects["w2"] = { ...along, id: "w2", levelId: "L1" } as SceneObject;
    const box = new Box3().setFromObject(buildExportScene(s));
    // Plan y (north) becomes world -z, so a wall along +y runs from z = 0 to z = -4.
    expect(box.max.z).toBeCloseTo(0, 3);
    expect(box.min.z).toBeCloseTo(-4, 3);
    expect(box.max.y).toBeCloseTo(3 + 2.7, 3);
  });

  it("hangs slabs below their level", () => {
    const slab: SceneObject = {
      id: "s1", levelId: "L0", type: "slab", thickness: 0.2,
      outline: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }],
    };
    const root = buildExportScene(sceneWith(slab));
    const box = new Box3().setFromObject(root);
    expect(box.min.y).toBeCloseTo(-0.2, 4);
    expect(box.max.y).toBeCloseTo(0, 4);
    expect(box.min.z).toBeCloseTo(-3, 4);
    expect(volume(root)).toBeCloseTo(12 * 0.2, 4);
  });

  it("builds stairs that reach their full rise", () => {
    const stair: SceneObject = { id: "t1", levelId: "L0", type: "stair", start: { x: 0, y: 0 }, end: { x: 4.2, y: 0 }, width: 1, rise: 3 };
    const box = new Box3().setFromObject(buildExportScene(sceneWith(stair)));
    expect(box.max.y).toBeCloseTo(3, 4);
    expect(box.max.x).toBeCloseTo(4.2, 4);
  });

  it("skips empty levels", () => {
    expect(buildExportScene(emptyScene()).children).toHaveLength(0);
    expect(hasExportableGeometry(emptyScene())).toBe(false);
    expect(hasExportableGeometry(sceneWith(wall))).toBe(true);
  });
});

describe("exportScene", () => {
  const scene = sceneWith(wall, opening("d1", "door", 1, 0.9, 2.1, 0));

  it("writes a valid GLB", async () => {
    const buf = new Uint8Array(await (await exportScene(scene, "glb")).arrayBuffer());
    expect(String.fromCharCode(...buf.slice(0, 4))).toBe("glTF");
    expect(new DataView(buf.buffer).getUint32(8, true)).toBe(buf.byteLength); // header length matches
  });

  it("writes OBJ with vertices and faces", async () => {
    const text = await (await exportScene(scene, "obj")).text();
    expect(text).toMatch(/^v /m);
    expect(text).toMatch(/^f /m);
  });

  it("writes binary STL whose triangle count matches its size", async () => {
    const buf = await (await exportScene(scene, "stl")).arrayBuffer();
    const tris = new DataView(buf).getUint32(80, true);
    expect(tris).toBeGreaterThan(12);
    expect(buf.byteLength).toBe(84 + tris * 50);
  });
});

describe("roof, furniture and materials", () => {
  it("exports a roof above the walls and furniture as a box", () => {
    const roof: SceneObject = { id: "r1", levelId: "L0", type: "roof", pitchDeg: 30, outline: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 4 }, { x: 0, y: 4 }] };
    const sofa: SceneObject = { id: "f1", levelId: "L0", type: "furniture", catalogId: "sofa-3", position: { x: 1, y: 1 }, rotationDeg: 0, size: { w: 2, d: 1, h: 1 } };
    const root = buildExportScene(sceneWith(wall, roof, sofa));
    const names: string[] = [];
    root.traverse((n) => { if (n.name.startsWith("roof:") || n.name.startsWith("furniture:")) names.push(n.name); });
    expect(names).toEqual(["roof:r1", "furniture:sofa-3:f1"]);
    const roofBox = new Box3().setFromObject(root.getObjectByName("roof:r1")!);
    expect(roofBox.min.y).toBeCloseTo(2.7, 4);
    expect(roofBox.max.y).toBeCloseTo(2.7 + 2 * Math.tan(Math.PI / 6), 4);
  });

  it("applies catalog materials to walls", () => {
    const root = buildExportScene(sceneWith({ ...wall, material: "brick" } as SceneObject));
    const m = (root.getObjectByName("wall:w1") as Mesh).material as unknown as { name: string; color: { getHexString(): string } };
    expect(m.name).toBe("brick");
    expect(m.color.getHexString()).toBe("a4523b");
  });

  it("exports DXF as text", async () => {
    const text = await (await exportScene(sceneWith(wall), "dxf")).text();
    expect(text).toContain("Ground_WALLS");
    expect(text.trim().endsWith("EOF")).toBe(true);
  });
});

describe("handedness", () => {
  it("does not mirror the plan: an L-shaped slab keeps its notch on the correct side", () => {
    // L-shape whose missing corner is the north-east quadrant (large x, large y).
    const l: SceneObject = {
      id: "s1", levelId: "L0", type: "slab", thickness: 0.2,
      outline: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 4 }, { x: 0, y: 4 }],
    };
    const root = buildExportScene(sceneWith(l));
    const mesh = root.getObjectByName("slab:s1") as Mesh;
    const p = mesh.geometry.getAttribute("position");
    const v = new Vector3();
    // The east edge's top end is the plan point (4, 2): north is -z, so it must sit at world z = -2, never +2.
    const hit = (x: number, z: number) =>
      Array.from({ length: p.count }, (_, i) => v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).clone())
        .some((q) => Math.abs(q.x - x) < 1e-3 && Math.abs(q.z - z) < 1e-3);
    expect(hit(4, -2)).toBe(true);
    expect(hit(4, 2)).toBe(false);
  });
});
