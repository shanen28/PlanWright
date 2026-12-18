import type { Level } from "@planwright/shared";
import { useSceneStore } from "./sceneStore";
import { useToolStore } from "./toolStore";

/** The level being edited; falls back to the first level if the stored id vanished (e.g. after undo). */
export function useActiveLevel(): Level {
  const levels = useSceneStore((s) => s.scene.levels);
  const id = useToolStore((s) => s.activeLevelId);
  return levels.find((l) => l.id === id) ?? levels[0]!;
}
