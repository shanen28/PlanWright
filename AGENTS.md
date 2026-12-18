# Contract for contributors and coding agents

- Do not edit `backend/app/models/scene.py` or `shared/generated/`. Change `shared/types/scene.ts`,
  bump `SCHEMA_VERSION` (and `backend/app/main.py`), add a migration in `shared/migrate.ts`, run
  `npm run gen:schema` and the `datamodel-codegen` command from `.github/workflows/ci.yml`.
- Change a scene only with `applyOps` (or the store actions built on it). Never mutate `scene.objects`.
- New geometry or verification rules go in `shared/` with tests; keep them free of Three.js and DOM.
- Every new verifier rule needs a test that triggers it and one that does not.
- Checks before finishing: `npm run typecheck`, `npm test`, and in `backend/`:
  `uv run ruff check .`, `uv run mypy app`, `uv run pytest` (needs Node; it starts the real sidecar).
- `npm run e2e` needs `npx playwright install chromium` once.
