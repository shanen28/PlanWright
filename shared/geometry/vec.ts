import type { Vec2 } from "../types/scene";

export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const length = (a: Vec2): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec2, b: Vec2): number => length(sub(a, b));
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => add(a, scale(sub(b, a), t));
/** Closest point on segment ab to p; `t` is the distance from a along the segment. */
export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number } {
  const ab = sub(b, a);
  const len = length(ab);
  if (len < 1e-12) return { point: a, t: 0 };
  const t = Math.min(len, Math.max(0, dot(sub(p, a), ab) / len));
  return { point: add(a, scale(ab, t / len)), t };
}

/** Left-hand perpendicular (rotate +90°). */
export const perp = (a: Vec2): Vec2 => ({ x: -a.y, y: a.x });

/** Unit vector; returns {0,0} for a zero-length input. */
export function normalize(a: Vec2): Vec2 {
  const l = length(a);
  return l < 1e-12 ? { x: 0, y: 0 } : scale(a, 1 / l);
}
