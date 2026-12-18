import { Scene, type Scene as SceneT } from "../types/scene";

export interface Issue {
  code: string;
  objectId?: string;
  message: string;
}

import { getFurniture, getMaterial } from "../catalog/catalog";
import { dist } from "../geometry/vec";
import { isSimple } from "../geometry/polygon";
import { isComfortable, resolveStair } from "../geometry/stair";
import { openingsOverlap } from "../geometry/wall";

/** Pure scene verifier. Runs in the sidecar, the browser, and tests. */
export function verifyScene(input: unknown): Issue[] {
  const parsed = Scene.safeParse(input);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => ({
      code: "schema",
      message: `${i.path.join(".")}: ${i.message}`,
    }));
  }
  const scene: SceneT = parsed.data;
  const issues: Issue[] = [];
  const levelIds = new Set(scene.levels.map((l) => l.id));

  const openings = Object.values(scene.objects).filter((o) => o.type === "opening");

  for (const [key, obj] of Object.entries(scene.objects)) {
    if ((obj.type === "slab" || obj.type === "roof" || obj.type === "room") && !isSimple(obj.outline)) {
      issues.push({ code: "bad-outline", objectId: obj.id, message: `${obj.type} outline is degenerate or self-intersecting` });
    }
    if ("material" in obj && obj.material && !getMaterial(obj.material)) {
      issues.push({ code: "unknown-material", objectId: obj.id, message: `material ${obj.material} not in catalog` });
    }
    if (obj.type === "furniture" && !getFurniture(obj.catalogId)) {
      issues.push({ code: "unknown-catalog", objectId: obj.id, message: `catalog item ${obj.catalogId} not found` });
    }
    if (obj.type === "stair") {
      if (dist(obj.start, obj.end) < 1e-6) {
        issues.push({ code: "zero-length-stair", objectId: obj.id, message: "stair has zero run" });
      } else {
        const r = resolveStair(obj);
        if (!isComfortable(r)) {
          issues.push({
            code: "stair-uncomfortable", objectId: obj.id,
            message: `riser ${(r.riser * 100).toFixed(1)} cm, tread ${(r.tread * 100).toFixed(1)} cm (2R+T = ${(r.blondel * 100).toFixed(0)} cm) is outside the comfort range: riser ≤ 20 cm, tread ≥ 22 cm, 2R+T between 57 and 65 cm`,
          });
        }
      }
    }
    if (obj.type === "opening") {
      for (const other of openings) {
        if (other.id > obj.id && other.wallId === obj.wallId && openingsOverlap(obj, other)) {
          issues.push({ code: "openings-overlap", objectId: obj.id, message: `overlaps opening ${other.id}` });
        }
      }
    }
    if (key !== obj.id) {
      issues.push({ code: "id-mismatch", objectId: key, message: "record key differs from object id" });
    }
    if (!levelIds.has(obj.levelId)) {
      issues.push({ code: "unknown-level", objectId: obj.id, message: `level ${obj.levelId} not found` });
    }
    if (obj.type === "wall" && dist(obj.start, obj.end) < 1e-6) {
      issues.push({ code: "zero-length-wall", objectId: obj.id, message: "wall has zero length" });
    }
    if (obj.type === "opening") {
      const host = scene.objects[obj.wallId];
      if (!host || host.type !== "wall") {
        issues.push({ code: "missing-host", objectId: obj.id, message: `host wall ${obj.wallId} not found` });
      } else {
        const len = dist(host.start, host.end);
        if (obj.offset + obj.width > len + 1e-9) {
          issues.push({ code: "opening-overflow", objectId: obj.id, message: "opening extends past host wall" });
        }
        if (obj.sill + obj.height > host.height + 1e-9) {
          issues.push({ code: "opening-too-tall", objectId: obj.id, message: "opening exceeds wall height" });
        }
      }
    }
  }
  return issues;
}
