import { create } from "zustand";
import type { Underlay } from "../persistence/types";

interface UnderlayState {
  underlays: Underlay[];
  /** Underlay being calibrated (two-click scale), if any. */
  calibratingId: string | null;
  add: (u: Underlay) => void;
  update: (id: string, patch: Partial<Omit<Underlay, "id">>) => void;
  remove: (id: string) => void;
  load: (list: Underlay[]) => void;
  setCalibrating: (id: string | null) => void;
}

export const useUnderlayStore = create<UnderlayState>((set) => ({
  underlays: [],
  calibratingId: null,
  add: (u) => set((s) => ({ underlays: [...s.underlays, u] })),
  update: (id, patch) => set((s) => ({ underlays: s.underlays.map((u) => (u.id === id ? { ...u, ...patch } : u)) })),
  remove: (id) => set((s) => ({ underlays: s.underlays.filter((u) => u.id !== id), calibratingId: s.calibratingId === id ? null : s.calibratingId })),
  load: (underlays) => set({ underlays, calibratingId: null }),
  setCalibrating: (calibratingId) => set({ calibratingId }),
}));

import { calibrate } from "../import/calibrate";
import type { Vec2 } from "@planwright/shared";

let picked: Vec2[] = [];

/**
 * Feeds one click while calibrating. After the second click it asks for the real distance and rescales
 * the underlay. `ask` is injectable for tests; it defaults to a browser prompt.
 */
export function calibrationClick(p: Vec2, ask: (msg: string) => string | null = (m) => window.prompt(m)): void {
  const { calibratingId, underlays, update, setCalibrating } = useUnderlayStore.getState();
  const u = underlays.find((x) => x.id === calibratingId);
  if (!u) return;
  picked.push(p);
  if (picked.length < 2) return;
  const [a, b] = picked as [Vec2, Vec2];
  picked = [];
  const answer = ask("Real distance between the two points, in metres:");
  setCalibrating(null);
  if (answer === null) return;
  const next = calibrate(u, a, b, Number(answer.replace(",", ".")));
  if (next) update(u.id, { widthM: next.widthM, x: next.x, y: next.y });
}

export const resetCalibration = () => { picked = []; };
