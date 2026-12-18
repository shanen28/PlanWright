import { create } from "zustand";
import { applyOps as applyOpsPure, emptyScene, verifyScene, type Level, type Scene, type SceneObject } from "@planwright/shared";

interface SceneState {
  scene: Scene;
  past: Scene[];
  future: Scene[];
  /** Adds or replaces an object; rejected (returns false) if it makes the scene invalid. */
  upsert: (obj: SceneObject) => boolean;
  /** Merges `patch` into an object; rejected (returns false) if the result is invalid. */
  update: (id: string, patch: Record<string, unknown>) => boolean;
  remove: (id: string) => void;
  /** Applies verified ops as ONE undoable step; returns false (and changes nothing) if they are invalid. */
  applyOps: (ops: readonly unknown[]) => boolean;
  /** Replaces the whole scene (loading a project); clears undo history. */
  load: (scene: Scene) => void;
  /** Replaces the whole scene as an undoable step (restoring a version). */
  replace: (scene: Scene) => void;
  addLevel: () => string;
  updateLevel: (id: string, patch: Partial<Omit<Level, "id">>) => void;
  /** Removes a level and everything on it; the last level cannot be removed. */
  removeLevel: (id: string) => boolean;
  undo: () => void;
  redo: () => void;
}

export const DEFAULT_STOREY_HEIGHT = 3;

export const useSceneStore = create<SceneState>((set, get) => {
  /** Records `next` as the current scene with undo history. */
  const commit = (next: Scene) => {
    const { scene, past } = get();
    set({ scene: next, past: [...past, scene], future: [] });
  };

  return {
    scene: emptyScene(),
    past: [],
    future: [],

    upsert: (obj) => {
      const { scene } = get();
      const next: Scene = { ...scene, objects: { ...scene.objects, [obj.id]: obj } };
      if (verifyScene(next).length > 0) return false;
      commit(next);
      return true;
    },

    update: (id, patch) => {
      const { scene } = get();
      const cur = scene.objects[id];
      if (!cur) return false;
      const next: Scene = { ...scene, objects: { ...scene.objects, [id]: { ...cur, ...patch } as SceneObject } };
      if (verifyScene(next).length > 0) return false;
      commit(next);
      return true;
    },

    remove: (id) => {
      const { scene } = get();
      if (!(id in scene.objects)) return;
      const objects = { ...scene.objects };
      delete objects[id];
      // Openings die with their host wall.
      for (const o of Object.values(objects)) if (o.type === "opening" && o.wallId === id) delete objects[o.id];
      commit({ ...scene, objects });
    },

    applyOps: (ops) => {
      const r = applyOpsPure(get().scene, ops);
      if (!r.ok) return false;
      commit(r.scene);
      return true;
    },

    load: (scene) => set({ scene, past: [], future: [] }),

    replace: (scene) => commit(scene),

    addLevel: () => {
      const { scene } = get();
      let n = scene.levels.length;
      while (scene.levels.some((l) => l.id === `L${n}`)) n++;
      const top = Math.max(...scene.levels.map((l) => l.elevation));
      const level: Level = { id: `L${n}`, name: `Level ${n}`, elevation: top + DEFAULT_STOREY_HEIGHT };
      commit({ ...scene, levels: [...scene.levels, level] });
      return level.id;
    },

    updateLevel: (id, patch) => {
      const { scene } = get();
      commit({ ...scene, levels: scene.levels.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
    },

    removeLevel: (id) => {
      const { scene } = get();
      if (scene.levels.length <= 1 || !scene.levels.some((l) => l.id === id)) return false;
      const objects = Object.fromEntries(Object.entries(scene.objects).filter(([, o]) => o.levelId !== id));
      commit({ ...scene, levels: scene.levels.filter((l) => l.id !== id), objects });
      return true;
    },

    undo: () => {
      const { past, scene, future } = get();
      const prev = past[past.length - 1];
      if (!prev) return;
      set({ scene: prev, past: past.slice(0, -1), future: [scene, ...future] });
    },

    redo: () => {
      const { past, scene, future } = get();
      const next = future[0];
      if (!next) return;
      set({ scene: next, past: [...past, scene], future: future.slice(1) });
    },
  };
});
