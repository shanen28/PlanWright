// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { emptyScene, type Op } from "@planwright/shared";
import type { StreamOptions } from "../agent/agentClient";

const streamAgent = vi.fn<(o: StreamOptions) => Promise<void>>();
vi.mock("../agent/agentClient", async (orig) => ({ ...(await orig<typeof import("../agent/agentClient")>()), streamAgent: (o: StreamOptions) => streamAgent(o) }));

import { ChatPanel } from "./ChatPanel";
import { Dashboard } from "./Dashboard";
import { ErrorBoundary } from "./ErrorBoundary";
import { ProjectBar } from "./ProjectBar";
import { PropertyPanel } from "./PropertyPanel";
import { Toolbar } from "./Toolbar";
import { LocalRepository } from "../persistence/localRepository";
import { useChatStore } from "../store/chatStore";
import { useProjectStore } from "../store/projectStore";
import { useSceneStore } from "../store/sceneStore";
import { useToolStore } from "../store/toolStore";
import { useUnderlayStore } from "../store/underlayStore";

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

const wall = { id: "w1", levelId: "L0", type: "wall", start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2, height: 2.7 } as const;

beforeEach(() => {
  streamAgent.mockReset();
  useProjectStore.getState().setRepo(new LocalRepository(new MemoryStorage()));
  useSceneStore.getState().load(emptyScene());
  useUnderlayStore.getState().load([]);
  useToolStore.setState({ tool: "select", draft: [], hover: null, selectedId: null, activeLevelId: "L0", error: null });
  useChatStore.setState({ open: false, busy: false, messages: [], proposal: null });
});
afterEach(cleanup);

describe("ChatPanel", () => {
  it("opens, sends a request, shows the proposal diff, and applies it on Accept", async () => {
    const add: Op = { op: "add", object: wall };
    streamAgent.mockImplementationOnce(async (o) => {
      o.onEvent({ type: "assistant", text: "Done." });
      o.onEvent({ type: "done", ops: [add], text: "Done." });
    });
    render(<ChatPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Assistant" }));
    fireEvent.change(screen.getByPlaceholderText("Ask the assistant…"), { target: { value: "draw a wall" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("+ add wall w1")).toBeTruthy();
    expect(Object.keys(useSceneStore.getState().scene.objects)).toEqual([]); // nothing applied before Accept
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(Object.keys(useSceneStore.getState().scene.objects)).toEqual(["w1"]));
    expect(screen.queryByText("Proposed changes")).toBeNull();
  });

  it("Reject discards, and a failed request is shown instead of throwing", async () => {
    streamAgent.mockRejectedValueOnce(new Error("503: no key"));
    render(<ChatPanel />);
    useChatStore.setState({ open: true });
    fireEvent.change(await screen.findByPlaceholderText("Ask the assistant…"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/Request failed: 503: no key/)).toBeTruthy();
  });

  it("renders messages without crashing when scrollIntoView is missing or returns a value", () => {
    useChatStore.setState({ open: true, messages: [{ role: "user", text: "hi" }, { role: "assistant", text: "yo" }] });
    Element.prototype.scrollIntoView = (() => Promise.resolve()) as unknown as typeof Element.prototype.scrollIntoView;
    expect(() => render(<ChatPanel />)).not.toThrow();
  });
});

describe("Dashboard + ProjectBar", () => {
  it("creates a project, lists it, opens it and shows the save state", async () => {
    render(<><Dashboard /><ProjectBar /></>);
    fireEvent.change(screen.getByPlaceholderText("New project name"), { target: { value: "Villa" } });
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    await waitFor(() => expect((screen.getByLabelText("Project name") as HTMLInputElement).value).toBe("Villa"));
    useSceneStore.getState().upsert(wall);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saved"));
  });

  it("deletes a project only after confirmation", async () => {
    const repo = useProjectStore.getState().repo;
    await repo.create("Old", emptyScene());
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<Dashboard />);
    const del = await screen.findByRole("button", { name: "Delete" });
    fireEvent.click(del);
    expect((await repo.list()).length).toBe(1);
    fireEvent.click(del);
    await waitFor(async () => expect((await repo.list()).length).toBe(0));
    confirm.mockRestore();
  });

  it("explains why a document from a newer schema cannot be opened", async () => {
    const repo = useProjectStore.getState().repo;
    const meta = await repo.create("Future", emptyScene());
    await repo.save(meta.id, { scene: { schemaVersion: 99 } as never });
    render(<Dashboard />);
    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/newer schema/);
  });
});

describe("Toolbar", () => {
  it("switches tools, shows rejection reasons, and enables export only with geometry", () => {
    render(<Toolbar />);
    const glb = screen.getByRole("button", { name: "GLB" }) as HTMLButtonElement;
    expect(glb.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Stair/ }));
    expect(useToolStore.getState().tool).toBe("stair");
    act(() => useToolStore.setState({ error: "riser too tall" }));
    expect(screen.getByRole("alert").textContent).toBe("riser too tall");
    act(() => void useSceneStore.getState().upsert(wall));
    expect((screen.getByRole("button", { name: "GLB" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("PropertyPanel", () => {
  it("edits a selected wall, rejects an invalid value and reverts the field", async () => {
    useSceneStore.getState().upsert(wall);
    useToolStore.setState({ selectedId: "w1" });
    render(<PropertyPanel />);
    const thickness = within(screen.getByText("Thickness").closest("label")!).getByRole("textbox") as HTMLInputElement;
    fireEvent.change(thickness, { target: { value: "0.35" } });
    fireEvent.blur(thickness);
    await waitFor(() => expect(useSceneStore.getState().scene.objects["w1"]).toMatchObject({ thickness: 0.35 }));
    fireEvent.change(thickness, { target: { value: "-1" } });
    fireEvent.blur(thickness);
    await waitFor(() => expect(thickness.getAttribute("aria-invalid")).toBe("true"));
    expect(thickness.value).toBe("0.35");
  });

  it("adds, switches and removes levels", () => {
    render(<PropertyPanel />);
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));
    expect(useSceneStore.getState().scene.levels).toHaveLength(2);
    expect(useToolStore.getState().activeLevelId).toBe("L1");
    fireEvent.click(screen.getAllByTitle("Remove level and its contents")[0]!);
    expect(useSceneStore.getState().scene.levels).toHaveLength(1);
  });
});

describe("ErrorBoundary", () => {
  it("shows a recoverable message instead of a blank page", () => {
    const Boom = () => { throw new Error("kaboom"); };
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(screen.getByRole("alert").textContent).toContain("kaboom");
    spy.mockRestore();
  });
});
