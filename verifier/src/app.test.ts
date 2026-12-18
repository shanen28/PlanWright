import { describe, expect, it } from "vitest";
import { emptyScene, SCHEMA_VERSION, type Scene } from "@planwright/shared";
import { buildApp } from "./app";

const post = (url: string, payload: unknown) => buildApp().inject({ method: "POST", url, payload: payload as object });

const wallOp = (id: string, x2: number, y2: number) => ({
  op: "add",
  object: { id, levelId: "L0", type: "wall", start: { x: 0, y: 0 }, end: { x: x2, y: y2 }, thickness: 0.2, height: 2.7 },
});

function boxScene(): Scene {
  const s = emptyScene();
  const pts: [number, number][] = [[0, 0], [4, 0], [4, 3], [0, 3]];
  pts.forEach(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % 4]!;
    s.objects[`w${i}`] = { id: `w${i}`, levelId: "L0", type: "wall", start: { x, y }, end: { x: nx, y: ny }, thickness: 0.2, height: 2.7 };
  });
  return s;
}

describe("verifier sidecar", () => {
  it("reports schema version on /health", async () => {
    const res = await buildApp().inject({ method: "GET", url: "/health" });
    expect(res.json()).toEqual({ ok: true, schemaVersion: SCHEMA_VERSION });
  });

  it("verifies valid and invalid scenes", async () => {
    expect((await post("/verify", { scene: emptyScene() })).json()).toEqual({ ok: true, issues: [] });
    expect((await post("/verify", { scene: {} })).json().ok).toBe(false);
  });

  it("dry-runs ops: accepts good ones, flags introduced issues, rejects bad ops", async () => {
    const good = (await post("/dry-run", { scene: emptyScene(), ops: [wallOp("a", 4, 0)] })).json();
    expect(good.ok).toBe(true);
    expect(Object.keys(good.scene.objects)).toEqual(["a"]);

    const zero = (await post("/dry-run", { scene: emptyScene(), ops: [wallOp("a", 0, 0)] })).json();
    expect(zero.ok).toBe(false);
    expect(zero.newIssues[0].code).toBe("zero-length-wall");

    const bad = (await post("/dry-run", { scene: emptyScene(), ops: [{ op: "remove", id: "x" }] })).json();
    expect(bad.opErrors[0].code).toBe("unknown-id");
  });

  it("returns 400 for malformed bodies", async () => {
    expect((await post("/dry-run", { ops: [] })).statusCode).toBe(400);
    expect((await post("/topology", { scene: emptyScene() })).statusCode).toBe(400);
  });

  it("analyses topology", async () => {
    const t = (await post("/topology", { scene: boxScene(), levelId: "L0" })).json();
    expect(t.closedLoops).toHaveLength(1);
  });

  it("queries a window", async () => {
    const r = (await post("/window", { scene: boxScene(), min: { x: -1, y: -1 }, max: { x: 0.5, y: 0.5 } })).json();
    expect(r.objects.map((o: { id: string }) => o.id).sort()).toEqual(["w0", "w3"]);
  });

  it("merges and verifies the result", async () => {
    const base = boxScene();
    const ours = structuredClone(base);
    (ours.objects["w0"] as { thickness: number }).thickness = 0.3;
    const theirs = structuredClone(base);
    delete theirs.objects["w2"];
    const m = (await post("/merge", { base, ours, theirs })).json();
    expect(m.conflicts).toEqual([]);
    expect(Object.keys(m.scene.objects).sort()).toEqual(["w0", "w1", "w3"]);
  });

  it("renders an SVG plan", async () => {
    const res = await post("/render", { scene: boxScene(), levelId: "L0", width: 400 });
    expect(res.headers["content-type"]).toContain("image/svg+xml");
    expect(res.body).toContain('data-id="w0"');
  });
});
