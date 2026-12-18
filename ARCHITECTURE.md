# Architecture

Planwright is a browser CAD tool built around one idea: **the drawing is a versioned JSON scene graph,
and everything that changes it (the editor, the AI assistant, a merge, a version restore) does so
through the same verified operations.**

```
frontend (React, r3f)  ──ops──▶  shared (scene schema, verifier, ops, geometry)
        │                                   ▲
        │ SSE                               │ same code
        ▼                                   │
backend (FastAPI, LangGraph) ──HTTP──▶ verifier sidecar (Fastify)
        │
        └── Anthropic API            Supabase (auth, Postgres + RLS, storage)  ◀── frontend
```

## Packages
| Path | Role |
|---|---|
| `shared/` | Zod scene schema (`types/scene.ts`, schema v2), `migrate.ts`, pure geometry (walls, roofs, stairs, snapping, mirror), `verify/`, `ops/` (the only way to change a scene), `merge/`, `analysis/` (topology, window queries), `render/plan.ts` (SVG plan), `export/dxf.ts`, `catalog/` |
| `verifier/` | Fastify wrapper over `shared`: `/health /verify /dry-run /topology /window /merge /render` |
| `frontend/` | Editor, stores, exporters (GLB/OBJ/STL/DXF), persistence, assistant UI |
| `backend/` | FastAPI; `app/agent/` is the LangGraph agent; `app/models/scene.py` is **generated** from `shared/generated/scene.schema.json` |
| `supabase/` | `migrations/0001_init.sql`: projects, versions, shares, RLS, storage bucket |

## Key rules
- **One schema.** Defined once in Zod. JSON Schema and the Pydantic models are generated
  (`npm run gen:schema`, then `datamodel-codegen`); CI fails if they drift. The backend and verifier
  both refuse to talk if their `schemaVersion` differs.
- **Ops, not mutation.** `applyOps(scene, ops)` is pure and returns the new scene plus *the issues the
  ops introduced*. The editor store, the agent's `propose_ops` tool, and `/dry-run` all use it.
- **Plan frame.** Plan x = east, y = north, metres. The 3D view maps plan (x, y) to world (x, -z) (a
  negative-scale group in the viewport, `mirrorScene` in the exporters) so models are not mirror images.
- **Levels.** Each object belongs to a level; the active level is editable, lower levels are context,
  higher levels are hidden.
- **Persistence.** `ProjectRepository` has a browser-local implementation (default) and a Supabase one
  (when `VITE_SUPABASE_*` is set and the user is signed in). Opening a project runs `migrateScene`.

## The agent
`llm → (tools → llm)*` as a LangGraph state graph. The model has three tools: `propose_ops` (dry-runs
against the verifier; accepted ops update the agent's working scene, rejected ones return the issues
so the model can repair), `read_region`, `topology`. The backend **never saves**: it streams events
(`assistant`, `tool`, `proposal`, `done`) and the browser shows the result as a green preview with
Accept/Reject. Accept applies all ops as one undo step.

## Known limits
- Roofs are a gable over the outline's oriented bounding box, not a general roof solver.
- Rooms are not checked against the walls that enclose them (use `/topology` for closed loops).
- No IFC/STEP export, no real-time collaboration (merge exists, there is no live sync).
- Merge is per object, not per field.
