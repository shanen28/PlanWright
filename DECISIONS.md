# Decisions

1. **Parametric objects, no BRep kernel.** Walls, slabs, roofs, stairs are described by a few numbers
   and resolved to geometry on demand. Cheap to verify, diff, merge and hand to an LLM.
2. **Zod is the source of truth for the schema.** Python models are generated, never edited.
3. **Verification lives in `shared/` and runs everywhere.** The browser, the sidecar and tests all run
   the same function. The sidecar exists so Python (and the agent) get the identical rules.
4. **The agent proposes, the user disposes.** No server-side writes from the agent; everything it
   does is a list of ops shown as a diff.
5. **R12 DXF.** It needs no object handles and every CAD package reads it.
6. **Local-first persistence.** The app is fully usable with no account; Supabase is opt-in.
7. **Snapping is pure and in `shared/`** so the agent and tests can use it.
8. **Mirror at the boundary.** Plan y is north; 3D export mirrors once (`mirrorScene`) rather than
   sprinkling sign flips through every builder.
