import { useEffect, useState } from "react";
import { MATERIALS, wallLength, type SceneObject } from "@planwright/shared";
import { useSceneStore } from "../store/sceneStore";
import { useToolStore } from "../store/toolStore";
import { useActiveLevel } from "../store/useActiveLevel";
import { resetCalibration, useUnderlayStore } from "../store/underlayStore";
import { readUnderlayFile } from "../import/readFile";

const panel: React.CSSProperties = {
  position: "absolute", zIndex: 1, top: 8, right: 8, width: 240, maxHeight: "calc(100% - 16px)",
  overflowY: "auto", background: "#fffd", padding: 10, borderRadius: 8, boxShadow: "0 1px 4px #0003",
  fontSize: 13, display: "flex", flexDirection: "column", gap: 12,
};
const row: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 };
const input: React.CSSProperties = { width: 78, textAlign: "right" };

/** Edits are held as text and committed on Enter/blur; the scene rejects invalid values and the field reverts. */
export function NumberField({ label, value, unit = "m", onCommit }: {
  label: string; value: number; unit?: string; onCommit: (v: number) => boolean;
}) {
  const fmt = (v: number) => String(Math.round(v * 1000) / 1000);
  const [text, setText] = useState(fmt(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(fmt(value)); setBad(false); }, [value]);

  const commit = () => {
    const v = Number(text);
    if (text.trim() === "" || !Number.isFinite(v) || v === value) return setText(fmt(value));
    const ok = onCommit(v);
    setBad(!ok);
    if (!ok) setText(fmt(value));
  };

  return (
    <label style={row}>
      <span>{label}</span>
      <span>
        <input
          style={{ ...input, borderColor: bad ? "#e5484d" : undefined }}
          value={text} inputMode="decimal" aria-invalid={bad}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setText(fmt(value)); }}
        />{" "}
        <small>{unit}</small>
      </span>
    </label>
  );
}

function ObjectFields({ obj }: { obj: SceneObject }) {
  const update = useSceneStore((s) => s.update);
  const set = (key: string) => (v: number) => update(obj.id, { [key]: v });
  const setPt = (key: "start" | "end", axis: "x" | "y") => (v: number) =>
    update(obj.id, { [key]: { ...(obj as { start: { x: number; y: number }; end: { x: number; y: number } })[key], [axis]: v } });

  const materialField = (
    <label style={row}>
      <span>Material</span>
      <select
        value={"material" in obj ? obj.material ?? "" : ""}
        onChange={(e) => update(obj.id, { material: e.target.value || undefined })}
      >
        <option value="">Default</option>
        {MATERIALS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
  );

  switch (obj.type) {
    case "furniture":
      return (
        <>
          <NumberField label="Rotation" unit="°" value={obj.rotationDeg} onCommit={set("rotationDeg")} />
          <NumberField label="X" value={obj.position.x} onCommit={(v) => update(obj.id, { position: { ...obj.position, x: v } })} />
          <NumberField label="Y" value={obj.position.y} onCommit={(v) => update(obj.id, { position: { ...obj.position, y: v } })} />
          <NumberField label="Width" value={obj.size.w} onCommit={(v) => update(obj.id, { size: { ...obj.size, w: v } })} />
          <NumberField label="Depth" value={obj.size.d} onCommit={(v) => update(obj.id, { size: { ...obj.size, d: v } })} />
          <NumberField label="Height" value={obj.size.h} onCommit={(v) => update(obj.id, { size: { ...obj.size, h: v } })} />
        </>
      );
    case "roof":
      return (
        <>
          <NumberField label="Pitch" unit="°" value={obj.pitchDeg} onCommit={set("pitchDeg")} />
          {materialField}
        </>
      );
    case "stair":
      return (
        <>
          <NumberField label="Width" value={obj.width} onCommit={set("width")} />
          <NumberField label="Total rise" value={obj.rise} onCommit={set("rise")} />
        </>
      );
    case "wall":
      return (
        <>
          {materialField}
          <div style={row}><span>Length</span><b>{wallLength(obj).toFixed(2)} m</b></div>
          <NumberField label="Thickness" value={obj.thickness} onCommit={set("thickness")} />
          <NumberField label="Height" value={obj.height} onCommit={set("height")} />
          <NumberField label="Start X" value={obj.start.x} onCommit={setPt("start", "x")} />
          <NumberField label="Start Y" value={obj.start.y} onCommit={setPt("start", "y")} />
          <NumberField label="End X" value={obj.end.x} onCommit={setPt("end", "x")} />
          <NumberField label="End Y" value={obj.end.y} onCommit={setPt("end", "y")} />
        </>
      );
    case "opening":
      return (
        <>
          <NumberField label="Offset" value={obj.offset} onCommit={set("offset")} />
          <NumberField label="Width" value={obj.width} onCommit={set("width")} />
          <NumberField label="Height" value={obj.height} onCommit={set("height")} />
          <NumberField label="Sill" value={obj.sill} onCommit={set("sill")} />
        </>
      );
    case "room":
      return (
        <>
          <label style={row}>
            <span>Name</span>
            <input style={{ width: 120 }} defaultValue={obj.name} key={obj.id}
              onBlur={(e) => e.target.value !== obj.name && update(obj.id, { name: e.target.value })} />
          </label>
          {materialField}
        </>
      );
    case "slab":
      return (
        <>
          <NumberField label="Thickness" value={obj.thickness} onCommit={set("thickness")} />
          {materialField}
        </>
      );
    default:
      return null;
  }
}

function Properties() {
  const id = useToolStore((s) => s.selectedId);
  const obj = useSceneStore((s) => (id ? s.scene.objects[id] : undefined));
  const deleteSelected = useToolStore((s) => s.deleteSelected);
  if (!obj) return <div style={{ opacity: 0.6 }}>Nothing selected. Use the Select tool (V) and click an object.</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={row}>
        <b style={{ textTransform: "capitalize" }}>{obj.type === "opening" ? obj.kind : obj.type}</b>
        <button onClick={deleteSelected}>Delete</button>
      </div>
      <ObjectFields obj={obj} />
    </div>
  );
}

