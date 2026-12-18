import { useEffect, useState } from "react";
import { migrateScene } from "@planwright/shared";
import { isReadOnly, useProjectStore } from "../store/projectStore";
import { useSceneStore } from "../store/sceneStore";
import type { VersionMeta } from "../persistence/types";

const STATUS = { idle: "", saving: "Saving…", saved: "Saved", error: "Save failed" } as const;

/** Top bar of the editor: project name, save state, version history, back to the dashboard. */
export function ProjectBar() {
  const { current, status, error, repo, close, rename, saveNow, snapshot } = useProjectStore();
  const [name, setName] = useState(current?.name ?? "");
  const [versions, setVersions] = useState<VersionMeta[] | null>(null);
  useEffect(() => { setName(current?.name ?? ""); setVersions(null); }, [current?.id, current?.name]);
  if (!current) return null;
  const readOnly = isReadOnly(current);

  const restore = async (v: VersionMeta) => {
    const raw = await repo.getVersion(current.id, v.id);
    const m = migrateScene(raw);
    if (!m.ok) return alert(`Cannot restore: ${m.error}`);
    useSceneStore.getState().replace(m.scene); // undoable, so a restore can be taken back
    setVersions(null);
  };

  return (
    <div style={{ position: "absolute", zIndex: 2, bottom: 8, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 6, alignItems: "center", background: "#fffd", padding: "4px 8px", borderRadius: 8, boxShadow: "0 1px 4px #0003", fontSize: 13 }}>
      <button onClick={close}>← Projects</button>
      <input aria-label="Project name" value={name} readOnly={readOnly} maxLength={200} style={{ width: 160 }}
        onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== current.name && void rename(name)} />
      <span role="status" style={{ minWidth: 70, color: status === "error" ? "#a00" : "#666" }} title={error ?? undefined}>
        {readOnly ? "View only" : STATUS[status]}
      </span>
      {!readOnly && <button onClick={() => void saveNow()}>Save</button>}
      {!readOnly && <button onClick={() => { const l = window.prompt("Name this version:", "Snapshot"); if (l) void snapshot(l); }}>Snapshot</button>}
      <button onClick={async () => setVersions(versions ? null : await repo.listVersions(current.id))}>History</button>
      {versions && (
        <div style={{ position: "absolute", bottom: "100%", right: 0, marginBottom: 4, background: "#fff", borderRadius: 6, boxShadow: "0 2px 8px #0004", padding: 6, minWidth: 220, maxHeight: 240, overflowY: "auto" }}>
          {versions.length === 0 && <div style={{ opacity: 0.6 }}>No snapshots yet.</div>}
          {versions.map((v) => (
            <div key={v.id} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{v.label} <small>{new Date(v.createdAt).toLocaleString()}</small></span>
              {!readOnly && <button onClick={() => void restore(v)}>Restore</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
