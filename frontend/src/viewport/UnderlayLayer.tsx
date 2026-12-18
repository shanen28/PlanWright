import { Suspense } from "react";
import { useLoader } from "@react-three/fiber";
import { DoubleSide, TextureLoader } from "three";
import { useUnderlayStore } from "../store/underlayStore";
import { useActiveLevel } from "../store/useActiveLevel";
import type { Underlay } from "../persistence/types";

function Picture({ u, elevation }: { u: Underlay; elevation: number }) {
  const texture = useLoader(TextureLoader, u.src);
  const h = u.widthM / u.aspect;
  // Inside the plan frame (x, y → world x, z): rotate by -rotation about the corner, lay flat with the
  // image's top toward plan +y, and sit just below the grid-level geometry to avoid z-fighting.
  return (
    <group position={[u.x, elevation - 0.002, u.y]} rotation={[0, (-u.rotationDeg * Math.PI) / 180, 0]}>
      <mesh position={[u.widthM / 2, 0, h / 2]} rotation={[Math.PI / 2, 0, 0]} renderOrder={-1}>
        <planeGeometry args={[u.widthM, h]} />
        <meshBasicMaterial map={texture} transparent opacity={u.opacity} side={DoubleSide} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Reference images for tracing, shown on the active level only. */
export function UnderlayLayer() {
  const underlays = useUnderlayStore((s) => s.underlays);
  const active = useActiveLevel();
  return (
    <>
      {underlays.filter((u) => u.levelId === active.id).map((u) => (
        <Suspense key={u.id} fallback={null}>
          <Picture u={u} elevation={active.elevation} />
        </Suspense>
      ))}
    </>
  );
}
