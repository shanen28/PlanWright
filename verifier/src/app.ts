import Fastify from "fastify";
import { z } from "zod";
import {
  SCHEMA_VERSION, Scene, analyzeTopology, applyOps, mergeScenes, renderPlanSvg, sceneWindow, verifyScene,
} from "@planwright/shared";

const SceneBody = z.object({ scene: Scene });

/** Body parsing: 400 with the zod message instead of a 500 on bad input. */
function parse<T extends z.ZodTypeAny>(schema: T, body: unknown): { ok: true; data: z.infer<T> } | { ok: false; error: string } {
  const r = schema.safeParse(body);
  return r.success
    ? { ok: true, data: r.data }
    : { ok: false, error: r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}

export function buildApp() {
  const app = Fastify({ logger: false, bodyLimit: 20 * 1024 * 1024 });

  app.get("/health", async () => ({ ok: true, schemaVersion: SCHEMA_VERSION }));

  /** Full verification. Invalid documents report schema issues rather than failing the request. */
  app.post("/verify", async (req) => {
    const issues = verifyScene((req.body as { scene?: unknown } | null)?.scene);
    return { ok: issues.length === 0, issues };
  });

  /** Apply ops to a scene without persisting anything; returns the result and the issues the ops introduced. */
  app.post("/dry-run", async (req, reply) => {
    const p = parse(SceneBody.extend({ ops: z.array(z.unknown()) }), req.body);
    if (!p.ok) return reply.code(400).send({ error: p.error });
    const r = applyOps(p.data.scene, p.data.ops);
    return { ok: r.ok, opErrors: r.opErrors, newIssues: r.newIssues, issues: r.issues, scene: r.scene };
  });

  app.post("/topology", async (req, reply) => {
    const p = parse(SceneBody.extend({ levelId: z.string() }), req.body);
    if (!p.ok) return reply.code(400).send({ error: p.error });
    return analyzeTopology(p.data.scene, p.data.levelId);
  });

  app.post("/window", async (req, reply) => {
    const pt = z.object({ x: z.number(), y: z.number() });
    const p = parse(SceneBody.extend({ levelId: z.string().optional(), min: pt, max: pt }), req.body);
    if (!p.ok) return reply.code(400).send({ error: p.error });
    const { scene, ...q } = p.data;
    return { objects: sceneWindow(scene, q) };
  });

  app.post("/merge", async (req, reply) => {
    const p = parse(z.object({ base: Scene, ours: Scene, theirs: Scene }), req.body);
    if (!p.ok) return reply.code(400).send({ error: p.error });
    const m = mergeScenes(p.data.base, p.data.ours, p.data.theirs);
    const issues = verifyScene(m.scene);
    return { scene: m.scene, conflicts: m.conflicts, issues, ok: issues.length === 0 };
  });

  /** SVG plan of a level, for agents and previews. */
  app.post("/render", async (req, reply) => {
    const p = parse(SceneBody.extend({ levelId: z.string(), width: z.number().int().min(100).max(4000).optional() }), req.body);
    if (!p.ok) return reply.code(400).send({ error: p.error });
    reply.type("image/svg+xml");
    return renderPlanSvg(p.data.scene, p.data.levelId, p.data.width ? { width: p.data.width } : {});
  });

  return app;
}
