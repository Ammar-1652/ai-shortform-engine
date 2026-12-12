import { describe, expect, it } from "vitest";

import {
  CAPTION_GAP_PX,
  CaptionCollisionError,
  captionLane,
  captionPlateHeight,
  resolveMeaningfulBox,
  verticalClearance,
  type FrameBox,
} from "./creative-layout.js";

const FRAME_HEIGHT = 1920;
// The Arabic stack case, measured on the rendered frame-000023 of run
// 740bb2d4-202b-487e-ab75-c5ff34cb3e60.
const ARABIC_PLATE: FrameBox = { left: 158, top: 1430, width: 700, height: 79 };
const ARABIC_CARD: FrameBox = { left: 224, top: 1520, width: 655, height: 279 };

describe("caption lane", () => {
  it("is the union of the authoritative boxes", () => {
    expect(captionLane([])).toBeNull();
    const lane = captionLane([
      { left: 72, top: 1400, width: 900, height: 80 },
      { left: 96, top: 280, width: 888, height: 120 },
    ]);
    expect(lane).toEqual({ left: 72, top: 280, width: 912, height: 1200 });
  });

  it("mirrors the drawn plate height", () => {
    expect(captionPlateHeight(54)).toBe(124);
    expect(captionPlateHeight(18)).toBe(79);
  });
});

describe("meaningful box resolution", () => {
  const lane = captionLane([{ left: 72, top: 1400, width: 900, height: 80 }]);

  it("leaves a clear graphic alone", () => {
    const box: FrameBox = { left: 120, top: 400, width: 840, height: 360 };
    const resolved = resolveMeaningfulBox(box, lane);
    expect(resolved.box).toEqual(box);
    expect(resolved.reason).toContain("clear");
  });

  it("moves an overlapping graphic above the lane", () => {
    const resolved = resolveMeaningfulBox({ left: 120, top: 1400, width: 840, height: 360 }, lane);
    expect(resolved.box.top + resolved.box.height).toBeLessThanOrEqual(1400);
    expect(resolved.reason).toContain("above");
  });

  it("moves an overlapping graphic below when there is no room above", () => {
    const high = captionLane([{ left: 72, top: 400, width: 900, height: 80 }]);
    const resolved = resolveMeaningfulBox({ left: 120, top: 420, width: 840, height: 200 }, high);
    expect(resolved.box.top).toBeGreaterThanOrEqual(480);
    expect(resolved.reason).toContain("below");
  });

  it("scales rather than drops a graphic that only fits scaled", () => {
    const tall = captionLane([{ left: 72, top: 260, width: 900, height: 1240 }]);
    const resolved = resolveMeaningfulBox({ left: 120, top: 400, width: 840, height: 400 }, tall);
    expect(resolved.reason).toContain("scaled");
    expect(resolved.box.height).toBeLessThan(400);
  });

  it("refuses when nothing fits", () => {
    const tall = { left: 72, top: 240, width: 900, height: 1400 };
    expect(() => resolveMeaningfulBox({ left: 120, top: 300, width: 840, height: 1200 }, tall)).toThrow(
      CaptionCollisionError,
    );
  });
});

describe("drawn caption clearance", () => {
  it("measures the vertical gap only when the boxes share columns", () => {
    expect(verticalClearance(ARABIC_PLATE, ARABIC_CARD)).toBe(11);
    expect(verticalClearance(ARABIC_PLATE, { left: 900, top: 1520, width: 100, height: 100 })).toBeNull();
    expect(verticalClearance(ARABIC_PLATE, { left: 224, top: 1400, width: 655, height: 279 })).toBeLessThan(0);
  });

  it("fails the twenty-four pixel gap at the measured eleven", () => {
    expect(verticalClearance(ARABIC_PLATE, ARABIC_CARD)).toBeLessThan(CAPTION_GAP_PX);
  });
});
