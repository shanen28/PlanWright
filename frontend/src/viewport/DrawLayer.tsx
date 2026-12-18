import { Html, Line } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { dist } from "@planwright/shared";
import { useSceneStore } from "../store/sceneStore";
import { useToolStore } from "../store/toolStore";
import { calibrationClick, useUnderlayStore } from "../store/underlayStore";
import { useActiveLevel } from "../store/useActiveLevel";
import { OpeningBox } from "./SceneObjects";

const KIND_COLOR = { endpoint: "#e5484d", midpoint: "#f5a524", edge: "#30a46c", axis: "#8e4ec6", grid: "#4f8cff", none: "#999" } as const;

export function DrawLayer() {
  const tool = useToolStore((s) => s.tool);
  const draft = useToolStore((s) => s.draft);
  const cursor = useToolStore((s) => s.cursor);
  const snapKind = useToolStore((s) => s.snapKind);
  const hover = useToolStore((s) => s.hover);
  const move = useToolStore((s) => s.move);
  const click = useToolStore((s) => s.click);
  const select = useToolStore((s) => s.select);
  const objects = useSceneStore((s) => s.scene.objects);
  const active = useActiveLevel();

  const drawing = ["wall", "room", "slab", "roof", "stair", "furniture"].includes(tool);
  const opening = tool === "door" || tool === "window";

  const onMove = (e: ThreeEvent<PointerEvent>) => move({ x: e.point.x, y: -e.point.z });
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4) return; // a drag (camera orbit), not a click
    const calibrating = useUnderlayStore.getState().calibratingId;
    if (calibrating) return calibrationClick({ x: e.point.x, y: -e.point.z });
    if (tool === "select") return select(null);
    move({ x: e.point.x, y: -e.point.z }); // taps/clicks without a prior hover still need a snapped cursor
    click();
  };

  const pts: [number, number, number][] = [...draft, ...(cursor && drawing ? [cursor] : [])].map((p) => [p.x, 0.03, p.y]);
  const last = draft.at(-1);
  const hoverWall = hover ? objects[hover.wallId] : undefined;

  return (
    <group position={[0, active.elevation, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} onPointerMove={onMove} onClick={onClick}>
        <planeGeometry args={[2000, 2000]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {drawing && pts.length >= 2 && <Line points={pts} color="#4f8cff" lineWidth={2} />}

      {drawing && cursor && (
        <mesh position={[cursor.x, 0.05, cursor.y]}>
          <sphereGeometry args={[0.06, 12, 12]} />
          <meshBasicMaterial color={KIND_COLOR[snapKind]} />
        </mesh>
      )}

      {drawing && last && cursor && dist(last, cursor) > 1e-6 && (
        <Html position={[(last.x + cursor.x) / 2, 0.3, (last.y + cursor.y) / 2]} center style={{ pointerEvents: "none" }}>
          <div style={{ background: "#111c", color: "#fff", padding: "2px 6px", borderRadius: 4, fontSize: 12, whiteSpace: "nowrap" }}>
            {dist(last, cursor).toFixed(2)} m
          </div>
        </Html>
      )}

      {opening && hover && hoverWall?.type === "wall" && (
        <OpeningBox wall={hoverWall} {...hover} color={tool === "door" ? "#8a5a3c" : "#7fb6d9"} opacity={0.6} />
      )}
    </group>
  );
}
