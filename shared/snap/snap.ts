import type { SceneObject, Vec2 } from "../types/scene";
import { closestOnSegment, dist } from "../geometry/vec";

export type SnapKind = "endpoint" | "midpoint" | "edge" | "axis" | "grid" | "none";

export interface SnapResult {
  point: Vec2;
  kind: SnapKind;
}

export interface SnapOptions {
  /** Capture radius in scene units (metres). */
  tolerance?: number;
  /** Grid pitch; omit to disable grid snapping. */
  grid?: number;
  /** Previous point of the shape being drawn; enables horizontal/vertical locking. */
  from?: Vec2;
  /** Extra endpoint candidates, e.g. the first point of a polygon being closed. */
  extraPoints?: readonly Vec2[];
}

type Objects = Record<string, SceneObject> | readonly SceneObject[];

const list = (o: Objects): readonly SceneObject[] => (Array.isArray(o) ? o : Object.values(o));

function segmentsOf(o: SceneObject): [Vec2, Vec2][] {
  if (o.type === "wall" || o.type === "stair") return [[o.start, o.end]];
  if (o.type === "slab" || o.type === "roof" || o.type === "room") {
    return o.outline.map((p, i) => [p, o.outline[(i + 1) % o.outline.length]!]);
  }
  return [];
}

const roundTo = (v: number, step: number) => Math.round(v / step) * step;

/**
 * Snap priority: endpoints → midpoints → edges → horizontal/vertical lock → grid.
 * The first category with a candidate inside `tolerance` wins; within it, the nearest.
 */
export function snapPoint(p: Vec2, objects: Objects, opts: SnapOptions = {}): SnapResult {
  const tol = opts.tolerance ?? 0.25;
  const segs = list(objects).flatMap(segmentsOf);

  const ends: Vec2[] = [...(opts.extraPoints ?? [])];
  const mids: Vec2[] = [];
  for (const [a, b] of segs) {
    ends.push(a, b);
    mids.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }

  const nearest = (pts: readonly Vec2[]): Vec2 | null => {
    let best: Vec2 | null = null;
    let bd = tol;
    for (const q of pts) {
      const d = dist(p, q);
      if (d <= bd) { best = q; bd = d; }
    }
    return best;
  };

  const e = nearest(ends);
  if (e) return { point: e, kind: "endpoint" };
  const m = nearest(mids);
  if (m) return { point: m, kind: "midpoint" };

  let edge: Vec2 | null = null;
  let ed = tol;
  for (const [a, b] of segs) {
    const c = closestOnSegment(p, a, b).point;
    const d = dist(p, c);
    if (d <= ed) { edge = c; ed = d; }
  }
  if (edge) return { point: edge, kind: "edge" };

  if (opts.from) {
    const dx = Math.abs(p.x - opts.from.x);
    const dy = Math.abs(p.y - opts.from.y);
    if (Math.min(dx, dy) <= tol && Math.max(dx, dy) > tol) {
      const g = opts.grid;
      if (dy < dx) return { point: { x: g ? roundTo(p.x, g) : p.x, y: opts.from.y }, kind: "axis" };
      return { point: { x: opts.from.x, y: g ? roundTo(p.y, g) : p.y }, kind: "axis" };
    }
  }

  if (opts.grid) {
    return { point: { x: roundTo(p.x, opts.grid), y: roundTo(p.y, opts.grid) }, kind: "grid" };
  }
  return { point: p, kind: "none" };
}

export interface WallHit {
  wallId: string;
  /** Distance along the wall centreline from its start. */
  along: number;
  /** Distance from the query point to the centreline. */
  distance: number;
}

/** Nearest wall to p within `maxDistance`, for placing doors and windows. */
export function nearestWall(p: Vec2, objects: Objects, maxDistance = 0.5): WallHit | null {
  let best: WallHit | null = null;
  for (const o of list(objects)) {
    if (o.type !== "wall") continue;
    const { point, t } = closestOnSegment(p, o.start, o.end);
    const d = dist(p, point);
    if (d <= maxDistance && (!best || d < best.distance)) best = { wallId: o.id, along: t, distance: d };
  }
  return best;
}
