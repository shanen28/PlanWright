import type { Scene, Vec2 } from "../types/scene";
import { dist } from "../geometry/vec";

export interface TopologyNode {
  id: number;
  at: Vec2;
  wallIds: string[];
}

export interface Topology {
  nodes: TopologyNode[];
  /** Nodes where only one wall ends: likely gaps in a boundary. */
  deadEnds: number[];
  /** Connected groups of walls. */
  components: string[][];
  /** Components in which every node joins exactly two walls: closed rings, i.e. enclosable rooms. */
  closedLoops: string[][];
}

/** Wall connectivity on one level; endpoints closer than `tol` are the same node. */
export function analyzeTopology(scene: Scene, levelId: string, tol = 0.05): Topology {
  const walls = Object.values(scene.objects).filter((o) => o.type === "wall" && o.levelId === levelId);
  const nodes: TopologyNode[] = [];
  const nodeFor = (p: Vec2, wallId: string) => {
    let n = nodes.find((x) => dist(x.at, p) <= tol);
    if (!n) { n = { id: nodes.length, at: p, wallIds: [] }; nodes.push(n); }
    n.wallIds.push(wallId);
    return n.id;
  };
  const ends = new Map<string, [number, number]>();
  for (const w of walls) if (w.type === "wall") ends.set(w.id, [nodeFor(w.start, w.id), nodeFor(w.end, w.id)]);

  // Union-find over walls sharing a node.
  const parent = new Map<string, string>(walls.map((w) => [w.id, w.id]));
  const find = (x: string): string => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x)!)), parent.get(x)!));
  for (const n of nodes) for (const w of n.wallIds.slice(1)) parent.set(find(w), find(n.wallIds[0]!));

  const groups = new Map<string, string[]>();
  for (const w of walls) {
    const r = find(w.id);
    groups.set(r, [...(groups.get(r) ?? []), w.id]);
  }
  const components = [...groups.values()].map((g) => g.sort());
  const closedLoops = components.filter((ids) => {
    if (ids.length < 3) return false;
    const used = new Set(ids.flatMap((id) => ends.get(id)!));
    return [...used].every((nid) => nodes[nid]!.wallIds.filter((w) => ids.includes(w)).length === 2);
  });
  return {
    nodes,
    deadEnds: nodes.filter((n) => n.wallIds.length === 1).map((n) => n.id),
    components,
    closedLoops,
  };
}
