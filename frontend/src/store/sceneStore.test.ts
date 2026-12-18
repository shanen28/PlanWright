import { beforeEach, describe, expect, it } from "vitest";
import { emptyScene, type SceneObject } from "@planwright/shared";
import { useSceneStore } from "./sceneStore";

const wall: SceneObject = {
  id: "w1", levelId: "L0", type: "wall",
  start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2, height: 2.7,
};

describe("sceneStore", () => {
  beforeEach(() => useSceneStore.setState({ scene: emptyScene(), past: [], future: [] }));

  it("adds, undoes and redoes", () => {
    const s = useSceneStore.getState();
    expect(s.upsert(wall)).toBe(true);
    expect(Object.keys(useSceneStore.getState().scene.objects)).toEqual(["w1"]);
    useSceneStore.getState().undo();
    expect(useSceneStore.getState().scene.objects).toEqual({});
    useSceneStore.getState().redo();
    expect(useSceneStore.getState().scene.objects["w1"]).toBeDefined();
  });

  it("updates properties through validation, with undo", () => {
    useSceneStore.getState().upsert(wall);
    expect(useSceneStore.getState().update("w1", { thickness: 0.3 })).toBe(true);
    expect(useSceneStore.getState().scene.objects["w1"]).toMatchObject({ thickness: 0.3 });
    expect(useSceneStore.getState().update("w1", { thickness: -1 })).toBe(false);
    expect(useSceneStore.getState().update("w1", { end: { x: 0, y: 0 } })).toBe(false);
    expect(useSceneStore.getState().update("nope", { thickness: 1 })).toBe(false);
    useSceneStore.getState().undo();
    expect(useSceneStore.getState().scene.objects["w1"]).toMatchObject({ thickness: 0.2 });
  });

  it("rejects shrinking a wall below an opening it hosts", () => {
    const s = useSceneStore.getState();
    s.upsert(wall);
    s.upsert({ id: "d1", levelId: "L0", type: "opening", kind: "door", wallId: "w1", offset: 3, width: 0.9, height: 2.1, sill: 0 });
    expect(useSceneStore.getState().update("w1", { end: { x: 2, y: 0 } })).toBe(false);
  });

  it("removing a wall also removes its openings", () => {
    const s = useSceneStore.getState();
    s.upsert(wall);
    s.upsert({ id: "d1", levelId: "L0", type: "opening", kind: "door", wallId: "w1", offset: 1, width: 0.9, height: 2.1, sill: 0 });
    useSceneStore.getState().remove("w1");
    expect(useSceneStore.getState().scene.objects).toEqual({});
  });

  it("adds levels above the top one and removes a level with its contents", () => {
    const id = useSceneStore.getState().addLevel();
    expect(id).toBe("L1");
    expect(useSceneStore.getState().scene.levels[1]).toMatchObject({ elevation: 3 });
    useSceneStore.getState().upsert({ ...wall, id: "w2", levelId: "L1" });
    expect(useSceneStore.getState().removeLevel("L1")).toBe(true);
    expect(useSceneStore.getState().scene.objects).toEqual({});
    expect(useSceneStore.getState().removeLevel("L0")).toBe(false); // last level stays
  });

  it("rejects objects that make the scene invalid", () => {
    expect(useSceneStore.getState().upsert({ ...wall, end: { x: 0, y: 0 } })).toBe(false);
    expect(useSceneStore.getState().past).toHaveLength(0);
  });
});
