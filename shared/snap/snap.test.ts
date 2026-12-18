import { describe, expect, it } from "vitest";
import type { SceneObject } from "../types/scene";
import { nearestWall, snapPoint } from "./snap";

const wall: SceneObject = {
  id: "w1", levelId: "L0", type: "wall",
  start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2, height: 2.7,
};

describe("snapPoint", () => {
  it("prefers endpoints over everything else", () => {
    const r = snapPoint({ x: 0.1, y: 0.1 }, [wall], { grid: 0.5 });
    expect(r).toEqual({ point: { x: 0, y: 0 }, kind: "endpoint" });
  });

  it("snaps to midpoints, then edges", () => {
    expect(snapPoint({ x: 2.05, y: 0.1 }, [wall]).kind).toBe("midpoint");
    const e = snapPoint({ x: 1, y: 0.1 }, [wall]);
    expect(e.kind).toBe("edge");
    expect(e.point).toEqual({ x: 1, y: 0 });
  });

  it("locks to the horizontal/vertical axis of the previous point", () => {
    const r = snapPoint({ x: 3.04, y: 5.1 }, [], { from: { x: 0, y: 5 }, grid: 0.1 });
    expect(r.kind).toBe("axis");
    expect(r.point.y).toBe(5);
    expect(r.point.x).toBeCloseTo(3);
  });

  it("falls back to grid, then to the raw point", () => {
    expect(snapPoint({ x: 7.04, y: 9.97 }, [], { grid: 0.1 }).point).toEqual({ x: 7, y: 10 });
    const raw = { x: 1.234, y: 5.678 };
    expect(snapPoint(raw, [])).toEqual({ point: raw, kind: "none" });
  });

  it("honours extra points such as a polygon's first vertex", () => {
    const r = snapPoint({ x: 9.9, y: 9.9 }, [], { extraPoints: [{ x: 10, y: 10 }] });
    expect(r).toEqual({ point: { x: 10, y: 10 }, kind: "endpoint" });
  });
});

describe("nearestWall", () => {
  it("finds the wall and position along it", () => {
    const hit = nearestWall({ x: 1.5, y: 0.3 }, [wall]);
    expect(hit?.wallId).toBe("w1");
    expect(hit?.along).toBeCloseTo(1.5);
  });

  it("returns null when nothing is close", () => {
    expect(nearestWall({ x: 1, y: 3 }, [wall])).toBeNull();
  });
});
