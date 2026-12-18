import type { Vec2 } from "../types/scene";
import { dist, lerp } from "./vec";

interface StairLike {
  start: Vec2;
  end: Vec2;
  rise: number;
}

export interface ResolvedStair {
  steps: number;
  riser: number;
  tread: number;
  /** Blondel comfort value 2R + G; comfortable stairs fall within 0.57–0.65 m. */
  blondel: number;
  /** Nosing position and elevation of each step, bottom to top. */
  nosings: { at: Vec2; z: number }[];
}

const TARGET_RISER = 0.175;

/** Straight stair: pick the step count closest to the target riser, spread evenly over the run. */
export function resolveStair(s: StairLike): ResolvedStair {
  const steps = Math.max(1, Math.round(s.rise / TARGET_RISER));
  const riser = s.rise / steps;
  const run = dist(s.start, s.end);
  const tread = run / steps;
  const nosings = Array.from({ length: steps }, (_, i) => ({
    at: lerp(s.start, s.end, (i + 1) / steps),
    z: riser * (i + 1),
  }));
  return { steps, riser, tread, blondel: 2 * riser + tread, nosings };
}

export const isComfortable = (r: ResolvedStair): boolean =>
  r.riser <= 0.2 && r.tread >= 0.22 && r.blondel >= 0.57 && r.blondel <= 0.65;
