import { useEffect } from "react";
import { Canvas } from "@react-three/fiber";
import { Grid, OrbitControls } from "@react-three/drei";
import { MOUSE } from "three";
import { useSceneStore } from "./store/sceneStore";
import { useToolStore } from "./store/toolStore";
import { SceneObjects } from "./viewport/SceneObjects";
import { DrawLayer } from "./viewport/DrawLayer";
import { UnderlayLayer } from "./viewport/UnderlayLayer";
import { Toolbar, TOOLS } from "./ui/Toolbar";
import { PropertyPanel } from "./ui/PropertyPanel";
import { ChatPanel } from "./ui/ChatPanel";
import { Dashboard } from "./ui/Dashboard";
import { ProjectBar } from "./ui/ProjectBar";
import { initAuth } from "./store/authStore";
import { startAutosave, useProjectStore } from "./store/projectStore";

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      const tools = useToolStore.getState();
      const scene = useSceneStore.getState();
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); return e.shiftKey ? scene.redo() : scene.undo(); }
      if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); return scene.redo(); }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === "escape") return tools.cancel();
      if (k === "enter") return tools.finish();
      if (k === "delete" || k === "backspace") return tools.deleteSelected();
      if (e.shiftKey) return; // reserved for modifier shortcuts
      const match = TOOLS.find((x) => x.key.toLowerCase() === k);
      if (match) tools.setTool(match.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export function App() {
  useShortcuts();
  const hasProject = useProjectStore((s) => s.current !== null);
  useEffect(() => {
    const stopAuth = initAuth();
    const stopSave = startAutosave();
    void useProjectStore.getState().refresh();
    return () => { stopAuth(); stopSave(); };
  }, []);
  const tool = useToolStore((s) => s.tool);
  const selecting = tool === "select";

  return (
    <div style={{ height: "100%", position: "relative" }}>
      {!hasProject && <Dashboard />}
      <ProjectBar />
      <Toolbar />
      <PropertyPanel />
      <ChatPanel />
      <Canvas camera={{ position: [6, 8, 8] }} onContextMenu={(e) => e.preventDefault()}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[5, 10, 5]} />
        <Grid infiniteGrid cellSize={0.5} sectionSize={5} />
        {/* Plan y (north) maps to world -z: the negative scale makes the 3D view match the plan frame. */}
        <group scale={[1, 1, -1]}>
          <SceneObjects />
          <UnderlayLayer />
          <DrawLayer />
        </group>
        <OrbitControls
          makeDefault
          mouseButtons={
            selecting
              ? { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }
              : { MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }
          }
        />
      </Canvas>
    </div>
  );
}
