import type { Scene, SceneObject, Vec2 } from "../types/scene";

const flip = (p: Vec2): Vec2 => ({ x: p.x, y: -p.y });

function mirrorObject(o: SceneObject): SceneObject {
  switch (o.type) {
    case "wall":
    case "stair": return { ...o, start: flip(o.start), end: flip(o.end) };
    case "slab":
    case "roof":
    case "room": return { ...o, outline: o.outline.map(flip) };
    case "furniture": return { ...o, position: flip(o.position), rotationDeg: -o.rotationDeg };
    case "opening": return o; // positioned by offset along its (mirrored) host wall
  }
}

/**
 * Reflects the plan across the x axis (y → −y).
 *
 * The drawing uses a conventional plan frame (x east, y north). A 3D scene maps plan (x, y) to world
 * (x, z), which is a reflection of a right-handed world unless y is negated. 3D exports therefore build
 * from the mirrored scene so asymmetric plans are not mirror images in the model.
 */
export function mirrorScene(scene: Scene): Scene {
  return { ...scene, objects: Object.fromEntries(Object.entries(scene.objects).map(([k, o]) => [k, mirrorObject(o)])) };
}
