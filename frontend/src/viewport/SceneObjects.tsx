import { useMemo } from "react";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Shape } from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { ObjectOf, SceneObject, Vec2 } from "@planwright/shared";
import { getFurniture, getMaterial, pointAlongWall, resolveRoof, resolveStair, wallLength } from "@planwright/shared";
import { useSceneStore } from "../store/sceneStore";
import { useChatStore } from "../store/chatStore";
import { useToolStore } from "../store/toolStore";
import { useActiveLevel } from "../store/useActiveLevel";

type Wall = Extract<SceneObject, { type: "wall" }>;
type Click = (e: ThreeEvent<MouseEvent>) => void;
const SELECTED = "#4f8cff";

/** Ground-plane coordinates (x, y) map to world (x, z). */
const wallAngle = (w: Pick<Wall, "start" | "end">) => -Math.atan2(w.end.y - w.start.y, w.end.x - w.start.x);

export function OpeningBox(props: {
  wall: Wall; offset: number; width: number; height: number; sill: number;
  color: string; opacity?: number; onClick?: Click;
}) {
  const { wall, offset, width, height, sill, color, opacity = 1, onClick } = props;
  const c = pointAlongWall(wall, offset + width / 2);
  return (
    <mesh position={[c.x, sill + height / 2, c.y]} rotation={[0, wallAngle(wall), 0]} onClick={onClick}>
      <boxGeometry args={[width, height, wall.thickness + 0.04]} />
      <meshStandardMaterial color={color} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  );
}

function PolygonMesh({ outline, y, color, opacity, onClick }: {
  outline: readonly Vec2[]; y: number; color: string; opacity: number; onClick?: Click;
}) {
  // Rotating by -90° about X sends shape-y to world -z, so flip y when building the shape.
  const shape = useMemo(() => {
    const s = new Shape();
    outline.forEach((p, i) => (i === 0 ? s.moveTo(p.x, -p.y) : s.lineTo(p.x, -p.y)));
    return s;
  }, [outline]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} onClick={onClick}>
      <shapeGeometry args={[shape]} />
      <meshStandardMaterial color={color} transparent opacity={opacity} side={DoubleSide} />
    </mesh>
  );
}

/** Roof triangles are in scene space (z up); swapping y/z into world space mirrors them, so reverse the winding. */
function RoofMesh({ o, color, onClick }: { o: ObjectOf<"roof">; color: string; onClick: Click }) {
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    const pos: number[] = [];
    for (const [p, q, r] of resolveRoof(o.outline, o.pitchDeg).triangles) {
      for (const v of [p, r, q]) pos.push(v.x, v.z, v.y);
    }
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }, [o.outline, o.pitchDeg]);
  // Sits on top of the walls of its level.
  return (
    <mesh geometry={geo} position={[0, 2.7, 0]} onClick={onClick}>
      <meshStandardMaterial color={color} side={DoubleSide} />
    </mesh>
  );
}

