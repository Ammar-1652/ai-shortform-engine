import { describe, expect, it } from "vitest";

import { CreativeLayoutError, resolveTextStackLayout } from "./creative-layout.js";

const base = {
  width: 920,
  height: 420,
  depthPx: 20,
  layerCount: 4,
  perspectivePermille: 900,
  rotationXDeg: 0,
  rotationYDeg: 0,
};

describe("resolveTextStackLayout", () => {
  it("insets the content box by the projected depth", () => {
    const layout = resolveTextStackLayout(base);
    expect(layout.maxOffsetPx).toBe(80);
    expect(layout.scale).toBeCloseTo(900 / 820, 6);
    expect(layout.contentWidth).toBeLessThan(base.width);
    expect(layout.contentHeight).toBeLessThan(base.height);
    // The depth is reserved inside the rectangle, so the occupied extent is the
    // rectangle itself and the content box is what shrinks.
    expect(layout.occupiedLeft).toBe(0);
    expect(layout.occupiedTop).toBe(0);
    expect(layout.occupiedRight).toBe(base.width);
    expect(layout.occupiedBottom).toBe(base.height);
  });

  it("rejects depth that reaches the perspective plane", () => {
    // The maxima the schema admits: 8 layers at 80px reach 640px into a 500px
    // perspective, so the back layers sit behind the camera and the projection
    // is unbounded. This is the configuration that painted 298px past the frame.
    expect(() =>
      resolveTextStackLayout({ ...base, depthPx: 80, layerCount: 8, perspectivePermille: 500 }),
    ).toThrow(CreativeLayoutError);
  });

  it("rejects a projection that cannot fit the declared rectangle", () => {
    expect(() =>
      resolveTextStackLayout({ ...base, width: 300, height: 120, rotationXDeg: 20, rotationYDeg: 20 }),
    ).toThrow(/cannot fit/);
  });

  it("keeps the occupied extent inside the declared rectangle", () => {
    const layout = resolveTextStackLayout({ ...base, depthPx: 10 });
    expect(layout.occupiedLeft).toBe(0);
    expect(layout.occupiedTop).toBe(0);
    expect(layout.occupiedRight).toBe(base.width);
    expect(layout.occupiedBottom).toBe(base.height);
    expect(layout.contentWidth).toBeGreaterThan(0);
    expect(layout.contentHeight).toBeGreaterThan(0);
    // The whole point of reserving the depth: nothing may paint outside.
    expect(layout.contentLeft + layout.contentWidth).toBeLessThanOrEqual(base.width);
    expect(layout.contentTop + layout.contentHeight).toBeLessThanOrEqual(base.height);
  });
});
