# Planwright

Browser-based architectural CAD on a versioned JSON scene graph of parametric objects (walls,
openings, slabs, roofs, stairs, rooms, furniture), editable by a 3D editor and by an AI assistant,
with every edit checked by a verifier. See [ARCHITECTURE.md](ARCHITECTURE.md).

## Features
- 3D editor: wall, room, slab, roof, stair, door, window and furniture tools; snapping (endpoint,
  midpoint, edge, axis, grid); live dimensions; levels; property panel; materials; undo/redo
- Projects: dashboard, autosave, snapshots/history, local storage by default; Supabase accounts,
  sync and sharing when configured
- Underlays: import an image or PDF page, calibrate its scale, trace over it
- Export: GLB, OBJ, STL (3D), DXF (plan)
- Assistant: describe a change in words, review a green preview, accept (one undo step) or reject

## Run
```bash
cp .env.example .env
npm install --legacy-peer-deps
npm run dev:frontend      # editor at http://localhost:5173 (works alone, local storage)
```
Assistant (optional): set `ANTHROPIC_API_KEY` in `.env`, then
```bash
npm run dev:verifier                                   # :4001
cd backend && uv sync && uv run uvicorn app.main:app --reload   # :8000
```
Accounts and sharing (optional): create a Supabase project, apply `supabase/migrations/0001_init.sql`,
and set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`. Or run everything with `docker compose up --build`.

## Test
```bash
npm run typecheck && npm test
cd backend && uv run ruff check . && uv run mypy app && uv run pytest
npm run e2e               # after: npx playwright install chromium
```

## Status
Verified locally (127 automated tests plus a manual browser run): typecheck, unit, component and
integration tests (the backend tests run the real verifier sidecar), `ruff`, `mypy --strict`, the
production build, schema-generation stability, and the real UI driven in a browser: project create,
drawing with snapping, doors/windows on wall faces, property editing, levels, undo/redo, roof, stair,
furniture, export, autosave and reload, and the assistant streaming from a scripted-model backend through
the real verifier with preview, Accept and a single-step undo.

**Not verified:** the Supabase repository and its RLS policies (no project to run them against), a real
Anthropic API call, the Playwright specs in `frontend/e2e` (they need `npx playwright install chromium`),
the Dockerfiles, and PDF import. Browser-run assistant checks use `backend/tests/e2e_server.py`, which
replaces the model with a script.

License: MIT.
