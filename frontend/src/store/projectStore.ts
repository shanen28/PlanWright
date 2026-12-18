import { create } from "zustand";
import { emptyScene, migrateScene } from "@planwright/shared";
import { LocalRepository } from "../persistence/localRepository";
import type { ProjectMeta, ProjectRepository } from "../persistence/types";
import { useSceneStore } from "./sceneStore";
import { useToolStore } from "./toolStore";
import { useUnderlayStore } from "./underlayStore";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

interface ProjectState {
  repo: ProjectRepository;
  projects: ProjectMeta[];
  current: ProjectMeta | null;
  status: SaveStatus;
  error: string | null;
  setRepo: (repo: ProjectRepository) => void;
  refresh: () => Promise<void>;
  create: (name: string) => Promise<void>;
  open: (id: string) => Promise<boolean>;
  close: () => void;
  rename: (name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  saveNow: () => Promise<void>;
  snapshot: (label: string) => Promise<void>;
}

/** True while a project is being loaded into the editor stores, so that load is not mistaken for an edit. */
let loading = false;
export const isReadOnly = (p: ProjectMeta | null) => p?.sharedRole === "viewer";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useProjectStore = create<ProjectState>((set, get) => ({
  repo: new LocalRepository(),
  projects: [],
  current: null,
  status: "idle",
  error: null,

  setRepo: (repo) => set({ repo, projects: [], current: null, status: "idle", error: null }),

  refresh: async () => {
    try { set({ projects: await get().repo.list(), error: null }); } catch (e) { set({ error: message(e) }); }
  },

  create: async (name) => {
    try {
      const meta = await get().repo.create(name, emptyScene());
      await get().open(meta.id);
      await get().refresh();
    } catch (e) { set({ error: message(e) }); }
  },

  open: async (id) => {
    try {
      const rec = await get().repo.get(id);
      if (!rec) throw new Error("Project not found");
      const m = migrateScene(rec.scene);
      if (!m.ok) throw new Error(`Cannot open "${rec.meta.name}": ${m.error}`);
      loading = true;
      try {
        useSceneStore.getState().load(m.scene);
        useUnderlayStore.getState().load(rec.underlays);
        useToolStore.getState().setActiveLevel(m.scene.levels[0]!.id);
      } finally { loading = false; }
      set({ current: rec.meta, status: "idle", error: null });
      return true;
    } catch (e) {
      set({ error: message(e) });
      return false;
    }
  },

  close: () => { void get().saveNow(); set({ current: null, status: "idle" }); },

  rename: async (name) => {
    const cur = get().current;
    if (!cur || isReadOnly(cur) || !name.trim()) return;
    try { set({ current: await get().repo.save(cur.id, { name }) }); } catch (e) { set({ error: message(e) }); }
  },

  remove: async (id) => {
    try {
      await get().repo.remove(id);
      if (get().current?.id === id) set({ current: null });
      await get().refresh();
    } catch (e) { set({ error: message(e) }); }
  },

  saveNow: async () => {
    const cur = get().current;
    if (!cur || isReadOnly(cur)) return;
    set({ status: "saving" });
    try {
      const meta = await get().repo.save(cur.id, {
        scene: useSceneStore.getState().scene,
        underlays: useUnderlayStore.getState().underlays,
      });
      set({ current: meta, status: "saved", error: null });
    } catch (e) { set({ status: "error", error: message(e) }); }
  },

  snapshot: async (label) => {
    const cur = get().current;
    if (!cur || isReadOnly(cur)) return;
    try { await get().repo.saveVersion(cur.id, label, useSceneStore.getState().scene); } catch (e) { set({ error: message(e) }); }
  },
}));

/** Saves a moment after the last edit. Returns an unsubscribe function. */
export function startAutosave(delayMs = 1500): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    if (loading || !useProjectStore.getState().current) return;
    clearTimeout(timer);
    timer = setTimeout(() => void useProjectStore.getState().saveNow(), delayMs);
  };
  const unsubs = [useSceneStore.subscribe((s, p) => s.scene !== p.scene && schedule()), useUnderlayStore.subscribe((s, p) => s.underlays !== p.underlays && schedule())];
  return () => { clearTimeout(timer); unsubs.forEach((u) => u()); };
}