function StairMesh({ o, color, onClick }: { o: ObjectOf<"stair">; color: string; onClick: Click }) {
  const r = useMemo(() => resolveStair(o), [o]);
  return (
    <group position={[o.start.x, 0, o.start.y]} rotation={[0, -Math.atan2(o.end.y - o.start.y, o.end.x - o.start.x), 0]}>
      {r.nosings.map((n, i) => (
        <mesh key={i} position={[r.tread * (i + 0.5), n.z / 2, 0]} onClick={onClick}>
          <boxGeometry args={[r.tread, n.z, o.width]} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
    </group>
  );
}

export function SceneObjects() {
  const proposal = useChatStore((s) => s.proposal);
  const sceneObjects = useSceneStore((s) => s.scene.objects);
  const sceneLevels = useSceneStore((s) => s.scene.levels);
  // While the assistant's proposal is pending, show the drawing as it would look with it applied.
  const objects = proposal?.preview.objects ?? sceneObjects;
  const levels = proposal?.preview.levels ?? sceneLevels;
  const tool = useToolStore((s) => s.tool);
  const selectedId = useToolStore((s) => s.selectedId);
  const select = useToolStore((s) => s.select);
  const active = useActiveLevel();

  const tint = (id: string, base: string) =>
    proposal?.addedIds.includes(id) ? "#30a46c" : id === selectedId ? SELECTED : base;

  function renderObject(o: SceneObject) {
    // Only the active level is editable; lower levels are visible context.
    const pick: Click = (e) => {
      if (proposal || tool !== "select" || e.delta > 4 || o.levelId !== active.id) return;
      e.stopPropagation();
      select(o.id);
    };
    // Doors and windows are placed by pointing at the wall face. The face is above the ground plane, so
    // the ground-plane cursor would land behind the wall; use the point on the wall itself instead.
    const placing = tool === "door" || tool === "window";
    const hoverWall = (e: ThreeEvent<PointerEvent>) => {
      if (o.levelId !== active.id) return;
      e.stopPropagation();
      useToolStore.getState().move({ x: e.point.x, y: -e.point.z });
    };
    const placeOnWall: Click = (e) => {
      if (e.delta > 4 || o.levelId !== active.id) return;
      e.stopPropagation();
      useToolStore.getState().move({ x: e.point.x, y: -e.point.z });
      useToolStore.getState().click();
    };
    switch (o.type) {
      case "wall": {
        const mid = pointAlongWall(o, wallLength(o) / 2);
        return (
          <mesh
            position={[mid.x, o.height / 2, mid.y]} rotation={[0, wallAngle(o), 0]}
            onClick={placing ? placeOnWall : pick} onPointerMove={placing ? hoverWall : undefined}
          >
            <boxGeometry args={[wallLength(o), o.height, o.thickness]} />
            <meshStandardMaterial color={tint(o.id, getMaterial(o.material)?.color ?? "#d9d4c7")} />
          </mesh>
        );
      }
      case "opening": {
        const wall = objects[o.wallId];
        if (wall?.type !== "wall") return null;
        return (
          <OpeningBox
            wall={wall} offset={o.offset} width={o.width} height={o.height} sill={o.sill}
            color={tint(o.id, o.kind === "door" ? "#8a5a3c" : "#7fb6d9")} onClick={pick}
          />
        );
      }
      case "room":
        return <PolygonMesh outline={o.outline} y={0.02} color={tint(o.id, getMaterial(o.material)?.color ?? "#e8c27a")} opacity={0.6} onClick={pick} />;
      case "slab":
        return <PolygonMesh outline={o.outline} y={0.01} color={tint(o.id, getMaterial(o.material)?.color ?? "#9aa0a6")} opacity={0.9} onClick={pick} />;
      case "roof":
        return <RoofMesh o={o} color={tint(o.id, getMaterial(o.material)?.color ?? "#8c3b2e")} onClick={pick} />;
      case "stair":
        return <StairMesh o={o} color={tint(o.id, "#b08968")} onClick={pick} />;
      case "furniture":
        return (
          <mesh position={[o.position.x, o.size.h / 2, o.position.y]} rotation={[0, (-o.rotationDeg * Math.PI) / 180, 0]} onClick={pick}>
            <boxGeometry args={[o.size.w, o.size.h, o.size.d]} />
            <meshStandardMaterial color={tint(o.id, getFurniture(o.catalogId)?.color ?? "#888")} />
          </mesh>
        );
      default:
        return null;
    }
  }

  return (
    <>
      {Object.values(objects).map((o) => {
        const elevation = levels.find((l) => l.id === o.levelId)?.elevation ?? 0;
        if (elevation > active.elevation) return null; // hide levels above the one being edited
        return (
          <group key={o.id} position={[0, elevation, 0]}>
            {renderObject(o)}
          </group>
        );
      })}
    </>
  );
}
