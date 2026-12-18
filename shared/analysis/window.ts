import type { Scene, SceneObject } from "../types/scene";
import { boundsIntersect, objectBounds, type Bounds } from "../geometry/bounds";

export interface WindowQuery {
  levelId?: string;
  min: { x: number; y: number };
  max: { x: number; y: number };
}

/**
 * Objects touching a plan-view rectangle, plus the openings of any wall included. Lets the agent read a
 * region of a large scene instead of the whole document.
 */
export function sceneWindow(scene: Scene, q: WindowQuery): SceneObject[] {
  const box: Bounds = { min: q.min, max: q.max };
  const hit = new Set<string>();
  for (const o of Object.values(scene.objects)) {
    if (q.levelId && o.levelId !== q.levelId) continue;
    const b = objectBounds(o);
    if (b && boundsIntersect(b, box)) hit.add(o.id);
  }
  return Object.values(scene.objects).filter((o) => hit.has(o.id) || (o.type === "opening" && hit.has(o.wallId)));
}
