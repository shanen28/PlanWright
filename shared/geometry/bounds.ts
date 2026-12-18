import type { SceneObject, Vec2 } from "../types/scene";

export interface Bounds {
  min: Vec2;
  max: Vec2;
}

function of(points: readonly Vec2[], pad = 0): Bounds {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  return {
    min: { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad },
    max: { x: Math.max(...xs) + pad, y: Math.max(...ys) + pad },
  };
}

/** Plan-view bounds of an object; openings return null (they live inside their host wall). */
export function objectBounds(o: SceneObject): Bounds | null {
  switch (o.type) {
    case "wall": return of([o.start, o.end], o.thickness / 2);
    case "stair": return of([o.start, o.end], o.width / 2);
    case "slab":
    case "roof":
    case "room": return of(o.outline);
    case "furniture": {
      const r = Math.hypot(o.size.w, o.size.d) / 2; // conservative under rotation
      return of([o.position], r);
    }
    case "opening": return null;
  }
}

export const boundsIntersect = (a: Bounds, b: Bounds): boolean =>
  a.min.x <= b.max.x && a.max.x >= b.min.x && a.min.y <= b.max.y && a.max.y >= b.min.y;
