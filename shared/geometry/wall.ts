import type { Vec2 } from "../types/scene";
import { add, dist, lerp, normalize, perp, scale, sub } from "./vec";

interface WallLike {
  start: Vec2;
  end: Vec2;
  thickness: number;
}
interface OpeningLike {
  offset: number;
  width: number;
}

export const wallLength = (w: WallLike): number => dist(w.start, w.end);

/** Point on the wall centreline at distance `d` from the start. */
export function pointAlongWall(w: WallLike, d: number): Vec2 {
  const len = wallLength(w);
  return len < 1e-12 ? w.start : lerp(w.start, w.end, d / len);
}

/** Counter-clockwise rectangle footprint of the wall: start-right, end-right, end-left, start-left. */
export function wallFootprint(w: WallLike): [Vec2, Vec2, Vec2, Vec2] {
  const dir = normalize(sub(w.end, w.start));
  const half = scale(perp(dir), w.thickness / 2);
  return [sub(w.start, half), sub(w.end, half), add(w.end, half), add(w.start, half)];
}

/** Centreline segment covered by an opening. */
export function openingSpan(w: WallLike, o: OpeningLike): { from: Vec2; to: Vec2 } {
  return { from: pointAlongWall(w, o.offset), to: pointAlongWall(w, o.offset + o.width) };
}

/** True when two openings on the same wall overlap along its length. */
export function openingsOverlap(a: OpeningLike, b: OpeningLike): boolean {
  return a.offset < b.offset + b.width - 1e-9 && b.offset < a.offset + a.width - 1e-9;
}
