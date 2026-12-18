import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyScene, type Scene } from "@planwright/shared";
import { LocalRepository } from "./localRepository";
import { UnsupportedError } from "./types";
import { isReadOnly, startAutosave, useProjectStore } from "../store/projectStore";
import { useSceneStore } from "../store/sceneStore";
import { useUnderlayStore } from "../store/underlayStore";

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

const wallScene = (): Scene => {
  const s = emptyScene();
  s.objects["w1"] = { id: "w1", levelId: "L0", type: "wall", start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2, height: 2.7 };
  return s;
};

describe("LocalRepository", () => {
  let repo: LocalRepository;
  let mem: MemoryStorage;
  beforeEach(() => { mem = new MemoryStorage(); repo = new LocalRepository(mem); });

  it("creates, lists newest first, saves and deletes", async () => {
    const a = await repo.create("A", emptyScene());
    await new Promise((r) => setTimeout(r, 5));
    const b = await repo.create("  ", emptyScene());
    expect(b.name).toBe("Untitled");
    expect((await repo.list()).map((m) => m.id)).toEqual([b.id, a.id]);

    await new Promise((r) => setTimeout(r, 5));
    await repo.save(a.id, { scene: wallScene(), name: "Renamed" });
    const rec = await repo.get(a.id);
    expect(rec?.meta.name).toBe("Renamed");
    expect(Object.keys((rec!.scene as Scene).objects)).toEqual(["w1"]);
    expect((await repo.list())[0]?.id).toBe(a.id); // saving bumps it to the top

    await repo.remove(a.id);
    expect(await repo.get(a.id)).toBeNull();
    expect(await repo.list()).toHaveLength(1);
  });

  it("keeps a bounded version history, newest first, and can read old versions", async () => {
    const p = await repo.create("P", emptyScene());
    for (let i = 0; i < 25; i++) await repo.saveVersion(p.id, `v${i}`, emptyScene());
    const versions = await repo.listVersions(p.id);
    expect(versions).toHaveLength(20);
    expect(versions[0]?.label).toBe("v24");
    expect(await repo.getVersion(p.id, versions[0]!.id)).toMatchObject({ schemaVersion: 2 });
    expect(await repo.getVersion(p.id, "nope")).toBeNull();
  });

  it("treats corrupt entries as missing and rejects saves to unknown projects", async () => {
    const p = await repo.create("P", emptyScene());
    mem.setItem(`planwright:project:${p.id}`, "{not json");
    expect(await repo.get(p.id)).toBeNull();
    await expect(repo.save("ghost", { name: "x" })).rejects.toThrow(/not found/);
  });

  it("does not support sharing", async () => {
    await expect(repo.share()).rejects.toBeInstanceOf(UnsupportedError);
    expect(await repo.listShares()).toEqual([]);
  });

  it("surfaces storage-full errors", async () => {
    const full = { getItem: () => null, setItem: () => { throw new Error("quota"); }, removeItem: () => undefined };
    await expect(new LocalRepository(full).create("x", emptyScene())).rejects.toThrow(/storage full/);
  });
});

describe("projectStore", () => {
  beforeEach(() => {
    useProjectStore.getState().setRepo(new LocalRepository(new MemoryStorage()));
    useSceneStore.getState().load(emptyScene());
    useUnderlayStore.getState().load([]);
  });

  it("creates and opens a project, then round-trips edits through save and open", async () => {
    await useProjectStore.getState().create("House");
    const id = useProjectStore.getState().current!.id;
    useSceneStore.getState().load(wallScene());
    await useProjectStore.getState().saveNow();
    expect(useProjectStore.getState().status).toBe("saved");

    useSceneStore.getState().load(emptyScene());
    expect(await useProjectStore.getState().open(id)).toBe(true);
    expect(Object.keys(useSceneStore.getState().scene.objects)).toEqual(["w1"]);
    expect(useSceneStore.getState().past).toHaveLength(0); // opening clears undo history
  });

  it("upgrades a v1 document when opening it", async () => {
    const repo = useProjectStore.getState().repo;
    const meta = await repo.create("Old", emptyScene());
    await repo.save(meta.id, { scene: { schemaVersion: 1, levels: [{ id: "L0", name: "G", elevation: 0 }], objects: {} } as unknown as Scene });
    expect(await useProjectStore.getState().open(meta.id)).toBe(true);
    expect(useSceneStore.getState().scene.schemaVersion).toBe(2);
  });

  it("refuses to open a document from a newer schema and reports why", async () => {
    const repo = useProjectStore.getState().repo;
    const meta = await repo.create("Future", emptyScene());
    await repo.save(meta.id, { scene: { schemaVersion: 99 } as unknown as Scene });
    expect(await useProjectStore.getState().open(meta.id)).toBe(false);
    expect(useProjectStore.getState().error).toMatch(/newer schema/);
    expect(useProjectStore.getState().current).toBeNull();
  });

  it("never saves a read-only (viewer) project", async () => {
    await useProjectStore.getState().create("Shared");
    useProjectStore.setState({ current: { ...useProjectStore.getState().current!, sharedRole: "viewer" } });
    expect(isReadOnly(useProjectStore.getState().current)).toBe(true);
    await useProjectStore.getState().saveNow();
    expect(useProjectStore.getState().status).not.toBe("saving");
    expect(useProjectStore.getState().status).not.toBe("saved");
  });

  describe("autosave", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("saves once, shortly after the last edit, and not when a project is merely loaded", async () => {
      await useProjectStore.getState().create("Auto");
      const repo = useProjectStore.getState().repo;
      const save = vi.spyOn(repo, "save");
      const stop = startAutosave(1000);

      await useProjectStore.getState().open(useProjectStore.getState().current!.id);
      await vi.advanceTimersByTimeAsync(2000);
      expect(save).not.toHaveBeenCalled(); // loading is not an edit

      useSceneStore.getState().upsert(wallScene().objects["w1"]!);
      await vi.advanceTimersByTimeAsync(600);
      useSceneStore.getState().update("w1", { thickness: 0.3 }); // resets the debounce
      await vi.advanceTimersByTimeAsync(900);
      expect(save).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(save).toHaveBeenCalledTimes(1);
      stop();
    });
  });
});
