import type { Scene, Vec2 } from "../types/scene";
import { wallFootprint, pointAlongWall } from "../geometry/wall";

/** ACI colour numbers per entity kind. */
const COLORS: Record<string, number> = { WALLS: 7, DOORS: 30, WINDOWS: 5, SLABS: 8, ROOMS: 2, ROOFS: 1, STAIRS: 3, FURNITURE: 4 };

const num = (n: number) => (Math.abs(n) < 5e-5 ? 0 : n).toFixed(4);
const layerName = (levelName: string, kind: string) => `${levelName.replace(/[^A-Za-z0-9_-]/g, "_")}_${kind}`;

/**
 * Plan-view DXF (R12, ASCII): one layer per level and element kind, in metres. R12 is used on purpose:
 * it needs no object handles and every CAD package reads it. Elevation is stored as the entity Z.
 */
export function exportDxf(scene: Scene): string {
  const out: string[] = [];
  const g = (code: number, value: string | number) => out.push(String(code), String(value));

  const layers = new Set<string>();
  const entities: string[] = [];
  const emit = (fn: () => void) => { const before = out.length; fn(); entities.push(out.splice(before).join("\n")); };

  const polyline = (layer: string, pts: readonly Vec2[], z: number, closed: boolean) => emit(() => {
    layers.add(layer);
    g(0, "POLYLINE"); g(8, layer); g(66, 1); g(10, 0); g(20, 0); g(30, num(z)); g(70, closed ? 1 : 0);
    for (const p of pts) { g(0, "VERTEX"); g(8, layer); g(10, num(p.x)); g(20, num(p.y)); g(30, num(z)); }
    g(0, "SEQEND"); g(8, layer);
  });
  const line = (layer: string, a: Vec2, b: Vec2, z: number) => emit(() => {
    layers.add(layer);
    g(0, "LINE"); g(8, layer); g(10, num(a.x)); g(20, num(a.y)); g(30, num(z)); g(11, num(b.x)); g(21, num(b.y)); g(31, num(z));
  });

  const objects = Object.values(scene.objects);
  for (const level of scene.levels) {
    const z = level.elevation;
    const L = (kind: string) => layerName(level.name, kind);
    for (const o of objects.filter((x) => x.levelId === level.id)) {
      switch (o.type) {
        case "wall": polyline(L("WALLS"), wallFootprint(o), z, true); break;
        case "slab": polyline(L("SLABS"), o.outline, z, true); break;
        case "room": polyline(L("ROOMS"), o.outline, z, true); break;
        case "roof": polyline(L("ROOFS"), o.outline, z, true); break;
        case "opening": {
          const wall = scene.objects[o.wallId];
          if (wall?.type !== "wall") break;
          line(L(o.kind === "door" ? "DOORS" : "WINDOWS"), pointAlongWall(wall, o.offset), pointAlongWall(wall, o.offset + o.width), z);
          break;
        }
        case "stair": {
          const dx = o.end.x - o.start.x, dy = o.end.y - o.start.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = (-dy / len) * (o.width / 2), ny = (dx / len) * (o.width / 2);
          polyline(L("STAIRS"), [
            { x: o.start.x - nx, y: o.start.y - ny }, { x: o.end.x - nx, y: o.end.y - ny },
            { x: o.end.x + nx, y: o.end.y + ny }, { x: o.start.x + nx, y: o.start.y + ny },
          ], z, true);
          break;
        }
        case "furniture": {
          const t = (o.rotationDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
          const corner = (sx: number, sy: number): Vec2 => {
            const x = (sx * o.size.w) / 2, y = (sy * o.size.d) / 2;
            return { x: o.position.x + x * c - y * s, y: o.position.y + x * s + y * c };
          };
          polyline(L("FURNITURE"), [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], z, true);
          break;
        }
      }
    }
  }

  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(9, "$INSUNITS"); g(70, 6); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LAYER"); g(70, layers.size);
  for (const name of [...layers].sort()) {
    const kind = name.slice(name.lastIndexOf("_") + 1);
    g(0, "LAYER"); g(2, name); g(70, 0); g(62, COLORS[kind] ?? 7); g(6, "CONTINUOUS");
  }
  g(0, "ENDTAB"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  out.push(...entities);
  g(0, "ENDSEC"); g(0, "EOF");
  return out.join("\n") + "\n";
}
