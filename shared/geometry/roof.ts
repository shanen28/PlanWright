import type { Vec2 } from "../types/scene";
import { dist, normalize, sub } from "./vec";

/** Scene-space point: (x, y) on the ground plane, z up. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ResolvedRoof {
  /** Triangles as flat vertex triples, counter-clockwise seen from outside. */
  triangles: [Vec3, Vec3, Vec3][];
  ridgeHeight: number;
  /** Ridge endpoints in plan. */
  ridge: [Vec2, Vec2];
}

/**
 * Gable roof over the outline's oriented bounding box. The roof axis follows the outline's longest
 * edge; the ridge runs along the longer side of the box. This is an approximation for non-rectangular
 * outlines (the roof covers the whole box), which is why roof verification is advisory.
 */
export function resolveRoof(outline: readonly Vec2[], pitchDeg: number): ResolvedRoof {
  let axis: Vec2 = { x: 1, y: 0 };
  let best = -1;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]!;
    const l = dist(p, q);
    if (l > best) { best = l; axis = normalize(sub(q, p)); }
  });
  const nrm: Vec2 = { x: -axis.y, y: axis.x };

  // Extents of the outline along the axis (u) and its normal (v).
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of outline) {
    const u = p.x * axis.x + p.y * axis.y;
    const v = p.x * nrm.x + p.y * nrm.y;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u);
    v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  // Ridge along the longer extent; swap frames if the normal direction is longer.
  let a = axis, b = nrm;
  if (v1 - v0 > u1 - u0) {
    [a, b] = [nrm, axis];
    [u0, v0] = [v0, u0];
    [u1, v1] = [v1, u1];
  }
  const at = (u: number, v: number, z: number): Vec3 => ({
    x: a.x * u + b.x * v, y: a.y * u + b.y * v, z,
  });
  const vm = (v0 + v1) / 2;
  const h = ((v1 - v0) / 2) * Math.tan((pitchDeg * Math.PI) / 180);

  const c00 = at(u0, v0, 0), c10 = at(u1, v0, 0), c11 = at(u1, v1, 0), c01 = at(u0, v1, 0);
  const r0 = at(u0, vm, h), r1 = at(u1, vm, h);
  const triangles: [Vec3, Vec3, Vec3][] = [
    // Two sloped planes.
    [c00, c10, r1], [c00, r1, r0],
    [c11, c01, r0], [c11, r0, r1],
    // Gable ends.
    [c10, c11, r1],
    [c01, c00, r0],
  ];
  // Orient every triangle so its normal points away from the roof's centre line (upward / outward).
  const oriented = triangles.map(([p, q, r]) => {
    const n = {
      x: (q.y - p.y) * (r.z - p.z) - (q.z - p.z) * (r.y - p.y),
      y: (q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z),
      z: (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x),
    };
    const cx = (p.x + q.x + r.x) / 3 - (a.x * (u0 + u1) / 2 + b.x * vm);
    const cy = (p.y + q.y + r.y) / 3 - (a.y * (u0 + u1) / 2 + b.y * vm);
    const cz = (p.z + q.z + r.z) / 3 - h / 3;
    return n.x * cx + n.y * cy + n.z * cz >= 0 ? ([p, q, r] as [Vec3, Vec3, Vec3]) : ([p, r, q] as [Vec3, Vec3, Vec3]);
  });
  return { triangles: oriented, ridgeHeight: h, ridge: [{ x: r0.x, y: r0.y }, { x: r1.x, y: r1.y }] };
}
