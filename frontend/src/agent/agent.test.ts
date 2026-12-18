import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyScene, type Op } from "@planwright/shared";
import { SseParser, type AgentEvent, type StreamOptions } from "./agentClient";
import { describeOp } from "./describeOps";

const streamAgent = vi.fn<(o: StreamOptions) => Promise<void>>();
vi.mock("./agentClient", async (orig) => ({ ...(await orig<typeof import("./agentClient")>()), streamAgent: (o: StreamOptions) => streamAgent(o) }));

import { useChatStore } from "../store/chatStore";
import { useSceneStore } from "../store/sceneStore";

describe("SseParser", () => {
  it("parses events split across chunks, with CRLF and multi-line data", () => {
    const p = new SseParser();
    expect(p.push('event: a\r\ndata: {"x"')).toEqual([]);
    expect(p.push(':1}\r\n\r\nevent: b\ndata: l1\ndata: l2\n\n')).toEqual(['{"x":1}', "l1\nl2"]);
    expect(p.push(": comment only\n\n")).toEqual([]);
  });
});

describe("describeOp", () => {
  it("summarises each op kind", () => {
    const wall = { id: "w1", levelId: "L0", type: "wall", start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, thickness: 0.2, height: 2.7 } as const;
    expect(describeOp({ op: "add", object: wall })).toBe("+ add wall w1");
    expect(describeOp({ op: "update", id: "w1", patch: { height: 3 } })).toBe("~ update w1: height");
    expect(describeOp({ op: "remove", id: "w1" })).toBe("− remove w1");
  });
});

const addWall: Op = {
  op: "add",
  object: { id: "w1", levelId: "L0", type: "wall", start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2, height: 2.7 },
};

function script(events: AgentEvent[]) {
  streamAgent.mockImplementationOnce(async (o) => { events.forEach(o.onEvent); });
}

describe("chatStore", () => {
  beforeEach(() => {
    streamAgent.mockReset();
    useSceneStore.getState().load(emptyScene());
    useChatStore.setState({ open: true, busy: false, messages: [], proposal: null });
  });

  it("turns a done event into a previewable proposal and applies it on accept as one undo step", async () => {
    script([{ type: "assistant", text: "Done." }, { type: "done", ops: [addWall], text: "Done." }]);
    await useChatStore.getState().send("draw a wall");
    const { proposal } = useChatStore.getState();
    expect(proposal?.addedIds).toEqual(["w1"]);
    expect(Object.keys(proposal!.preview.objects)).toEqual(["w1"]);
    expect(Object.keys(useSceneStore.getState().scene.objects)).toEqual([]); // not applied yet

    expect(useChatStore.getState().accept()).toBe(true);
    expect(Object.keys(useSceneStore.getState().scene.objects)).toEqual(["w1"]);
    expect(useSceneStore.getState().past).toHaveLength(1);
    expect(useChatStore.getState().proposal).toBeNull();
    useSceneStore.getState().undo();
    expect(Object.keys(useSceneStore.getState().scene.objects)).toEqual([]);
  });

  it("reject leaves the drawing untouched", async () => {
    script([{ type: "done", ops: [addWall], text: "" }]);
    await useChatStore.getState().send("draw");
    useChatStore.getState().reject();
    expect(useChatStore.getState().proposal).toBeNull();
    expect(useSceneStore.getState().scene.objects).toEqual({});
  });

  it("discards ops that do not verify locally", async () => {
    const bad: Op = { op: "remove", id: "ghost" };
    script([{ type: "done", ops: [bad], text: "" }]);
    await useChatStore.getState().send("x");
    expect(useChatStore.getState().proposal).toBeNull();
    expect(useChatStore.getState().messages.at(-1)?.text).toMatch(/discarded/);
  });

  it("refuses to accept when the drawing changed underneath the proposal", async () => {
    script([{ type: "done", ops: [addWall], text: "" }]);
    await useChatStore.getState().send("draw");
    useSceneStore.getState().upsert(addWall.op === "add" ? addWall.object : (undefined as never)); // user drew the same id meanwhile
    expect(useChatStore.getState().accept()).toBe(false);
    expect(useChatStore.getState().proposal).not.toBeNull();
  });

  it("reports request failures and clears busy", async () => {
    streamAgent.mockRejectedValueOnce(new Error("503: no key"));
    await useChatStore.getState().send("x");
    expect(useChatStore.getState().busy).toBe(false);
    expect(useChatStore.getState().messages.at(-1)?.text).toContain("503: no key");
  });

  it("ignores empty prompts", async () => {
    await useChatStore.getState().send("   ");
    expect(streamAgent).not.toHaveBeenCalled();
  });
});
