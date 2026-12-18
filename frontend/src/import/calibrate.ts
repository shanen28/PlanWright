import type { Vec2 } from "@planwright/shared";
import { dist } from "@planwright/shared";
import type { Underlay } from "../persistence/types";

/**
 * Rescales an underlay so that two points picked on it are `realMetres` apart. The scale is about the
 * first point, so that point stays where the user clicked. Returns null for unusable input.
 */
export function calibrate(u: Underlay, p1: Vec2, p2: Vec2, realMetres: number): Underlay | null {
  const d = dist(p1, p2);
  if (d < 1e-9 || !Number.isFinite(realMetres) || realMetres <= 0) return null;
  const k = realMetres / d;
  return { ...u, widthM: u.widthM * k, x: p1.x + (u.x - p1.x) * k, y: p1.y + (u.y - p1.y) * k };
}

export const MAX_UNDERLAY_PX = 2000;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
