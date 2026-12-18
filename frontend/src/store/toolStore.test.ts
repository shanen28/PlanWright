import { beforeEach, describe, expect, it } from "vitest";
import { emptyScene } from "@planwright/shared";
import { useSceneStore } from "./sceneStore";
import { useToolStore } from "./toolStore";

const tool = () => useToolStore.getState();
const objects = () => Object.values(useSceneStore.getState().scene.objects);
const clickAt = (x: number, y: number) => { tool().move({ x, y }); tool().click(); };

beforeEach(() => {
  useSceneStore.setState({ scene: emptyScene(), past: [], future: [] });
  useToolStore.setState({ tool: "select", draft: [], cursor: null, hover: null, selectedId: null, activeLevelId: "L0" });
});

describe("levels", () => {
  it("draws on the active level and only snaps to objects on it", () => {
    tool().setTool("wall");
    clickAt(0, 0); clickAt(4, 0);
    tool().cancel();
    const l1 = useSceneStore.getState().addLevel();
    tool().setActiveLevel(l1);
    tool().setTool("wall");
    tool().move({ x: 0.1, y: 0.1 });
    expect(tool().snapKind).toBe("grid"); // L0's endpoint at (0,0) is not a snap target here
    clickAt(1, 1); clickAt(2, 1);
    const walls = objects().filter((o) => o.type === "wall");
    expect(walls.map((w) => w.levelId)).toEqual(["L0", l1]);
  });

  it("does not hover walls from another level", () => {
    tool().setTool("wall");
    clickAt(0, 0); clickAt(4, 0);
    tool().setActiveLevel(useSceneStore.getState().addLevel());
    tool().setTool("door");
    tool().move({ x: 2, y: 0.1 });
    expect(tool().hover).toBeNull();
  });
});

describe("wall tool", () => {
  it("chains walls, snapping to grid and to the previous endpoint", () => {
    tool().setTool("wall");
    clickAt(0.02, 0.03);
    clickAt(4.01, 0.02);
    clickAt(4.0, 3.04);
    const walls = objects().filter((o) => o.type === "wall");
    expect(walls).toHaveLength(2);
    expect(walls[0]).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 4, y: 0 } });
    expect(walls[1]).toMatchObject({ start: { x: 4, y: 0 }, end: { x: 4, y: 3 } });
  });

  it("escape cancels the draft without creating anything", () => {
    tool().setTool("wall");
    clickAt(0, 0);
    tool().cancel();
    expect(tool().draft).toEqual([]);
    expect(objects()).toHaveLength(0);
  });
});

describe("polygon tools", () => {
  it("closes a room by clicking the first point", () => {
    tool().setTool("room");
    clickAt(0, 0); clickAt(4, 0); clickAt(4, 3); clickAt(0, 3);
    clickAt(0.05, 0.05); // snaps onto the first vertex and closes
    const rooms = objects().filter((o) => o.type === "room");
    expect(rooms).toHaveLength(1);
    expect(tool().draft).toEqual([]);
  });

  it("finish() ignores drafts with fewer than 3 points", () => {
    tool().setTool("slab");
    clickAt(0, 0); clickAt(1, 0);
    tool().finish();
    expect(objects()).toHaveLength(0);
  });
});

describe("openings", () => {
  it("places a door on the hovered wall, centred and clamped", () => {
    tool().setTool("wall");
    clickAt(0, 0); clickAt(4, 0);
    tool().setTool("door");
    clickAt(2, 0.2);
    const door = objects().find((o) => o.type === "opening");
    expect(door).toMatchObject({ kind: "door", offset: 1.55, width: 0.9 });
    clickAt(0.1, 0.1); // near the start: clamped to 0
    expect(objects().filter((o) => o.type === "opening")).toHaveLength(2);
  });

  it("does nothing when no wall is nearby", () => {
    tool().setTool("window");
    clickAt(10, 10);
    expect(objects()).toHaveLength(0);
  });
});

describe("selection", () => {
  it("deletes the selected object", () => {
    tool().setTool("wall");
    clickAt(0, 0); clickAt(4, 0);
    const id = objects()[0]!.id;
    tool().setTool("select");
    tool().select(id);
    tool().deleteSelected();
    expect(objects()).toHaveLength(0);
  });
});

describe("stair, roof and furniture tools", () => {
  it("places a stair whose rise is the storey height, or reports why it was rejected", () => {
    tool().setTool("stair");
    clickAt(0, 0); clickAt(1, 0); // 3 m rise in 1 m of run: too steep
    expect(objects()).toHaveLength(0);
    expect(tool().error).toMatch(/comfort/);
    tool().cancel();
    tool().setTool("stair");
    clickAt(0, 0); clickAt(4.2, 0);
    expect(objects()[0]).toMatchObject({ type: "stair", rise: 3 });
    expect(tool().error).toBeNull();
  });

  it("uses the distance to the next level as the stair rise", () => {
    useSceneStore.getState().updateLevel("L0", {});
    useSceneStore.getState().addLevel();
    useSceneStore.getState().updateLevel("L1", { elevation: 2.8 });
    tool().setTool("stair");
    clickAt(0, 0); clickAt(4, 0);
    expect(objects()[0]).toMatchObject({ type: "stair", rise: 2.8 });
  });

  it("closes a roof outline", () => {
    tool().setTool("roof");
    clickAt(0, 0); clickAt(6, 0); clickAt(6, 4); clickAt(0, 4); tool().finish();
    expect(objects()[0]).toMatchObject({ type: "roof", pitchDeg: 30 });
  });

  it("places the chosen catalog item at the snapped cursor", () => {
    tool().setTool("furniture");
    tool().setFurniture("bed-double");
    clickAt(2.02, 3.01);
    expect(objects()[0]).toMatchObject({ type: "furniture", catalogId: "bed-double", position: { x: 2, y: 3 }, size: { w: 1.6, d: 2, h: 0.55 } });
  });

  it("explains a rejected opening", () => {
    tool().setTool("wall");
    clickAt(0, 0); clickAt(1, 0);
    tool().setTool("door");
    clickAt(0.5, 0.1);
    clickAt(0.5, 0.1); // overlaps the first door
    expect(tool().error).toMatch(/overlaps|extends/);
  });
});
