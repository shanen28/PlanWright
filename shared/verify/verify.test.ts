import { describe, expect, it } from "vitest";
import { emptyScene, verifyScene, type Scene } from "../index";

function sceneWithWall(): Scene {
  const s = emptyScene();
  s.objects["w1"] = {
    id: "w1", levelId: "L0", type: "wall",
    start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2, height: 2.7,
  };
  return s;
}

describe("verifyScene", () => {
  it("accepts an empty scene", () => {
    expect(verifyScene(emptyScene())).toEqual([]);
  });

  it("rejects malformed input with schema issues", () => {
    expect(verifyScene({ nope: true })[0]?.code).toBe("schema");
  });

  it("flags zero-length walls", () => {
    const s = sceneWithWall();
    const w = s.objects["w1"];
    if (w?.type === "wall") w.end = { x: 0, y: 0 };
    expect(verifyScene(s).map((i) => i.code)).toContain("zero-length-wall");
  });

  it("accepts a door that fits and flags one that overflows", () => {
    const s = sceneWithWall();
    s.objects["d1"] = {
      id: "d1", levelId: "L0", type: "opening", kind: "door",
      wallId: "w1", offset: 1, width: 0.9, height: 2.1, sill: 0,
    };
    expect(verifyScene(s)).toEqual([]);
    const d = s.objects["d1"];
    if (d?.type === "opening") d.offset = 3.5;
    expect(verifyScene(s).map((i) => i.code)).toContain("opening-overflow");
  });

  it("flags overlapping openings, bad outlines and steep stairs", () => {
    const s = sceneWithWall();
    const door = { levelId: "L0", type: "opening", kind: "door", wallId: "w1", width: 1, height: 2.1, sill: 0 } as const;
    s.objects["d1"] = { ...door, id: "d1", offset: 0.5 };
    s.objects["d2"] = { ...door, id: "d2", offset: 1 };
    s.objects["r1"] = {
      id: "r1", levelId: "L0", type: "room", name: "",
      outline: [{ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 2, y: 0 }, { x: 0, y: 2 }],
    };
    s.objects["s1"] = { id: "s1", levelId: "L0", type: "stair", start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, width: 1, rise: 3 };
    const codes = verifyScene(s).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["openings-overlap", "bad-outline", "stair-uncomfortable"]));
  });

  it("flags openings with a missing host", () => {
    const s = emptyScene();
    s.objects["d1"] = {
      id: "d1", levelId: "L0", type: "opening", kind: "window",
      wallId: "ghost", offset: 0, width: 1, height: 1, sill: 0.9,
    };
    expect(verifyScene(s).map((i) => i.code)).toContain("missing-host");
  });
});
