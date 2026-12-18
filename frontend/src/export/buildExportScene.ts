import { BoxGeometry, BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Path, Shape } from "three";
import { getFurniture, getMaterial, mirrorScene, resolveRoof, resolveStair, wallLength, type ObjectOf, type Scene, type SceneObject } from "@planwright/shared";

type Wall = Extract<SceneObject, { type: "wall" }>;
type Opening = Extract<SceneObject, { type: "opening" }>;

const EPS = 1e-3;

const cache = new Map<string, MeshStandardMaterial>();
/** Shared materials keyed by name and colour, so exports carry few distinct glTF materials. */
function mat(name: string, color: string, roughness = 0.8): MeshStandardMaterial {
  const key = `${name}|${color}|${roughness}`;
  let m = cache.get(key);
  if (!m) { m = new MeshStandardMaterial({ name, color, roughness }); cache.set(key, m); }
  return m;
}
const matFor = (o: { material?: string | undefined }, fallbackName: string, fallbackColor: string) => {
  const def = getMaterial(o.material);
  return def ? mat(def.id, def.color, def.roughness) : mat(fallbackName, fallbackColor);
};

/**
 * Wall as a solid with real openings. The wall is modelled in its own frame (x along the wall,
 * y up) and extruded through its thickness. Openings starting at the floor become notches in the
 * outline; raised ones (windows) become holes, because a hole touching the outline can't be triangulated.
 */
function wallMesh(wall: Wall, openings: readonly Opening[]): Mesh {
  const len = wallLength(wall);
  const H = wall.height;
  const sorted = [...openings].sort((a, b) => a.offset - b.offset);

  const outline: [number, number][] = [];
  const push = (x: number, y: number) => {
    const last = outline.at(-1);
    if (!last || Math.abs(last[0] - x) > 1e-9 || Math.abs(last[1] - y) > 1e-9) outline.push([x, y]);
  };
  const holes: Path[] = [];

  push(0, 0);
  for (const o of sorted) {
    const top = Math.min(o.sill + o.height, H - EPS); // keep a sliver of wall so the outline stays valid
    if (o.sill < EPS) {
      push(o.offset, 0); push(o.offset, top); push(o.offset + o.width, top); push(o.offset + o.width, 0);
    } else {
      const h = new Path();
      h.moveTo(o.offset, o.sill);
      h.lineTo(o.offset, top);
      h.lineTo(o.offset + o.width, top);
      h.lineTo(o.offset + o.width, o.sill);
      h.closePath();
      holes.push(h);
    }
  }
  push(len, 0); push(len, H); push(0, H);

  const shape = new Shape();
  outline.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.holes = holes;

  const geo = new ExtrudeGeometry(shape, { depth: wall.thickness, bevelEnabled: false });
  geo.translate(0, 0, -wall.thickness / 2);

  const mesh = new Mesh(geo, matFor(wall, "wall", "#d9d4c7"));
  mesh.name = `wall:${wall.id}`;
  mesh.position.set(wall.start.x, 0, wall.start.y);
  // Same convention as the viewport: scene (x, y) is world (x, z).
  mesh.rotation.y = -Math.atan2(wall.end.y - wall.start.y, wall.end.x - wall.start.x);
  return mesh;
}

/** Slab with its top face at the level elevation and its thickness hanging below. */
function slabMesh(o: Extract<SceneObject, { type: "slab" }>): Mesh {
  const shape = new Shape();
  // Rotating -90° about X sends shape-y to world -z, so flip y; extrusion (+z) then becomes world +y.
  o.outline.forEach((p, i) => (i === 0 ? shape.moveTo(p.x, -p.y) : shape.lineTo(p.x, -p.y)));
  const mesh = new Mesh(new ExtrudeGeometry(shape, { depth: o.thickness, bevelEnabled: false }), matFor(o, "slab", "#9aa0a6"));
  mesh.name = `slab:${o.id}`;
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -o.thickness;
  return mesh;
}

/** Straight stair as a stack of solid blocks, one per step. */
function stairGroup(o: Extract<SceneObject, { type: "stair" }>): Group {
  const r = resolveStair(o);
  const g = new Group();
  g.name = `stair:${o.id}`;
  const dx = o.end.x - o.start.x;
  const dy = o.end.y - o.start.y;
  g.position.set(o.start.x, 0, o.start.y);
  g.rotation.y = -Math.atan2(dy, dx);
  r.nosings.forEach((n, i) => {
    const block = new Mesh(new BoxGeometry(r.tread, n.z, o.width), mat("stair", "#b08968"));
    block.position.set(r.tread * (i + 0.5), n.z / 2, 0);
    g.add(block);
  });
  return g;
}

/** Gable roof (see resolveRoof); scene-space z-up is swapped to world y-up, so winding is reversed. */
function roofMesh(o: ObjectOf<"roof">, baseHeight: number): Mesh {
  const pos: number[] = [];
  for (const [p, q, r] of resolveRoof(o.outline, o.pitchDeg).triangles) {
    for (const v of [p, r, q]) pos.push(v.x, v.z, v.y);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const mesh = new Mesh(geo, matFor(o, "roof", "#8c3b2e"));
  mesh.name = `roof:${o.id}`;
  mesh.position.y = baseHeight;
  return mesh;
}

function furnitureMesh(o: ObjectOf<"furniture">): Mesh {
  const color = getFurniture(o.catalogId)?.color ?? "#888888";
  const mesh = new Mesh(new BoxGeometry(o.size.w, o.size.h, o.size.d), mat(o.catalogId, color));
  mesh.name = `furniture:${o.catalogId}:${o.id}`;
  mesh.position.set(o.position.x, o.size.h / 2, o.position.y);
  mesh.rotation.y = (-o.rotationDeg * Math.PI) / 180;
  return mesh;
}

/**
 * Builds a Three.js scene for export straight from the scene graph (independent of the live viewport),
 * in metres with +Y up. Rooms are not exported (they have no volume).
 */
export function buildExportScene(plan: Scene): Group {
  const scene = mirrorScene(plan); // plan y (north) becomes world -z so the model is not a mirror image
  const root = new Group();
  root.name = "Planwright";
  const objects = Object.values(scene.objects);

  for (const level of scene.levels) {
    const g = new Group();
    g.name = level.name;
    g.position.y = level.elevation;
    const onLevel = objects.filter((o) => o.levelId === level.id);

    for (const o of onLevel) {
      if (o.type === "wall") {
        g.add(wallMesh(o, onLevel.filter((x): x is Opening => x.type === "opening" && x.wallId === o.id)));
      } else if (o.type === "slab") g.add(slabMesh(o));
      else if (o.type === "roof") g.add(roofMesh(o, Math.max(2.7, ...onLevel.flatMap((x) => (x.type === "wall" ? [x.height] : [])))));
      else if (o.type === "furniture") g.add(furnitureMesh(o));
      else if (o.type === "stair") g.add(stairGroup(o));
    }
    if (g.children.length) root.add(g);
  }
  root.updateMatrixWorld(true);
  return root;
}

export function disposeExportScene(root: Group): void {
  root.traverse((n) => {
    if (n instanceof Mesh) n.geometry.dispose(); // materials are shared module-level constants
  });
}
