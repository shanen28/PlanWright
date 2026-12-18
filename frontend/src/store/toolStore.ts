import { create } from "zustand";
import {
  applyOps, dist, getFurniture, nearestWall, snapPoint, wallLength,
  type SceneObject, type SnapKind, type Vec2,
} from "@planwright/shared";
import { DEFAULT_STOREY_HEIGHT, useSceneStore } from "./sceneStore";

export type Tool = "select" | "wall" | "room" | "slab" | "roof" | "stair" | "door" | "window" | "furniture";

export const GRID = 0.1;

const POLYGON_TOOLS = ["room", "slab", "roof"] as const;
type PolygonTool = (typeof POLYGON_TOOLS)[number];
const isPolygon = (t: Tool): t is PolygonTool => (POLYGON_TOOLS as readonly string[]).includes(t);

const OPENING_DEFAULTS = {
  door: { width: 0.9, height: 2.1, sill: 0 },
  window: { width: 1.2, height: 1.2, sill: 0.9 },
} as const;

export interface OpeningHover {
  wallId: string;
  offset: number;
  width: number;
  height: number;
  sill: number;
}

interface ToolState {
  tool: Tool;
  /** Points placed so far for the shape being drawn. */
  draft: Vec2[];
  cursor: Vec2 | null;
  snapKind: SnapKind;
  hover: OpeningHover | null;
  selectedId: string | null;
  activeLevelId: string;
  /** Catalog item placed by the furniture tool. */
  furnitureId: string;
  /** Why the last placement was rejected, if it was. */
  error: string | null;
  setActiveLevel: (id: string) => void;
  setFurniture: (id: string) => void;
  setTool: (t: Tool) => void;
  /** Feed a raw ground-plane position; applies snapping or opening hover. */
  move: (raw: Vec2) => void;
  click: () => void;
  finish: () => void;
  cancel: () => void;
  select: (id: string | null) => void;
  deleteSelected: () => void;
}

const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const scene = () => useSceneStore.getState();
/** Snapping and hover only consider objects on the level being edited. */
const activeObjects = () =>
  Object.fromEntries(
    Object.entries(scene().scene.objects).filter(([, o]) => o.levelId === useToolStore.getState().activeLevelId),
  );

/** Height from the active level to the next one up, or a default storey. Drives stair rise. */
function storeyHeight(levelId: string): number {
  const { levels } = scene().scene;
  const cur = levels.find((l) => l.id === levelId);
  const above = levels.filter((l) => cur && l.elevation > cur.elevation).sort((a, b) => a.elevation - b.elevation)[0];
  return cur && above ? above.elevation - cur.elevation : DEFAULT_STOREY_HEIGHT;
}

export const useToolStore = create<ToolState>((set, get) => {
  /** Adds an object if the verifier accepts it; otherwise records the reason. */
  const place = (obj: SceneObject): boolean => {
    const r = applyOps(scene().scene, [{ op: "add", object: obj }]);
    const problem = r.opErrors[0] ?? r.newIssues[0];
    if (problem || !scene().upsert(obj)) {
      set({ error: problem?.message ?? "Rejected by the verifier" });
      return false;
    }
    set({ error: null });
    return true;
  };

  return {
    tool: "select",
    draft: [],
    cursor: null,
    snapKind: "none",
    hover: null,
    selectedId: null,
    activeLevelId: "L0",
    furnitureId: "sofa-3",
    error: null,

    setActiveLevel: (id) => set({ activeLevelId: id, draft: [], hover: null, selectedId: null, error: null }),
    setFurniture: (id) => set({ furnitureId: id }),

    setTool: (tool) =>
      set({ tool, draft: [], hover: null, error: null, selectedId: tool === "select" ? get().selectedId : null }),

    move: (raw) => {
      const { tool, draft } = get();
      const objects = activeObjects();
      if (tool === "door" || tool === "window") {
        const hit = nearestWall(raw, objects);
        const wall = hit ? objects[hit.wallId] : undefined;
        if (!hit || wall?.type !== "wall") return set({ cursor: raw, snapKind: "none", hover: null });
        const d = OPENING_DEFAULTS[tool];
        const offset = Math.min(Math.max(hit.along - d.width / 2, 0), Math.max(wallLength(wall) - d.width, 0));
        return set({ cursor: raw, snapKind: "none", hover: { wallId: hit.wallId, offset, ...d } });
      }
      if (tool === "wall" || tool === "stair" || tool === "furniture" || isPolygon(tool)) {
        const first = draft[0];
        const r = snapPoint(raw, objects, {
          grid: GRID,
          from: tool === "furniture" ? undefined : draft.at(-1),
          extraPoints: isPolygon(tool) && first && draft.length >= 3 ? [first] : [],
        });
        return set({ cursor: r.point, snapKind: r.kind });
      }
      set({ cursor: raw, snapKind: "none" });
    },

    click: () => {
      const { tool, draft, cursor, hover, activeLevelId: levelId } = get();
      if (!cursor) return;

      if (tool === "wall") {
        const last = draft.at(-1);
        if (!last) return set({ draft: [cursor] });
        if (dist(last, cursor) < 1e-6) return;
        const ok = place({ id: newId("w"), levelId, type: "wall", start: last, end: cursor, thickness: 0.2, height: 2.7 });
        if (ok) set({ draft: [cursor] });
      } else if (tool === "stair") {
        const start = draft[0];
        if (!start) return set({ draft: [cursor] });
        if (dist(start, cursor) < 1e-6) return;
        if (place({ id: newId("t"), levelId, type: "stair", start, end: cursor, width: 1, rise: storeyHeight(levelId) })) {
          set({ draft: [] });
        }
      } else if (isPolygon(tool)) {
        const first = draft[0];
        if (first && draft.length >= 3 && dist(first, cursor) < 1e-6) return get().finish();
        const last = draft.at(-1);
        if (last && dist(last, cursor) < 1e-6) return;
        set({ draft: [...draft, cursor] });
      } else if (tool === "furniture") {
        const item = getFurniture(get().furnitureId);
        if (!item) return;
        place({
          id: newId("f"), levelId, type: "furniture", catalogId: item.id,
          position: cursor, rotationDeg: 0, size: { ...item.size },
        });
      } else if ((tool === "door" || tool === "window") && hover) {
        const wall = scene().scene.objects[hover.wallId];
        if (wall?.type !== "wall") return;
        place({
          id: newId(tool === "door" ? "d" : "n"), levelId: wall.levelId, type: "opening",
          kind: tool, wallId: hover.wallId, offset: hover.offset,
          width: hover.width, height: hover.height, sill: hover.sill,
        });
      }
    },

    finish: () => {
      const { tool, draft, activeLevelId: levelId } = get();
      if (isPolygon(tool) && draft.length >= 3) {
        const base = { id: newId(tool[0]!), levelId, outline: draft };
        const ok =
          tool === "room" ? place({ ...base, type: "room", name: "" })
          : tool === "slab" ? place({ ...base, type: "slab", thickness: 0.2 })
          : place({ ...base, type: "roof", pitchDeg: 30 });
        if (!ok) return;
      }
      set({ draft: [] });
    },

    cancel: () => set({ draft: [], hover: null, selectedId: null, error: null }),

    select: (id) => set({ selectedId: id }),

    deleteSelected: () => {
      const { selectedId } = get();
      if (!selectedId) return;
      scene().remove(selectedId);
      set({ selectedId: null });
    },
  };
});
