import type { Scene } from "../types/scene";
import { wallFootprint } from "../geometry/wall";
import { objectBounds } from "../geometry/bounds";
import { getFurniture } from "../catalog/catalog";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Top-down SVG plan of one level (metres → pixels, y flipped so north is up). Used by the agent to
 * "see" the drawing and by tests as a cheap visual fixture.
 */
export function renderPlanSvg(scene: Scene, levelId: string, opts: { width?: number; margin?: number } = {}): string {
  const objs = Object.values(scene.objects).filter((o) => o.levelId === levelId);
  const boxes = objs.map(objectBounds).filter((b): b is NonNullable<typeof b> => b !== null);
  const minX = Math.min(0, ...boxes.map((b) => b.min.x)), minY = Math.min(0, ...boxes.map((b) => b.min.y));
  const maxX = Math.max(1, ...boxes.map((b) => b.max.x)), maxY = Math.max(1, ...boxes.map((b) => b.max.y));
  const m = opts.margin ?? 0.5;
  const W = opts.width ?? 800;
  const k = W / (maxX - minX + 2 * m);
  const H = (maxY - minY + 2 * m) * k;
  const X = (x: number) => ((x - minX + m) * k).toFixed(1);
  const Y = (y: number) => ((maxY - y + m) * k).toFixed(1);
  const pts = (ps: readonly { x: number; y: number }[]) => ps.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ");

  const out: string[] = [];
  for (const o of objs) {
    switch (o.type) {
      case "slab": out.push(`<polygon data-id="${esc(o.id)}" points="${pts(o.outline)}" fill="#e5e7eb" stroke="#9ca3af"/>`); break;
      case "room":
        out.push(`<polygon data-id="${esc(o.id)}" points="${pts(o.outline)}" fill="#fde68a" fill-opacity="0.5" stroke="#d97706"/>`);
        break;
      case "roof": out.push(`<polygon data-id="${esc(o.id)}" points="${pts(o.outline)}" fill="none" stroke="#9a3412" stroke-dasharray="6 4"/>`); break;
      case "stair": out.push(`<line data-id="${esc(o.id)}" x1="${X(o.start.x)}" y1="${Y(o.start.y)}" x2="${X(o.end.x)}" y2="${Y(o.end.y)}" stroke="#6b7280" stroke-width="${(o.width * k).toFixed(1)}" stroke-opacity="0.4"/>`); break;
      case "wall": out.push(`<polygon data-id="${esc(o.id)}" points="${pts(wallFootprint(o))}" fill="#374151"/>`); break;
      case "furniture": {
        const w = o.size.w * k, d = o.size.d * k;
        const label = getFurniture(o.catalogId)?.name ?? o.catalogId;
        out.push(`<rect data-id="${esc(o.id)}" x="${(-w / 2).toFixed(1)}" y="${(-d / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${d.toFixed(1)}" fill="#bfdbfe" stroke="#3b82f6" transform="translate(${X(o.position.x)} ${Y(o.position.y)}) rotate(${-o.rotationDeg})"><title>${esc(label)}</title></rect>`);
        break;
      }
      default: break;
    }
  }
  // Openings drawn last so they read as gaps (doors) or glazing (windows) in their wall.
  for (const o of objs) {
    if (o.type !== "opening") continue;
    const wall = scene.objects[o.wallId];
    if (wall?.type !== "wall") continue;
    const len = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y) || 1;
    const ux = (wall.end.x - wall.start.x) / len, uy = (wall.end.y - wall.start.y) / len;
    const a = { x: wall.start.x + ux * o.offset, y: wall.start.y + uy * o.offset };
    const b = { x: wall.start.x + ux * (o.offset + o.width), y: wall.start.y + uy * (o.offset + o.width) };
    out.push(`<line data-id="${esc(o.id)}" x1="${X(a.x)}" y1="${Y(a.y)}" x2="${X(b.x)}" y2="${Y(b.y)}" stroke="${o.kind === "door" ? "#f59e0b" : "#38bdf8"}" stroke-width="${Math.max(3, wall.thickness * k).toFixed(1)}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H.toFixed(0)}" viewBox="0 0 ${W} ${H.toFixed(0)}"><rect width="100%" height="100%" fill="#fff"/>${out.join("")}</svg>`;
}
