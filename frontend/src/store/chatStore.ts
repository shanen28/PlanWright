import { create } from "zustand";
import { applyOps, type Op, type Scene } from "@planwright/shared";
import { API_URL, streamAgent, type AgentEvent } from "../agent/agentClient";
import { useSceneStore } from "./sceneStore";
import { useToolStore } from "./toolStore";

export interface ChatMessage {
  role: "user" | "assistant" | "status";
  text: string;
}

export interface Proposal {
  ops: Op[];
  /** The scene as it would look with the ops applied, shown as a preview in the viewport. */
  preview: Scene;
  /** Ids of objects the proposal creates, highlighted in the preview. */
  addedIds: string[];
}

interface ChatState {
  open: boolean;
  busy: boolean;
  messages: ChatMessage[];
  proposal: Proposal | null;
  setOpen: (o: boolean) => void;
  send: (prompt: string) => Promise<void>;
  cancel: () => void;
  accept: () => boolean;
  reject: () => void;
  clear: () => void;
}

let controller: AbortController | null = null;

export const useChatStore = create<ChatState>((set, get) => ({
  open: false,
  busy: false,
  messages: [],
  proposal: null,

  setOpen: (open) => set({ open }),

  send: async (prompt) => {
    if (get().busy || !prompt.trim()) return;
    const scene = useSceneStore.getState().scene;
    controller = new AbortController();
    set((s) => ({ busy: true, proposal: null, messages: [...s.messages, { role: "user", text: prompt }] }));
    const say = (m: ChatMessage) => set((s) => ({ messages: [...s.messages, m] }));

    const onEvent = (e: AgentEvent) => {
      if (e.type === "assistant") say({ role: "assistant", text: e.text });
      else if (e.type === "tool") say({ role: "status", text: `${e.ok ? "✓" : "✗"} ${e.name}` });
      else if (e.type === "error") say({ role: "status", text: `Error: ${e.message}` });
      else if (e.type === "done" && e.ops.length > 0) {
        // Re-check the combined ops locally so the preview and the later accept cannot disagree with the verifier.
        const r = applyOps(scene, e.ops);
        if (!r.ok) return say({ role: "status", text: "The proposed changes did not verify locally and were discarded." });
        const ops = e.ops as Op[];
        set({
          proposal: {
            ops,
            preview: r.scene,
            addedIds: ops.flatMap((o) => (o.op === "add" ? [o.object.id] : [])),
          },
        });
      }
    };

    try {
      await streamAgent({
        apiUrl: API_URL, scene, prompt, levelId: useToolStore.getState().activeLevelId,
        signal: controller.signal, onEvent,
      });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        say({ role: "status", text: `Request failed: ${err instanceof Error ? err.message : String(err)}` });
      }
    } finally {
      controller = null;
      set({ busy: false });
    }
  },

  cancel: () => controller?.abort(),

  accept: () => {
    const p = get().proposal;
    if (!p) return false;
    // The user may have edited the drawing while the agent ran; applyOps refuses if the ops no longer fit.
    const ok = useSceneStore.getState().applyOps(p.ops);
    set((s) => ({
      proposal: ok ? null : s.proposal,
      messages: [...s.messages, { role: "status", text: ok ? "Applied. Undo with Ctrl+Z." : "Could not apply: the drawing changed since the proposal." }],
    }));
    return ok;
  },

  reject: () => set((s) => ({ proposal: null, messages: [...s.messages, { role: "status", text: "Discarded." }] })),

  clear: () => set({ messages: [], proposal: null }),
}));
