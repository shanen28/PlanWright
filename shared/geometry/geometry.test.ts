import { describe, expect, it } from "vitest";
import {
  area, centroid, isComfortable, isSimple, openingsOverlap, pointAlongWall, pointInPolygon,
  resolveStair, signedArea, wallFootprint, wallLength,
} from "./index";

const square = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }];
const bowtie = [{ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 2, y: 0 }, { x: 0, y: 2 }];

describe("polygon", () => {
  it("computes area, winding and centroid", () => {
    expect(area(square)).toBeCloseTo(12);
    expect(signedArea(square)).toBeGreaterThan(0);
    expect(signedArea([...square].reverse())).toBeLessThan(0);
    expect(centroid(square).x).toBeCloseTo(2);
    expect(centroid(square).y).toBeCloseTo(1.5);
  });

  it("tests point containment", () => {
    expect(pointInPolygon({ x: 1, y: 1 }, square)).toBe(true);
    expect(pointInPolygon({ x: 5, y: 1 }, square)).toBe(false);
  });

  it("detects self-intersection", () => {
    expect(isSimple(square)).toBe(true);
    expect(isSimple(bowtie)).toBe(false);
    expect(isSimple([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }])).toBe(false);
  });
});

describe("wall", () => {
  const w = { start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2 };

  it("builds a CCW footprint of the right size", () => {
    const fp = wallFootprint(w);
    expect(area(fp)).toBeCloseTo(4 * 0.2);
    expect(signedArea(fp)).toBeGreaterThan(0);
  });

  it("locates points and overlaps", () => {
    expect(wallLength(w)).toBe(4);
    expect(pointAlongWall(w, 1).x).toBeCloseTo(1);
    expect(openingsOverlap({ offset: 0, width: 1 }, { offset: 0.5, width: 1 })).toBe(true);
    expect(openingsOverlap({ offset: 0, width: 1 }, { offset: 1, width: 1 })).toBe(false);
  });
});

describe("stair", () => {
  it("resolves a comfortable 3 m rise over 4.2 m run", () => {
    const r = resolveStair({ start: { x: 0, y: 0 }, end: { x: 4.2, y: 0 }, rise: 3 });
    expect(r.steps).toBe(17);
    expect(r.riser).toBeCloseTo(3 / 17);
    expect(r.nosings.at(-1)?.z).toBeCloseTo(3);
    expect(isComfortable(r)).toBe(true);
  });

  it("accepts the upper edge of the comfort range and rejects stairs that are too shallow", () => {
    expect(isComfortable(resolveStair({ start: { x: 0, y: 0 }, end: { x: 4.9, y: 0 }, rise: 3 }))).toBe(true); // 2R+T = 64 cm
    expect(isComfortable(resolveStair({ start: { x: 0, y: 0 }, end: { x: 5.5, y: 0 }, rise: 3 }))).toBe(false); // 2R+T = 68 cm
    expect(isComfortable(resolveStair({ start: { x: 0, y: 0 }, end: { x: 9, y: 0 }, rise: 3 }))).toBe(false); // ramp-like
  });

  it("flags a stair that is too steep", () => {
    const r = resolveStair({ start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, rise: 3 });
    expect(isComfortable(r)).toBe(false);
  });
});
