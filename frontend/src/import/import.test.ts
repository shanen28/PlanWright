import { beforeEach, describe, expect, it } from "vitest";
import type { Underlay } from "../persistence/types";
import { calibrate } from "./calibrate";
import { calibrationClick, resetCalibration, useUnderlayStore } from "../store/underlayStore";

const u: Underlay = { id: "u1", name: "plan.png", levelId: "L0", src: "data:", widthM: 10, aspect: 2, x: 0, y: 0, rotationDeg: 0, opacity: 0.5 };

describe("calibrate", () => {
  it("scales so that two picked points become the real distance, keeping the first point fixed", () => {
    // Points 4 m apart on the image should be 8 m: everything doubles about p1.
    const r = calibrate({ ...u, x: 1, y: 1 }, { x: 2, y: 2 }, { x: 6, y: 2 }, 8)!;
    expect(r.widthM).toBeCloseTo(20);
    expect(r.x).toBeCloseTo(2 + (1 - 2) * 2);
    expect(r.y).toBeCloseTo(2 + (1 - 2) * 2);
    // The picked point stays on the same image pixel: its offset from the corner scales by k.
    expect(2 - r.x).toBeCloseTo((2 - 1) * 2);
  });

  it("rejects zero-length picks and non-positive or invalid distances", () => {
    expect(calibrate(u, { x: 1, y: 1 }, { x: 1, y: 1 }, 5)).toBeNull();
    expect(calibrate(u, { x: 0, y: 0 }, { x: 1, y: 0 }, 0)).toBeNull();
    expect(calibrate(u, { x: 0, y: 0 }, { x: 1, y: 0 }, -3)).toBeNull();
    expect(calibrate(u, { x: 0, y: 0 }, { x: 1, y: 0 }, NaN)).toBeNull();
  });
});

describe("calibrationClick", () => {
  beforeEach(() => { resetCalibration(); useUnderlayStore.getState().load([u]); });

  it("rescales after the second click and ends calibration", () => {
    useUnderlayStore.getState().setCalibrating("u1");
    calibrationClick({ x: 0, y: 0 }, () => "unused");
    expect(useUnderlayStore.getState().underlays[0]?.widthM).toBe(10); // nothing happens after one click
    calibrationClick({ x: 5, y: 0 }, () => "2,5"); // comma decimal accepted: 5 units -> 2.5 m
    expect(useUnderlayStore.getState().underlays[0]?.widthM).toBeCloseTo(5);
    expect(useUnderlayStore.getState().calibratingId).toBeNull();
  });

  it("leaves the underlay alone when the prompt is cancelled or invalid", () => {
    useUnderlayStore.getState().setCalibrating("u1");
    calibrationClick({ x: 0, y: 0 }, () => null);
    calibrationClick({ x: 3, y: 0 }, () => null);
    expect(useUnderlayStore.getState().underlays[0]?.widthM).toBe(10);
    expect(useUnderlayStore.getState().calibratingId).toBeNull();
    useUnderlayStore.getState().setCalibrating("u1");
    calibrationClick({ x: 0, y: 0 }, () => "x");
    calibrationClick({ x: 3, y: 0 }, () => "abc");
    expect(useUnderlayStore.getState().underlays[0]?.widthM).toBe(10);
  });

  it("ignores clicks when nothing is being calibrated", () => {
    calibrationClick({ x: 0, y: 0 }, () => "1");
    calibrationClick({ x: 1, y: 0 }, () => "1");
    expect(useUnderlayStore.getState().underlays[0]?.widthM).toBe(10);
  });
});
