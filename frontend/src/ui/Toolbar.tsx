import { FURNITURE } from "@planwright/shared";
import { exportAndDownload, hasExportableGeometry } from "../export/exporters";
import { useSceneStore } from "../store/sceneStore";
import { useToolStore, type Tool } from "../store/toolStore";

export const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: "select", label: "Select", key: "V" },
  { id: "wall", label: "Wall", key: "W" },
  { id: "room", label: "Room", key: "R" },
  { id: "slab", label: "Slab", key: "S" },
  { id: "roof", label: "Roof", key: "O" },
  { id: "stair", label: "Stair", key: "T" },
  { id: "door", label: "Door", key: "D" },
  { id: "window", label: "Window", key: "N" },
  { id: "furniture", label: "Furniture", key: "F" },
];

const HINTS: Record<Tool, string> = {
  select: "Click an object to select it; Delete removes it. Left-drag orbits.",
  wall: "Click to place points; Esc or Enter ends the chain. Right-drag orbits.",
  room: "Click corners; click the first point or press Enter to close.",
  slab: "Click corners; click the first point or press Enter to close.",
  roof: "Click the outline corners; click the first point or press Enter to close. Gable over the outline's bounding box.",
  stair: "Click the bottom of the stair, then the top. Rise is the height to the next level (3 m if none).",
  furniture: "Pick an item, then click to place it.",
  door: "Hover a wall and click to place a door.",
  window: "Hover a wall and click to place a window.",
};

export function Toolbar() {
  const tool = useToolStore((s) => s.tool);
  const setTool = useToolStore((s) => s.setTool);
  const error = useToolStore((s) => s.error);
  const furnitureId = useToolStore((s) => s.furnitureId);
  const setFurniture = useToolStore((s) => s.setFurniture);
  const canUndo = useSceneStore((s) => s.past.length > 0);
  const canRedo = useSceneStore((s) => s.future.length > 0);
  const exportable = useSceneStore((s) => hasExportableGeometry(s.scene));
  const undo = useSceneStore((s) => s.undo);
  const redo = useSceneStore((s) => s.redo);

  return (
    <div style={{ position: "absolute", zIndex: 1, top: 8, left: 8, display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, maxWidth: 560, background: "#fffd", padding: 6, borderRadius: 8, boxShadow: "0 1px 4px #0003" }}>
        {TOOLS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTool(t.id)}
            title={`${t.label} (${t.key})`}
            aria-pressed={tool === t.id}
            style={{ fontWeight: tool === t.id ? 700 : 400, background: tool === t.id ? "#dbe8ff" : undefined }}
          >
            {t.label} <small>{t.key}</small>
          </button>
        ))}
        <span style={{ width: 8 }} />
        <button onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">Undo</button>
        <button onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">Redo</button>
        <span style={{ width: 8 }} />
        {(["glb", "obj", "stl", "dxf"] as const).map((f) => (
          <button
            key={f}
            disabled={!exportable}
            title={`Export as ${f.toUpperCase()}`}
            onClick={() => exportAndDownload(useSceneStore.getState().scene, f).catch((e) => alert(`Export failed: ${e}`))}
          >
            {f.toUpperCase()}
          </button>
        ))}
      </div>
      {tool === "furniture" && (
        <select value={furnitureId} onChange={(e) => setFurniture(e.target.value)} aria-label="Furniture item">
          {FURNITURE.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      )}
      <div style={{ background: "#fffd", padding: "4px 8px", borderRadius: 6, fontSize: 12, maxWidth: 480 }}>{HINTS[tool]}</div>
      {error && <div role="alert" style={{ background: "#ffe5e5", color: "#a00", padding: "4px 8px", borderRadius: 6, fontSize: 12 }}>{error}</div>}
    </div>
  );
}
