import { describe, expect, it } from "vitest";
import { emptyScene, exportDxf, type Scene, type SceneObject } from "../index";

const wall: SceneObject = { id: "w1", levelId: "L0", type: "wall", start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2, height: 2.7 };

/** DXF is alternating code/value lines; parse into pairs. */
function pairs(dxf: string): [number, string][] {
  const l = dxf.trim().split("\n");
  const out: [number, string][] = [];
  for (let i = 0; i < l.length; i += 2) out.push([Number(l[i]), l[i + 1]!]);
  return out;
}

describe("exportDxf", () => {
  it("is a well-formed DXF with a layer table and EOF", () => {
    const p = pairs(exportDxf(emptyScene()));
    expect(p[0]).toEqual([0, "SECTION"]);
    expect(p.at(-1)).toEqual([0, "EOF"]);
    expect(p.filter(([c, v]) => c === 0 && v === "SECTION")).toHaveLength(3);
    expect(p.filter(([c, v]) => c === 0 && v === "ENDSEC")).toHaveLength(3);
  });

  it("writes a wall as a closed 4-vertex polyline on its level's layer", () => {
    const s: Scene = emptyScene();
    s.objects["w1"] = wall;
    const p = pairs(exportDxf(s));
    expect(p).toContainEqual([8, "Ground_WALLS"]);
    expect(p.filter(([c, v]) => c === 0 && v === "VERTEX")).toHaveLength(4);
    expect(p).toContainEqual([70, "1"]); // closed flag
    expect(p).toContainEqual([2, "Ground_WALLS"]); // declared in the layer table
  });

  it("puts doors and windows on their own layers and uses the level elevation as Z", () => {
    const s: Scene = emptyScene();
    s.levels.push({ id: "L1", name: "First floor", elevation: 3 });
    s.objects["w2"] = { ...wall, id: "w2", levelId: "L1" } as SceneObject;
    s.objects["d1"] = { id: "d1", levelId: "L1", type: "opening", kind: "door", wallId: "w2", offset: 1, width: 0.9, height: 2.1, sill: 0 };
    const p = pairs(exportDxf(s));
    expect(p).toContainEqual([8, "First_floor_DOORS"]); // names are sanitised
    expect(p).toContainEqual([30, "3.0000"]);
    const line = p.findIndex(([c, v]) => c === 0 && v === "LINE");
    expect(p[line + 2]).toEqual([10, "1.0000"]);
    expect(p[line + 5]).toEqual([11, "1.9000"]);
  });
});
