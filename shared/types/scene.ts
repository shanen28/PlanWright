import { z } from "zod";

/** Bump on any breaking schema change; add a migration step in ../migrate.ts. */
export const SCHEMA_VERSION = 2;

export const Vec2 = z.object({ x: z.number(), y: z.number() });
export type Vec2 = z.infer<typeof Vec2>;

const Id = z.string().min(1);

const Base = z.object({ id: Id, levelId: Id });
/** Optional catalog material id (see catalog/catalog.ts). */
const Material = z.string().min(1).optional();

export const Wall = Base.extend({
  type: z.literal("wall"),
  start: Vec2,
  end: Vec2,
  thickness: z.number().positive().default(0.2),
  height: z.number().positive().default(2.7),
  material: Material,
});

export const Opening = Base.extend({
  type: z.literal("opening"),
  kind: z.enum(["door", "window"]),
  wallId: Id,
  /** Distance along the host wall from its start, metres. */
  offset: z.number().min(0),
  width: z.number().positive(),
  height: z.number().positive(),
  sill: z.number().min(0).default(0),
});

export const Slab = Base.extend({
  type: z.literal("slab"),
  outline: z.array(Vec2).min(3),
  thickness: z.number().positive().default(0.2),
  material: Material,
});

export const Roof = Base.extend({
  type: z.literal("roof"),
  outline: z.array(Vec2).min(3),
  pitchDeg: z.number().min(0).max(80).default(30),
  material: Material,
});

export const Stair = Base.extend({
  type: z.literal("stair"),
  start: Vec2,
  end: Vec2,
  width: z.number().positive().default(1),
  rise: z.number().positive(),
});

export const Room = Base.extend({
  type: z.literal("room"),
  name: z.string().default(""),
  outline: z.array(Vec2).min(3),
  material: Material,
});

export const Furniture = Base.extend({
  type: z.literal("furniture"),
  catalogId: Id,
  position: Vec2,
  rotationDeg: z.number().default(0),
  /** Footprint width (x), depth (y) and height, metres, before rotation. */
  size: z.object({ w: z.number().positive(), d: z.number().positive(), h: z.number().positive() }),
});

export const SceneObject = z.discriminatedUnion("type", [Wall, Opening, Slab, Roof, Stair, Room, Furniture]);
export type SceneObject = z.infer<typeof SceneObject>;
export type ObjectOf<T extends SceneObject["type"]> = Extract<SceneObject, { type: T }>;

export const Level = z.object({ id: Id, name: z.string(), elevation: z.number() });
export type Level = z.infer<typeof Level>;

export const Scene = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  levels: z.array(Level).min(1),
  objects: z.record(Id, SceneObject),
});
export type Scene = z.infer<typeof Scene>;

export function emptyScene(): Scene {
  return {
    schemaVersion: SCHEMA_VERSION,
    levels: [{ id: "L0", name: "Ground", elevation: 0 }],
    objects: {},
  };
}