function Levels() {
  const levels = useSceneStore((s) => s.scene.levels);
  const addLevel = useSceneStore((s) => s.addLevel);
  const updateLevel = useSceneStore((s) => s.updateLevel);
  const removeLevel = useSceneStore((s) => s.removeLevel);
  const setActive = useToolStore((s) => s.setActiveLevel);
  const active = useActiveLevel();
  const sorted = [...levels].sort((a, b) => b.elevation - a.elevation);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={row}>
        <b>Levels</b>
        <button onClick={() => setActive(addLevel())}>+ Add</button>
      </div>
      {sorted.map((l) => (
        <div key={l.id} style={{ ...row, background: l.id === active.id ? "#dbe8ff" : undefined, borderRadius: 4, padding: 2 }}>
          <button onClick={() => setActive(l.id)} aria-pressed={l.id === active.id} style={{ flex: 1, textAlign: "left" }}>
            {l.name}
          </button>
          <small>{l.elevation.toFixed(2)} m</small>
          <button
            disabled={levels.length <= 1}
            title="Remove level and its contents"
            onClick={() => {
              if (!removeLevel(l.id)) return;
              if (l.id === active.id) setActive(levels.find((x) => x.id !== l.id)!.id);
            }}
          >
            ✕
          </button>
        </div>
      ))}
      <label style={row}>
        <span>Name</span>
        <input style={{ width: 120 }} key={active.id + active.name} defaultValue={active.name}
          onBlur={(e) => e.target.value.trim() && e.target.value !== active.name && updateLevel(active.id, { name: e.target.value.trim() })} />
      </label>
      <NumberField label="Elevation" value={active.elevation} onCommit={(v) => { updateLevel(active.id, { elevation: v }); return true; }} />
    </div>
  );
}

function Underlays() {
  const active = useActiveLevel();
  const all = useUnderlayStore((s) => s.underlays);
  const calibratingId = useUnderlayStore((s) => s.calibratingId);
  const { add, update, remove, setCalibrating } = useUnderlayStore.getState();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = all.filter((u) => u.levelId === active.id);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const img = await readUnderlayFile(file);
      // Start at a plausible 10 m width, centred on the origin; the user calibrates from there.
      add({ id: `u${Date.now().toString(36)}`, name: img.name, levelId: active.id, src: img.src, aspect: img.aspect, widthM: 10, x: -5, y: -5 / img.aspect, rotationDeg: 0, opacity: 0.5 });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={row}>
        <b>Underlays</b>
        <label style={{ cursor: "pointer" }}>
          <input type="file" accept="image/*,application/pdf" hidden disabled={busy}
            onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
          <span role="button" style={{ border: "1px solid #888", borderRadius: 3, padding: "1px 6px" }}>{busy ? "Loading…" : "+ Import"}</span>
        </label>
      </div>
      {error && <div role="alert" style={{ color: "#a00" }}>{error}</div>}
      {list.map((u) => (
        <div key={u.id} style={{ display: "flex", flexDirection: "column", gap: 4, background: "#0001", padding: 6, borderRadius: 4 }}>
          <div style={row}><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 140 }}>{u.name}</span><button onClick={() => remove(u.id)} aria-label={`Remove ${u.name}`}>✕</button></div>
          <label style={row}><span>Opacity</span><input type="range" min={0.1} max={1} step={0.05} value={u.opacity} onChange={(e) => update(u.id, { opacity: Number(e.target.value) })} /></label>
          <NumberField label="Width" value={u.widthM} onCommit={(v) => v > 0 && (update(u.id, { widthM: v }), true)} />
          <NumberField label="Rotation" unit="°" value={u.rotationDeg} onCommit={(v) => (update(u.id, { rotationDeg: v }), true)} />
          <NumberField label="X" value={u.x} onCommit={(v) => (update(u.id, { x: v }), true)} />
          <NumberField label="Y" value={u.y} onCommit={(v) => (update(u.id, { y: v }), true)} />
          <button onClick={() => { resetCalibration(); setCalibrating(calibratingId === u.id ? null : u.id); }} aria-pressed={calibratingId === u.id}>
            {calibratingId === u.id ? "Click two points… (cancel)" : "Calibrate scale"}
          </button>
        </div>
      ))}
    </div>
  );
}

export function PropertyPanel() {
  return (
    <div style={panel}>
      <Levels />
      <hr style={{ width: "100%", border: 0, borderTop: "1px solid #0002" }} />
      <Underlays />
      <hr style={{ width: "100%", border: 0, borderTop: "1px solid #0002" }} />
      <Properties />
    </div>
  );
}
